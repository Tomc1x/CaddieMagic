from datetime import date, timedelta
from decimal import Decimal
from typing import Literal

from django.conf import settings
from django.db import transaction
from ninja import Field, Query, Router, Schema, Status
from ninja.errors import HttpError

from apps.catalog.models import Product
from apps.catalog.units import to_base
from apps.foods.models import Food
from apps.shopping.models import ShoppingList

from .models import Reason, StockItem, StockMovement

router = Router(tags=["inventory"])


# ───────── Schémas ─────────
# Deux façons de dire une quantité : en conditionnements (`quantity`, `delta` : 2 paquets, 0,5 paquet) ou en
# quantité réelle (`amount` : 330 g, 200 ml, 4 pièces — toujours en g, ml ou pièces).
MAX_AMOUNT = 10_000_000


class StockIn(Schema):
    product_id: int
    quantity: float = Field(1, gt=0, lt=1000)
    amount: float | None = Field(None, gt=0, lt=MAX_AMOUNT)  # prioritaire sur `quantity`
    place: str = Field("", max_length=60)
    expires_on: date | None = None


class BulkIn(Schema):
    """Vrac ou sans emballage (riz transvasé, tomates, amandes au poids) : un nom et ce qu'on a, sans code-barres."""

    name: str = Field(max_length=200)
    food_id: int | None = None
    amount: float = Field(gt=0, lt=MAX_AMOUNT)
    unit: Literal["g", "kg", "ml", "L", "pc"]
    place: str = Field("", max_length=60)
    expires_on: date | None = None


class StockPatch(Schema):
    quantity: float | None = Field(None, ge=0, lt=1000)
    amount: float | None = Field(None, ge=0, lt=MAX_AMOUNT)  # ce qui reste réellement ; prioritaire sur `quantity`
    place: str | None = Field(None, max_length=60)
    expires_on: date | None = None  # fourni et nul : on retire la date
    min_quantity: float | None = Field(None, ge=0, lt=1000)
    min_amount: float | None = Field(None, ge=0, lt=MAX_AMOUNT)


class AdjustIn(Schema):
    delta: float = Field(0, gt=-1000, lt=1000)  # en conditionnements
    amount: float | None = Field(None, gt=-MAX_AMOUNT, lt=MAX_AMOUNT)  # ou en quantité réelle : -120 = « j'ai utilisé 120 g »


class StockOut(Schema):
    id: int
    product_id: int
    name: str
    brand: str
    unit: str
    pack_quantity: float
    pack_count: int = 1  # portions par conditionnement
    bulk: bool = False
    base_unit: str = "pc"  # unité de `amount` : g, ml ou pc
    image_url: str
    food_id: int | None = None
    food_name: str | None = None
    quantity: float  # en conditionnements
    amount: float = 0  # ce qui reste réellement, en `base_unit`
    place: str
    expires_on: str | None
    min_quantity: float
    min_amount: float = 0
    low: bool
    expired: bool
    expiring_soon: bool


class PaidOut(Schema):
    unit_price: float  # prix d'un conditionnement, d'après le ticket
    purchased_on: str
    store_name: str | None
    receipt_id: int


class StockDetail(StockOut):
    last_paid: PaidOut | None = None


class MovementOut(Schema):
    id: int
    delta: float
    amount: float = 0  # le même mouvement en quantité réelle
    reason: str
    created_at: str


class Summary(Schema):
    total: int
    expired: int
    expiring_soon: int
    low: int


class Filters(Schema):
    filter: Literal["all", "soon", "low"] = "all"


# ───────── Aides ─────────
def _soon_days() -> int:
    return getattr(settings, "STOCK_EXPIRY_SOON_DAYS", 3)


def _flags(it: StockItem) -> tuple[bool, bool, bool]:
    today = date.today()
    expired = it.expires_on is not None and it.expires_on < today
    soon = it.expires_on is not None and not expired and it.expires_on <= today + timedelta(days=_soon_days())
    low = it.min_quantity > 0 and it.quantity <= it.min_quantity
    return expired, soon, low


SIX = Decimal("0.000001")


def pack_size(p: Product) -> tuple[Decimal, str]:
    """Le contenu d'un conditionnement en unité de base : (1000, "g") pour 1 kg."""
    return to_base(p.quantity, p.unit)


def _amount(p: Product, packs: Decimal) -> float:
    return round(float(packs * pack_size(p)[0]), 3)


def _packs(p: Product, amount: float) -> Decimal:
    """Quantité réelle → conditionnements (6 décimales : au gramme près même sur un sac de 10 kg)."""
    return (Decimal(str(amount)) / pack_size(p)[0]).quantize(SIX)


def _out(it: StockItem) -> StockOut:
    p = it.product
    expired, soon, low = _flags(it)
    return StockOut(
        id=it.id, product_id=p.id, name=p.name, brand=p.brand, unit=p.unit, pack_quantity=float(p.quantity), pack_count=p.pack_count,
        bulk=p.bulk, base_unit=pack_size(p)[1], image_url=p.image_url,
        food_id=p.food_id, food_name=p.food.label if p.food_id else None, quantity=float(it.quantity), amount=_amount(p, it.quantity),
        place=it.place, expires_on=it.expires_on.isoformat() if it.expires_on else None, min_quantity=float(it.min_quantity),
        min_amount=_amount(p, it.min_quantity), low=low, expired=expired, expiring_soon=soon,
    )  # fmt: skip


def _get(request, item_id: int) -> StockItem:
    it = StockItem.objects.select_related("product").filter(id=item_id, household=request.household).first()
    if it is None:
        raise HttpError(404, "Stock item not found.")
    return it


def add_to_stock(
    *,
    household,
    product: Product,
    quantity: Decimal,
    place: str = "",
    expires_on: date | None = None,
    user=None,
    reason: str = Reason.ADDED,
) -> StockItem:
    """Ajoute au stock : fusionne avec la ligne du même produit au même emplacement (date de péremption la plus proche conservée)."""
    place = place.strip()
    with transaction.atomic():
        it, created = StockItem.objects.select_for_update().get_or_create(
            household=household, product=product, place=place, defaults={"quantity": quantity, "expires_on": expires_on}
        )
        if not created:
            it.quantity += quantity
            if expires_on and (it.expires_on is None or expires_on < it.expires_on):
                it.expires_on = expires_on
            it.save()
        StockMovement.objects.create(item=it, delta=quantity, reason=reason, created_by=user)
    return it


# ───────── Inventaire ─────────
@router.get("/stock/summary", response=Summary)
def summary(request):
    flags = [_flags(i) for i in StockItem.objects.filter(household=request.household)]
    return Summary(total=len(flags), expired=sum(f[0] for f in flags), expiring_soon=sum(f[1] for f in flags), low=sum(f[2] for f in flags))


@router.get("/stock", response=list[StockOut])
def list_stock(request, params: Query[Filters]):
    out = [_out(i) for i in StockItem.objects.filter(household=request.household).select_related("product")]
    if params.filter == "soon":
        out = [i for i in out if i.expired or i.expiring_soon]
    elif params.filter == "low":
        out = [i for i in out if i.low]
    return out


@router.post("/stock", response={201: StockOut})
def create_stock(request, data: StockIn):
    product = Product.objects.filter(id=data.product_id).first()
    if product is None:
        raise HttpError(404, "Product not found.")
    quantity = _packs(product, data.amount) if data.amount is not None else Decimal(str(round(data.quantity, 3)))
    if quantity <= 0:
        raise HttpError(422, "The quantity must be above zero.")
    it = add_to_stock(
        household=request.household, product=product, quantity=quantity, place=data.place, expires_on=data.expires_on, user=request.user,
    )  # fmt: skip
    return Status(201, _out(StockItem.objects.select_related("product").get(id=it.id)))


# Référence d'un produit en vrac : on suit le poids (1 kg), le volume (1 L) ou les pièces.
# Le prix relevé est donc au kg, au L ou à la pièce.
BULK_REFERENCE = {"g": (Decimal(1), "kg"), "ml": (Decimal(1), "L"), "pc": (Decimal(1), "pc")}


@router.post("/stock/bulk", response={201: StockOut})
def add_bulk(request, data: BulkIn):
    """Ajoute du vrac ou un produit sans emballage. La fiche « vrac » est commune à tous les foyers et réutilisée."""
    name = data.name.strip()
    if not name:
        raise HttpError(422, "A name is required.")
    food = None
    if data.food_id is not None:
        food = Food.objects.filter(id=data.food_id).first()
        if food is None:
            raise HttpError(404, "Food not found.")
    amount, base = to_base(Decimal(str(data.amount)), data.unit)
    ref_quantity, ref_unit = BULK_REFERENCE[base]
    product = Product.objects.filter(bulk=True, name__iexact=name, unit=ref_unit).order_by("id").first()
    if product is None:
        product = Product.objects.create(
            name=name, quantity=ref_quantity, unit=ref_unit, bulk=True, food=food, food_certain=food is not None,
            source="manual", created_by=request.user,
        )  # fmt: skip
    elif food is not None and product.food_id is None:
        product.food, product.food_certain = food, True
        product.save(update_fields=["food", "food_certain", "updated_at"])
    it = add_to_stock(
        household=request.household, product=product, quantity=_packs(product, float(amount)), place=data.place,
        expires_on=data.expires_on, user=request.user,
    )  # fmt: skip
    return Status(201, _out(StockItem.objects.select_related("product").get(id=it.id)))


def last_paid(household, product_id: int) -> PaidOut | None:
    """Ce que le foyer a payé ce produit la dernière fois, d'après ses tickets validés."""
    from apps.receipts.models import Decision, ReceiptLine, Status

    line = (
        ReceiptLine.objects.select_related("receipt__store")
        .filter(receipt__household=household, receipt__status=Status.CONFIRMED, product_id=product_id)
        .exclude(decision=Decision.PENDING)
        .order_by("-receipt__purchased_on", "-id")
        .first()
    )
    if line is None:
        return None
    r = line.receipt
    return PaidOut(
        unit_price=float((line.price / line.quantity).quantize(Decimal("0.01"))), purchased_on=r.purchased_on.isoformat(),
        store_name=r.store.name if r.store_id else None, receipt_id=r.id,
    )  # fmt: skip


@router.get("/stock/{item_id}", response=StockDetail)
def stock_detail(request, item_id: int):
    it = _get(request, item_id)
    return StockDetail(**_out(it).dict(), last_paid=last_paid(request.household, it.product_id))


@router.put("/stock/{item_id}", response=StockOut)
def update_stock(request, item_id: int, data: StockPatch):
    it = _get(request, item_id)
    sent = data.model_fields_set
    if data.place is not None:
        place = data.place.strip()
        if StockItem.objects.filter(household_id=it.household_id, product=it.product, place=place).exclude(id=it.id).exists():
            raise HttpError(409, "This product is already in the stock at that place.")
        it.place = place
    if "expires_on" in sent:
        it.expires_on = data.expires_on
    if data.min_amount is not None:
        it.min_quantity = _packs(it.product, data.min_amount)
    elif data.min_quantity is not None:
        it.min_quantity = Decimal(str(round(data.min_quantity, 3)))
    if data.amount is not None or data.quantity is not None:
        new = _packs(it.product, data.amount) if data.amount is not None else Decimal(str(round(data.quantity, 3)))
        diff = new - it.quantity
        it.quantity = new
        if diff != 0:
            StockMovement.objects.create(item=it, delta=diff, reason=Reason.ADJUST, created_by=request.user)
    it.save()
    return _out(it)


@router.post("/stock/{item_id}/adjust", response=StockOut)
def adjust_stock(request, item_id: int, data: AdjustIn):
    it = _get(request, item_id)
    delta = _packs(it.product, data.amount) if data.amount is not None else Decimal(str(round(data.delta, 3)))
    if delta == 0:
        raise HttpError(422, "The change cannot be zero.")
    actual = max(delta, -it.quantity)  # on ne descend jamais sous zéro ; l'historique garde ce qui a réellement bougé
    if actual != 0:
        it.quantity += actual
        it.save()
        StockMovement.objects.create(item=it, delta=actual, reason=Reason.USED if actual < 0 else Reason.ADDED, created_by=request.user)
    return _out(it)


@router.delete("/stock/{item_id}", response={204: None})
def delete_stock(request, item_id: int):
    _get(request, item_id).delete()
    return Status(204, None)


@router.get("/stock/{item_id}/movements", response=list[MovementOut])
def movements(request, item_id: int):
    it = _get(request, item_id)
    return [
        MovementOut(
            id=m.id, delta=float(m.delta), amount=_amount(it.product, m.delta), reason=m.reason, created_at=m.created_at.isoformat()
        )
        for m in it.movements.all()[:50]
    ]


# ───────── Courses faites : de la liste vers le stock ─────────
class MovedOut(Schema):
    moved: int
    kept_free_items: int


def move_checked_to_stock(lst: ShoppingList, user) -> tuple[int, int]:
    """Les produits cochés entrent au stock et quittent la liste ; les articles libres cochés restent (rien à stocker)."""
    checked = list(lst.items.filter(checked=True).select_related("product"))
    moved = 0
    for it in checked:
        if it.product_id:
            add_to_stock(household=lst.household, product=it.product, quantity=it.quantity, user=user, reason=Reason.FROM_LIST)
            it.delete()
            moved += 1
    lst.save(update_fields=["updated_at"])
    return moved, sum(1 for it in checked if not it.product_id)


@router.post("/lists/{list_id}/checked-to-stock", response=MovedOut)
@transaction.atomic
def checked_to_stock(request, list_id: int):
    lst = ShoppingList.objects.filter(id=list_id, household=request.household).first()
    if lst is None:
        raise HttpError(404, "List not found.")
    moved, kept = move_checked_to_stock(lst, request.user)
    return MovedOut(moved=moved, kept_free_items=kept)
