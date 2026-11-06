from django.db import transaction
from django.db.models import Count
from ninja import Field, Query, Router, Schema, Status
from ninja.errors import HttpError

from apps.catalog.models import Product
from apps.receipts.matching import normalize

from . import services
from .models import Food

router = Router(tags=["foods"])
LIST_LIMIT = 50


# ───────── Schémas ─────────
class FoodRef(Schema):
    id: int
    name: str


class FoodRow(FoodRef):
    staple: bool
    product_count: int = 0


class FoodOut(FoodRow):
    aliases: list[str]
    taxonomy_id: str | None


class Search(Schema):
    q: str = ""


class GuessQuery(Schema):
    text: str = Field(max_length=200)


class GuessOut(Schema):
    food: FoodRef | None
    certain: bool
    candidates: list[FoodRef]


class FoodIn(Schema):
    name: str = Field(min_length=1, max_length=120)


class FoodPatch(FoodIn):
    aliases: list[str] = []
    staple: bool = False


class MergeIn(Schema):
    into_id: int


class ProductFoodIn(Schema):
    food_id: int


class ProductFoodOut(Schema):
    food: FoodRef | None
    food_certain: bool


# ───────── Aides ─────────
def ref(food: Food) -> FoodRef:
    return FoodRef(id=food.id, name=food.label)


def _out(food: Food) -> FoodOut:
    return FoodOut(
        id=food.id,
        name=food.label,
        staple=food.staple,
        product_count=food.products.count(),
        aliases=food.aliases,
        taxonomy_id=food.taxonomy_id,
    )


def get_food(food_id: int) -> Food:
    food = Food.objects.filter(id=food_id).first()
    if food is None:
        raise HttpError(404, "Food not found.")
    return food


def _product(product_id: int) -> Product:
    product = Product.objects.filter(id=product_id).first()
    if product is None:
        raise HttpError(404, "Product not found.")
    return product


# ───────── Aliments ─────────
@router.get("/foods", response=list[FoodRow])
def foods(request, params: Query[Search]):
    """Sans recherche : les aliments qui ont des produits. Avec : toute la base, par nom ou synonyme."""
    rows = Food.objects.annotate(n=Count("products"))
    q = normalize(params.q)
    rows = rows.filter(search__contains=q) if q else rows.filter(n__gt=0)
    return [FoodRow(id=f.id, name=f.label, staple=f.staple, product_count=f.n) for f in rows.order_by("-n", "name")[:LIST_LIMIT]]


@router.get("/foods/guess", response=GuessOut)
def guess(request, params: Query[GuessQuery]):
    food, certain = services.guess(params.text)
    return GuessOut(food=ref(food) if food else None, certain=certain, candidates=[ref(f) for f in services.candidates(params.text)])


@router.post("/foods", response={201: FoodOut})
def create(request, data: FoodIn):
    name = data.name.strip()
    if not normalize(name):
        raise HttpError(422, "A name is required.")
    existing = Food.objects.filter(key=normalize(name)).first()
    return Status(201, _out(existing or services.create_food(name)))


@router.get("/foods/{food_id}", response=FoodOut)
def detail(request, food_id: int):
    return _out(get_food(food_id))


@router.put("/foods/{food_id}", response=FoodOut)
def update(request, food_id: int, data: FoodPatch):
    food = get_food(food_id)
    name, key = data.name.strip(), normalize(data.name)
    if not key:
        raise HttpError(422, "A name is required.")
    if Food.objects.filter(key=key).exclude(id=food.id).exists():
        raise HttpError(409, "This food already exists.")
    food.name, food.key, food.aliases, food.staple = name, key, [a.strip() for a in data.aliases if a.strip()], data.staple
    food.name_en = "" if food.name_en and food.label != name else food.name_en
    services.refresh_search(food)
    food.save()
    return _out(food)


@router.post("/foods/{food_id}/merge", response=FoodOut)
def merge(request, food_id: int, data: MergeIn):
    if food_id == data.into_id:
        raise HttpError(422, "Choose another food.")
    drop = get_food(food_id)
    return _out(services.merge_foods(drop, get_food(data.into_id)))


# ───────── Produits ─────────
@router.put("/products/{product_id}/food", response=ProductFoodOut)
@transaction.atomic
def set_product_food(request, product_id: int, data: ProductFoodIn):
    product = services.choose(_product(product_id), get_food(data.food_id))
    return ProductFoodOut(food=ref(product.food), food_certain=True)


@router.post("/products/{product_id}/merge", response={200: None})
def merge_product(request, product_id: int, data: MergeIn):
    if product_id == data.into_id:
        raise HttpError(422, "Choose another product.")
    drop = _product(product_id)
    services.merge_products(drop, _product(data.into_id))
    return Status(200, None)
