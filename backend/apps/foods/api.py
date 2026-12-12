from decimal import Decimal
from typing import Literal

from django.db import transaction
from django.db.models import Count
from ninja import Field, Query, Router, Schema, Status
from ninja.errors import HttpError

from apps.catalog import pricing, units
from apps.catalog.models import Product
from apps.receipts.matching import normalize

from . import measures, services
from .models import Food, FoodSetting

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


class Minimum(Schema):
    amount: float | None = Field(None, gt=0, lt=1000000)
    unit: Literal["g", "kg", "ml", "L", "pc"] = "g"


class SubstitutesIn(Schema):
    food_ids: list[int]


class LevelOut(Schema):
    food_id: int
    name: str
    total_amount: float
    total_unit: str
    product_count: int
    min_amount: float | None
    low: bool


class OverviewProduct(Schema):
    id: int
    name: str
    brand: str
    quantity: float
    unit: str
    image_url: str
    bought: bool
    last_bought: str | None
    price: float | None
    unit_price: float | None
    unit_label: str | None
    store_name: str | None


class Overview(FoodOut):
    total_amount: float
    total_unit: str
    min_amount: float | None
    min_unit: str | None
    low: bool
    parent: FoodRef | None
    products: list[OverviewProduct]
    cheapest_product_id: int | None
    substitutes: list[FoodRef]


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


@router.get("/foods/{food_id}/overview", response=Overview)
def overview(request, food_id: int):
    """Tout sur un aliment : ce qu'il reste, les marques comparées au kilo ou au litre, les substituts."""
    food = get_food(food_id)
    known = services.purchases(request.household)
    level = services.level_of(request.household, food)
    rows = []
    for p in food.products.all():
        prices, cheapest = pricing.summarize(p)
        best = next((r for r in prices if r["store_id"] == cheapest), prices[0] if prices else None)
        day = known.get(p.id)
        rows.append(
            OverviewProduct(
                id=p.id, name=p.name, brand=p.brand, quantity=float(p.quantity), unit=p.unit, image_url=p.image_url, bought=day is not None,
                last_bought=day.isoformat() if day else None, price=best["price"] if best else None,
                unit_price=best["unit_price"] if best else None, unit_label=best["unit_label"] if best else None,
                store_name=best["store_name"] if best else None,
            )
        )  # fmt: skip
    priced = [r for r in rows if r.unit_price is not None]
    comparable = len({r.unit_label for r in priced}) == 1
    amount = level.amount
    base = _out(food).dict()
    return Overview(
        **base, total_amount=float(amount.value) if amount else 0.0, total_unit=amount.unit if amount else "g",
        min_amount=float(level.min_amount) if level.min_amount is not None else None,
        min_unit=measures.BASE_UNIT.get(level.min_kind), low=level.low, parent=ref(food.parent) if food.parent_id else None, products=rows,
        cheapest_product_id=min(priced, key=lambda r: r.unit_price).id if priced and comparable else None,
        substitutes=[ref(f) for f in food.substitutes.all()],
    )  # fmt: skip


@router.put("/foods/{food_id}/minimum", response=FoodOut)
def set_minimum(request, food_id: int, data: Minimum):
    food = get_food(food_id)
    setting, _ = FoodSetting.objects.get_or_create(household=request.household, food=food)
    if data.amount is None:
        setting.min_amount, setting.min_kind = None, ""
    else:
        value, base = units.to_base(Decimal(str(data.amount)), data.unit)
        setting.min_amount, setting.min_kind = value, measures.KIND_OF_BASE[base]
    setting.save(update_fields=["min_amount", "min_kind"])
    return _out(food)


@router.put("/foods/{food_id}/substitutes", response=FoodOut)
def set_substitutes(request, food_id: int, data: SubstitutesIn):
    food = get_food(food_id)
    if food.id in data.food_ids:
        raise HttpError(422, "A food can't replace itself.")
    food.substitutes.set(Food.objects.filter(id__in=data.food_ids))
    return _out(food)


@router.get("/stock/foods", response=list[LevelOut])
def stock_by_food(request):
    rows = [
        LevelOut(
            food_id=x.food.id, name=x.food.label, total_amount=float(x.amount.value), total_unit=x.amount.unit, product_count=x.products,
            min_amount=float(x.min_amount) if x.min_amount is not None else None, low=x.low,
        )
        for x in services.levels(request.household)
    ]  # fmt: skip
    return sorted(rows, key=lambda r: r.name)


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
