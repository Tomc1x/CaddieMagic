import re
from datetime import date
from decimal import Decimal
from typing import Literal

from django.db import IntegrityError
from django.db.models import Q
from ninja import Field, File, Query, Router, Schema, Status
from ninja.errors import HttpError
from ninja.files import UploadedFile

from apps.core import media
from apps.core.auth import can_delete_price, require_moderator
from apps.foods import services as foods
from apps.foods.api import FoodRef
from apps.stores.models import Store

from . import openprices, pricing, services
from .models import PriceReading, Product
from .providers.base import ProviderError

router = Router(tags=["catalog"])

UnitName = Literal["g", "kg", "ml", "L", "pc"]
GradeName = Literal["A", "B", "C", "D", "E", ""]
MANUAL_BARCODE = re.compile(r"^\d{4,14}$")  # saisie manuelle : codes de magasin acceptés, pas de contrôle GS1
DUPLICATE = "A product with this barcode already exists."


# ───────── Schémas ─────────
class ProductIn(Schema):
    name: str = Field(max_length=200)
    brand: str = Field("", max_length=120)
    quantity: float = Field(gt=0, lt=1_000_000)  # contenu total du lot : 3 briques de 200 ml → 600
    unit: UnitName
    pack_count: int = Field(1, ge=1, le=99)  # nombre de portions du lot
    bulk: bool = False  # vrac ou sans emballage
    barcode: str | None = None
    kcal: float | None = Field(None, ge=0, le=10000)
    fat: float | None = Field(None, ge=0, le=100)
    sugars: float | None = Field(None, ge=0, le=100)
    protein: float | None = Field(None, ge=0, le=100)
    salt: float | None = Field(None, ge=0, le=100)
    nutri_score: GradeName = ""
    allergens: list[str] = Field(default_factory=list, max_length=30)
    image_url: str = Field("", max_length=500)


class StorePriceOut(Schema):
    store_id: int
    store_name: str
    price: float
    unit_price: float
    unit_label: str
    observed_on: str
    trend_pct: float
    trend_dir: Literal["up", "down", "flat"]


class ProductOut(Schema):
    id: int
    barcode: str | None
    name: str
    brand: str
    quantity: float
    unit: str
    pack_count: int = 1
    bulk: bool = False
    kcal: float | None
    fat: float | None
    sugars: float | None
    protein: float | None
    salt: float | None
    nutri_score: str
    allergens: list[str]
    image_url: str
    source: str
    confidence: float
    prices_by_store: list[StorePriceOut] = []
    cheapest_store_id: int | None = None
    food: FoodRef | None = None
    food_certain: bool = False
    ready_meal: bool = False
    made_in: str = ""


class ProductListItem(Schema):
    id: int
    barcode: str | None
    name: str
    brand: str
    quantity: float
    unit: str
    pack_count: int = 1
    bulk: bool = False
    nutri_score: str
    image_url: str
    source: str


class ProductPage(Schema):
    items: list[ProductListItem]
    total: int


class SearchParams(Schema):
    q: str = ""
    nutri: str = ""  # ex. "A,B"
    limit: int = Field(50, ge=1, le=100)
    offset: int = Field(0, ge=0)


class PriceIn(Schema):
    store_id: int
    price: float = Field(gt=0, lt=100_000)
    observed_on: date | None = None


class PriceOut(Schema):
    id: int
    store_id: int
    price: float
    observed_on: str
    source: str
    unit_price: float
    unit_label: str
    can_delete: bool = False  # l'auteur du relevé ou un admin


# ───────── Aides ─────────
def _f(v: Decimal | None) -> float | None:
    return float(v) if v is not None else None


def _dec(v: float | None) -> Decimal | None:
    return None if v is None else Decimal(str(v))


def _out(p: Product) -> ProductOut:
    rows, cheapest = pricing.summarize(p)
    return ProductOut(
        id=p.id, barcode=p.barcode, name=p.name, brand=p.brand, quantity=float(p.quantity), unit=p.unit,
        pack_count=p.pack_count, bulk=p.bulk, kcal=_f(p.kcal), fat=_f(p.fat), sugars=_f(p.sugars), protein=_f(p.protein), salt=_f(p.salt),
        nutri_score=p.nutri_score, allergens=p.allergens, image_url=p.image_url, source=p.source, confidence=p.confidence,
        prices_by_store=rows, cheapest_store_id=cheapest, food=FoodRef(id=p.food_id, name=p.food.label) if p.food_id else None,
        food_certain=p.food_certain, ready_meal=p.ready_meal, made_in=p.made_in,
    )  # fmt: skip


def _fields(data: ProductIn) -> dict:
    name = data.name.strip()
    if not name:
        raise HttpError(422, "A name is required.")
    barcode = (data.barcode or "").strip() or None
    if barcode and not MANUAL_BARCODE.match(barcode):
        raise HttpError(422, "A barcode has 4 to 14 digits.")
    return {
        "name": name, "brand": data.brand.strip(), "quantity": Decimal(str(round(data.quantity, 3))), "unit": data.unit, "barcode": barcode,
        "pack_count": data.pack_count, "bulk": data.bulk,
        "kcal": _dec(data.kcal), "fat": _dec(data.fat), "sugars": _dec(data.sugars), "protein": _dec(data.protein), "salt": _dec(data.salt),
        "nutri_score": data.nutri_score, "allergens": [a.strip() for a in data.allergens if a.strip()], "image_url": data.image_url.strip(),
    }  # fmt: skip


def _get(product_id: int) -> Product:
    p = Product.objects.filter(id=product_id).first()
    if p is None:
        raise HttpError(404, "Product not found.")
    return p


# ───────── Produits ─────────
@router.get("/products/lookup", response=ProductOut)
def lookup(request, barcode: str):
    """Cherche un code-barres : base locale, puis sources externes en cascade (voir PRODUCT_PROVIDERS)."""
    try:
        return _out(foods.attach(services.lookup_barcode(barcode, user=request.user)))
    except services.InvalidBarcode as e:
        raise HttpError(422, str(e)) from e
    except services.NotFound as e:
        raise HttpError(404, str(e)) from e
    except services.SourcesUnavailable as e:
        raise HttpError(503, str(e)) from e


class OnlineItem(Schema):
    barcode: str
    name: str
    brand: str
    quantity: float | None  # None : la source ne la donne pas
    unit: str | None
    nutri_score: str
    image_url: str
    source: str
    known: bool
    product_id: int | None = None


class OnlineResults(Schema):
    items: list[OnlineItem]


@router.get("/products/search-online", response=OnlineResults)
def search_online(request, q: str):
    """Recherche par nom dans les bases ouvertes. Rien n'est enregistré avant que l'utilisateur choisisse un résultat."""
    try:
        return {"items": services.search_online(q)}
    except ValueError as e:
        raise HttpError(422, str(e)) from e
    except services.SourcesUnavailable as e:
        raise HttpError(503, str(e)) from e


@router.get("/products", response=ProductPage)
def search(request, params: Query[SearchParams]):
    qs = Product.objects.all()
    q = params.q.strip()
    if q:
        qs = qs.filter(Q(name__icontains=q) | Q(brand__icontains=q) | Q(barcode__icontains=q))
    grades = [g for g in params.nutri.upper().replace(" ", "").split(",") if g and g in "ABCDE"]
    if grades:
        qs = qs.filter(nutri_score__in=grades)
    total = qs.count()
    items = [
        ProductListItem(
            id=p.id, barcode=p.barcode, name=p.name, brand=p.brand, quantity=float(p.quantity), unit=p.unit,
            pack_count=p.pack_count, bulk=p.bulk, nutri_score=p.nutri_score, image_url=p.image_url, source=p.source,
        )
        for p in qs[params.offset : params.offset + params.limit]
    ]  # fmt: skip
    return ProductPage(items=items, total=total)


@router.post("/products", response={201: ProductOut})
def create(request, data: ProductIn):
    fields = _fields(data)
    if fields["barcode"] and Product.objects.filter(barcode=fields["barcode"]).exists():
        raise HttpError(409, DUPLICATE)
    try:
        p = Product.objects.create(**fields, source="manual", confidence=1.0, created_by=request.user)
    except IntegrityError as e:
        raise HttpError(409, DUPLICATE) from e
    return Status(201, _out(foods.attach(p)))


@router.get("/products/{product_id}", response=ProductOut)
def detail(request, product_id: int):
    return _out(_get(product_id))


@router.put("/products/{product_id}", response=ProductOut)
def update(request, product_id: int, data: ProductIn):
    p = _get(product_id)
    fields = _fields(data)
    if fields["barcode"] and Product.objects.filter(barcode=fields["barcode"]).exclude(id=p.id).exists():
        raise HttpError(409, DUPLICATE)
    for k, v in fields.items():
        setattr(p, k, v)
    p.confidence = 1.0  # corrigé par un humain du foyer ; la source d'origine reste visible
    p.save()
    return _out(p)


class QualityIn(Schema):
    ready_meal: bool
    made_in: str = Field("", max_length=120)


@router.put("/products/{product_id}/quality", response=ProductOut)
def update_quality(request, product_id: int, data: QualityIn):
    p = _get(product_id)
    p.ready_meal, p.made_in = data.ready_meal, data.made_in.strip()
    p.save(update_fields=["ready_meal", "made_in"])
    return _out(p)


@router.post("/products/{product_id}/photo", response=ProductOut)
def upload_photo(request, product_id: int, image: File[UploadedFile]):
    """Photo prise par un membre : remplace celle d'avant (la fiche est commune à tous les foyers)."""
    p = _get(product_id)
    url = media.save_image(image, "products")
    media.delete_local(p.image_url)
    p.image_url = url
    p.save(update_fields=["image_url"])
    return _out(p)


@router.delete("/products/{product_id}/photo", response=ProductOut)
def remove_photo(request, product_id: int):
    p = _get(product_id)
    media.delete_local(p.image_url)
    p.image_url = ""
    p.save(update_fields=["image_url"])
    return _out(p)


@router.delete("/products/{product_id}", response={204: None})
def delete(request, product_id: int):
    require_moderator(request)  # fiche commune à tous les foyers : supprime aussi tout l'historique de prix
    _get(product_id).delete()
    return Status(204, None)


# ───────── Prix ─────────
class ExternalPriceOut(Schema):
    price: float
    date: str
    store_name: str
    city: str


class ExternalPrices(Schema):
    median: float | None
    count: int
    items: list[ExternalPriceOut]
    source: str = "Open Prices"


@router.get("/products/{product_id}/external-prices", response=ExternalPrices)
def external_prices(request, product_id: int):
    """Prix récents constatés ailleurs par la communauté (Open Prices). Indicatif, jamais enregistré dans l'historique du foyer."""
    p = _get(product_id)
    try:
        found = openprices.external_prices(p.barcode, openprices.OpenPricesClient())
    except ProviderError as e:
        raise HttpError(503, "Open Prices is unreachable right now.") from e
    found = sorted(found, key=lambda x: x.date, reverse=True)
    med = openprices.median_of(found)
    return ExternalPrices(
        median=float(med) if med is not None else None, count=len(found),
        items=[ExternalPriceOut(price=float(x.price), date=x.date.isoformat(), store_name=x.store_name, city=x.city) for x in found[:8]],
    )  # fmt: skip


def _price_out(p: Product, r: PriceReading, user=None) -> PriceOut:
    value, label = p.unit_price(r.price)
    return PriceOut(
        id=r.id, store_id=r.store_id, price=float(r.price), observed_on=r.observed_on.isoformat(), source=r.source,
        unit_price=float(value), unit_label=label,
        can_delete=bool(user and can_delete_price(user, r)),
    )  # fmt: skip


@router.get("/products/{product_id}/prices", response=list[PriceOut])
def price_history(request, product_id: int, store_id: int | None = None):
    p = _get(product_id)
    qs = p.prices.order_by("observed_on", "id")
    if store_id is not None:
        qs = qs.filter(store_id=store_id)
    return [_price_out(p, r, request.user) for r in qs]


@router.post("/products/{product_id}/prices", response={201: PriceOut})
def add_price(request, product_id: int, data: PriceIn):
    p = _get(product_id)
    store = Store.objects.filter(id=data.store_id).first()
    if store is None:
        raise HttpError(404, "Store not found.")
    amount = Decimal(str(data.price))
    if amount.as_tuple().exponent < -2:
        raise HttpError(422, "A price has at most 2 decimals.")
    on = data.observed_on or date.today()
    if on > date.today():
        raise HttpError(422, "The date cannot be in the future.")
    r = PriceReading.objects.create(product=p, store=store, price=amount, observed_on=on, created_by=request.user)
    return Status(201, _price_out(p, r, request.user))


@router.delete("/products/{product_id}/prices/{price_id}", response={204: None})
def delete_price(request, product_id: int, price_id: int):
    r = PriceReading.objects.select_related("created_by").filter(id=price_id, product_id=product_id).first()
    if r is None:
        raise HttpError(404, "Price not found.")
    if not can_delete_price(request.user, r):
        raise HttpError(403, "Admins only.")
    r.delete()
    return Status(204, None)
