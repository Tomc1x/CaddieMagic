from datetime import date
from decimal import Decimal
from typing import Literal

from django.conf import settings
from django.db import transaction
from django.db.models import Sum
from django.db.models.functions import TruncMonth
from django.utils import timezone
from ninja import Field, File, Query, Router, Schema, Status
from ninja.errors import HttpError
from ninja.files import UploadedFile

from apps.catalog.models import PriceReading, PriceSource, Product
from apps.inventory.api import add_to_stock, move_checked_to_stock
from apps.inventory.models import Reason
from apps.shopping.models import ListItem, ShoppingList
from apps.stores.models import Store

from . import models as m
from .matching import CATALOG_THRESHOLD, LIST_THRESHOLD, normalize, pair_lines, similarity, size_fits
from .ocr import OcrUnavailable, read_image
from .parser import parse

router = Router(tags=["receipts"])
IMAGE_SIGNATURES = (b"\xff\xd8\xff", b"\x89PNG\r\n\x1a\n", b"RIFF", b"II*\x00", b"MM\x00*")


# ───────── Schémas ─────────
class LineProduct(Schema):
    id: int
    name: str
    brand: str
    image_url: str


class LineOut(Schema):
    id: int
    raw: str
    label: str
    quantity: float
    price: float
    product: LineProduct | None
    list_item_id: int | None
    list_item_name: str | None
    decision: str
    # on_list : sur la liste et coché · to_check : sur la liste, à cocher · known : produit connu, hors liste
    # unknown : à scanner · added : ajouté hors liste · secondary : n'entre pas au stock
    state: str


class MissingItem(Schema):
    id: int
    name: str


class ReceiptOut(Schema):
    id: int
    list_id: int | None
    list_name: str | None
    store_id: int | None
    store_name: str | None
    purchased_on: str
    status: str
    total: float | None
    lines_total: float
    amount: float
    lines: list[LineOut]
    checked_not_on_receipt: list[MissingItem]
    raw_text: str = ""  # le texte tel que lu sur la photo, pour vérifier une ligne manquante


class ReceiptSummary(Schema):
    id: int
    store_name: str | None
    purchased_on: str
    status: str
    amount: float


class ReceiptPatch(Schema):
    store_id: int | None = None
    purchased_on: date | None = None


class LineIn(Schema):
    label: str = Field(min_length=1, max_length=200)
    quantity: float = Field(1, gt=0, lt=1000)
    price: float = Field(ge=0, lt=100000)


class LinePatch(Schema):
    label: str | None = Field(None, min_length=1, max_length=200)
    quantity: float | None = Field(None, gt=0, lt=1000)
    price: float | None = Field(None, ge=0, lt=100000)
    product_id: int | None = None
    list_item_id: int | None = None
    decision: Literal["pending", "accepted", "secondary"] | None = None


class ConfirmOut(Schema):
    moved: int
    added: int
    prices: int
    secondary: int


class MonthTotal(Schema):
    month: str
    total: float


class StoreTotal(Schema):
    store_id: int | None
    name: str | None
    total: float


class CategoryTotal(Schema):
    name: str | None  # le rayon du produit ; vide : rayon inconnu ou ligne sans produit
    total: float


class SpendingOut(Schema):
    month: str
    total: float
    previous_total: float
    secondary_total: float
    budget: float | None
    months: list[MonthTotal]
    by_store: list[StoreTotal]
    by_category: list[CategoryTotal] = []
    savings: float = 0.0  # payé en moins qu'en moyenne dans vos autres magasins
    savings_lines: int = 0  # lignes pour lesquelles une comparaison était possible


class SpendingQuery(Schema):
    month: str | None = Field(None, pattern=r"^\d{4}-(0[1-9]|1[0-2])$")


class BudgetIn(Schema):
    amount: float | None = Field(None, ge=0, lt=1000000)


class BudgetOut(Schema):
    amount: float | None


# ───────── Aides ─────────
def _state(line: m.ReceiptLine) -> str:
    if line.decision == m.Decision.SECONDARY:
        return "secondary"
    if line.list_item_id:
        return "on_list" if line.decision == m.Decision.ACCEPTED else "to_check"
    if line.decision == m.Decision.ACCEPTED and line.product_id:
        return "added"
    return "known" if line.product_id else "unknown"


def _line_out(line: m.ReceiptLine) -> LineOut:
    p = line.product
    return LineOut(
        id=line.id, raw=line.raw, label=line.label, quantity=float(line.quantity), price=float(line.price),
        product=LineProduct(id=p.id, name=p.name, brand=p.brand, image_url=p.image_url) if p else None,
        list_item_id=line.list_item_id, list_item_name=line.list_item.name if line.list_item_id else None,
        decision=line.decision, state=_state(line),
    )  # fmt: skip


def _lines(r: m.Receipt) -> list[m.ReceiptLine]:
    return list(r.lines.select_related("product", "list_item__product"))


def _out(r: m.Receipt) -> ReceiptOut:
    lines = _lines(r)
    linked = {x.list_item_id for x in lines}
    missing = []
    if r.list_id:
        missing = [
            MissingItem(id=i.id, name=i.name) for i in r.list.items.filter(checked=True).select_related("product") if i.id not in linked
        ]
    return ReceiptOut(
        id=r.id, list_id=r.list_id, list_name=r.list.name if r.list_id else None, store_id=r.store_id,
        store_name=r.store.name if r.store_id else None, purchased_on=r.purchased_on.isoformat(), status=r.status,
        total=float(r.total) if r.total is not None else None, lines_total=float(sum((x.price for x in lines), Decimal("0"))),
        amount=float(r.amount), lines=[_line_out(x) for x in lines], checked_not_on_receipt=missing, raw_text=r.raw_text,
    )  # fmt: skip


def _get(request, receipt_id: int) -> m.Receipt:
    r = m.Receipt.objects.select_related("list", "store").filter(id=receipt_id, household=request.household).first()
    if r is None:
        raise HttpError(404, "Receipt not found.")
    return r


def _draft(request, receipt_id: int) -> m.Receipt:
    r = _get(request, receipt_id)
    if r.status != m.Status.DRAFT:
        raise HttpError(409, "This receipt is already confirmed.")
    return r


def _list(request, list_id: int) -> ShoppingList:
    lst = ShoppingList.objects.select_related("store").filter(id=list_id, household=request.household).first()
    if lst is None:
        raise HttpError(404, "List not found.")
    return lst


def _known_product(household, label: str) -> Product | None:
    """Un libellé déjà appris par ce foyer, sinon un produit du catalogue au nom très proche."""
    alias = m.ReceiptAlias.objects.select_related("product").filter(household=household, text=normalize(label)).first()
    if alias:
        return alias.product
    same_size = [p for p in Product.objects.all() if size_fits(label, p)]
    best = max(same_size, key=lambda p: similarity(label, p.name, p.brand), default=None)
    return best if best and similarity(label, best.name, best.brand) >= CATALOG_THRESHOLD else None


def _product_of_food(household, food, label: str) -> Product | None:
    """Sur une ligne sans marque, le ticket dit quel produit a été pris : libellé appris, sinon le plus proche de la bonne taille."""
    if food is None:
        return None
    alias = (
        m.ReceiptAlias.objects.select_related("product").filter(household=household, text=normalize(label), product__food=food).first()
    )
    if alias:
        return alias.product
    same_size = [p for p in food.products.all() if size_fits(label, p)]
    if len(same_size) == 1:
        return same_size[0]
    return max(same_size, key=lambda p: similarity(label, p.name, p.brand), default=None)


def _pair_by_food(household, lines: list[m.ReceiptLine], items: dict[int, ListItem], pairs: dict[int, int]) -> None:
    """Une ligne dont le libellé désigne un aliment de la liste rejoint cette ligne, même si les mots diffèrent."""
    used = set(pairs.values())
    open_foods = {i.food_id: i.id for i in items.values() if i.food_id and i.id not in used}
    for index, line in enumerate(lines):
        if index in pairs:
            continue
        known = _known_product(household, line.label)
        food_id = known.food_id if known else None
        if food_id in open_foods:
            pairs[index] = open_foods.pop(food_id)


def _attach(household, line: m.ReceiptLine, item: ListItem | None) -> None:
    """Relie une ligne à un article de la liste, ou à défaut à un produit connu. Un article coché est acquis d'office."""
    line.list_item = item
    if item is not None:
        line.product = item.product or _product_of_food(household, item.food, line.label)
        line.decision = m.Decision.ACCEPTED if item.checked else m.Decision.PENDING
    else:
        line.product = _known_product(household, line.label)


def _unused_items(r: m.Receipt, label_used: set[int]) -> list[tuple[int, str, str]]:
    if not r.list_id:
        return []
    items = r.list.items.select_related("product")
    return [(i.id, i.name, i.product.brand if i.product_id else "") for i in items if i.id not in label_used]


def _new_receipt(lst: ShoppingList, text: str, user) -> m.Receipt:
    parsed = parse(text)
    with transaction.atomic():
        r = m.Receipt.objects.create(
            household=lst.household, list=lst, store=lst.store, purchased_on=parsed.purchased_on or date.today(), total=parsed.total,
            raw_text=text, created_by=user,
        )  # fmt: skip
        lines = [
            m.ReceiptLine(receipt=r, raw=x.raw[:300], label=x.label[:200], quantity=x.quantity, price=x.price) for x in parsed.lines
        ]
        items = {i.id: i for i in lst.items.select_related("product")}
        pairs = pair_lines([x.label for x in lines], _unused_items(r, set()), fits=lambda label, cid: size_fits(label, items[cid].product))
        _pair_by_food(lst.household, lines, items, pairs)
        for index, line in enumerate(lines):
            _attach(lst.household, line, items.get(pairs.get(index)))
            line.save()
    return r


# ───────── Lecture du ticket ─────────
@router.post("/lists/{list_id}/receipts", response={201: ReceiptOut})
def scan_receipt(request, list_id: int, image: File[UploadedFile]):
    lst = _list(request, list_id)
    data = image.read()
    if len(data) > settings.RECEIPT_MAX_BYTES:
        raise HttpError(422, "This photo is too large.")
    if not data.startswith(IMAGE_SIGNATURES):
        raise HttpError(422, "Upload a photo of the receipt (JPEG, PNG or WebP).")
    try:
        text = read_image(data)
    except OcrUnavailable as e:
        raise HttpError(503, "Receipt reading isn't available on this server.") from e
    return Status(201, _out(_new_receipt(lst, text, request.user)))


@router.post("/lists/{list_id}/receipts/manual", response={201: ReceiptOut})
def manual_receipt(request, list_id: int):
    return Status(201, _out(_new_receipt(_list(request, list_id), "", request.user)))


@router.get("/receipts", response=list[ReceiptSummary])
def receipts(request):
    rows = m.Receipt.objects.filter(household=request.household).select_related("store")[:30]
    return [
        ReceiptSummary(
            id=r.id, store_name=r.store.name if r.store_id else None, purchased_on=r.purchased_on.isoformat(), status=r.status,
            amount=float(r.amount),
        )
        for r in rows
    ]  # fmt: skip


@router.get("/receipts/{receipt_id}", response=ReceiptOut)
def receipt_detail(request, receipt_id: int):
    return _out(_get(request, receipt_id))


@router.put("/receipts/{receipt_id}", response=ReceiptOut)
def update_receipt(request, receipt_id: int, data: ReceiptPatch):
    r = _draft(request, receipt_id)
    sent = data.model_fields_set
    if "store_id" in sent:
        store = Store.objects.filter(id=data.store_id).first() if data.store_id else None
        if data.store_id and store is None:
            raise HttpError(404, "Store not found.")
        r.store = store
    if data.purchased_on:
        r.purchased_on = data.purchased_on
    r.save()
    return _out(r)


@router.delete("/receipts/{receipt_id}", response={204: None})
def discard_receipt(request, receipt_id: int):
    _draft(request, receipt_id).delete()
    return Status(204, None)


# ───────── Revue des lignes ─────────
def _get_line(r: m.Receipt, line_id: int) -> m.ReceiptLine:
    line = r.lines.select_related("product", "list_item__product").filter(id=line_id).first()
    if line is None:
        raise HttpError(404, "Line not found.")
    return line


@router.post("/receipts/{receipt_id}/lines", response={201: LineOut})
def add_line(request, receipt_id: int, data: LineIn):
    r = _draft(request, receipt_id)
    line = m.ReceiptLine(
        receipt=r, label=data.label.strip(), quantity=Decimal(str(data.quantity)), price=Decimal(str(round(data.price, 2)))
    )
    used = set(r.lines.exclude(list_item=None).values_list("list_item_id", flat=True))
    candidates = _unused_items(r, used)
    items = {i.id: i for i in r.list.items.select_related("product")} if r.list_id else {}
    pairs = pair_lines([line.label], candidates, LIST_THRESHOLD, fits=lambda label, cid: size_fits(label, items[cid].product))
    item = items[pairs[0]] if pairs else None
    _attach(r.household, line, item)
    line.save()
    return Status(201, _line_out(line))


@router.put("/receipts/{receipt_id}/lines/{line_id}", response=LineOut)
def update_line(request, receipt_id: int, line_id: int, data: LinePatch):
    r = _draft(request, receipt_id)
    line = _get_line(r, line_id)
    sent = data.model_fields_set
    if data.label is not None:
        line.label = data.label.strip()
    if data.quantity is not None:
        line.quantity = Decimal(str(round(data.quantity, 3)))
    if data.price is not None:
        line.price = Decimal(str(round(data.price, 2)))
    if "list_item_id" in sent:
        item = None
        if data.list_item_id is not None:
            item = ListItem.objects.select_related("product").filter(id=data.list_item_id, list_id=r.list_id).first()
            if item is None:
                raise HttpError(422, "This item isn't on the list of this receipt.")
            r.lines.filter(list_item=item).exclude(id=line.id).update(list_item=None)
        line.decision = m.Decision.PENDING
        _attach(r.household, line, item)
    if "product_id" in sent:
        product = Product.objects.filter(id=data.product_id).first() if data.product_id else None
        if data.product_id and product is None:
            raise HttpError(404, "Product not found.")
        line.product = product
        line.decision = m.Decision.ACCEPTED if product else m.Decision.PENDING
    if data.decision is not None:
        line.decision = data.decision
    line.save()
    return _line_out(_get_line(r, line.id))


@router.delete("/receipts/{receipt_id}/lines/{line_id}", response={204: None})
def delete_line(request, receipt_id: int, line_id: int):
    r = _draft(request, receipt_id)
    _get_line(r, line_id).delete()
    return Status(204, None)


def _record_price(line: m.ReceiptLine, r: m.Receipt, user) -> None:
    unit = (line.price / line.quantity).quantize(Decimal("0.01"))
    existing = PriceReading.objects.filter(
        product=line.product, store=r.store, observed_on=r.purchased_on, source=PriceSource.RECEIPT
    ).first()
    if existing:
        existing.price = unit
        existing.save()
    else:
        PriceReading.objects.create(
            product=line.product, store=r.store, price=unit, observed_on=r.purchased_on, source=PriceSource.RECEIPT, created_by=user
        )


@router.post("/receipts/{receipt_id}/confirm", response=ConfirmOut)
@transaction.atomic
def confirm_receipt(request, receipt_id: int):
    """Valide le ticket : ce qui est accepté rejoint la liste cochée ou le stock ; une ligne sans réponse devient secondaire."""
    r = _draft(request, receipt_id)
    added = prices = secondary = 0
    lines = _lines(r)
    for line in lines:
        if line.decision != m.Decision.ACCEPTED:
            line.decision = m.Decision.SECONDARY
            line.save(update_fields=["decision"])
            secondary += 1
            continue
        if line.list_item_id:
            item = line.list_item
            item.checked = True
            if line.product_id and not item.product_id:  # l'aliment sans marque devient le produit acheté
                item.product, item.label = line.product, line.product.name
            if item.product_id:
                item.quantity = line.quantity  # le ticket fait foi sur ce qui a été acheté
            item.save()
        elif line.product_id:
            add_to_stock(household=r.household, product=line.product, quantity=line.quantity, user=request.user, reason=Reason.RECEIPT)
            added += 1
        if line.product_id:
            m.ReceiptAlias.objects.update_or_create(
                household=r.household, text=normalize(line.label)[:200], defaults={"product": line.product}
            )
            if r.store_id and line.price > 0:
                _record_price(line, r, request.user)
                prices += 1
    moved = move_checked_to_stock(r.list, request.user)[0] if r.list_id else 0
    r.amount = sum((x.price for x in lines), Decimal("0"))
    r.status = m.Status.CONFIRMED
    r.confirmed_at = timezone.now()
    r.save()
    return ConfirmOut(moved=moved, added=added, prices=prices, secondary=secondary)


# ───────── Dépenses ─────────
def _by_category(lines: list[m.ReceiptLine]) -> list[CategoryTotal]:
    """Les rayons servent de catégories : celui du produit dans le magasin du ticket, sinon dans un autre magasin."""
    from apps.stores.models import ProductAisle

    product_ids = {x.product_id for x in lines if x.product_id}
    here: dict[tuple[int, int], str] = {}
    anywhere: dict[int, str] = {}
    for link in ProductAisle.objects.select_related("aisle").filter(product_id__in=product_ids):
        here[(link.product_id, link.store_id)] = link.aisle.name
        anywhere.setdefault(link.product_id, link.aisle.name)
    totals: dict[str | None, Decimal] = {}
    for x in lines:
        name = (here.get((x.product_id, x.receipt.store_id)) or anywhere.get(x.product_id)) if x.product_id else None
        totals[name] = totals.get(name, Decimal(0)) + x.price
    rows = sorted(totals.items(), key=lambda kv: (kv[0] is None, -kv[1]))
    return [CategoryTotal(name=k, total=float(v)) for k, v in rows]


def _savings(household, lines: list[m.ReceiptLine]) -> tuple[Decimal, int]:
    """Pour chaque produit acheté : écart avec la moyenne des derniers prix relevés dans vos autres magasins (avant l'achat)."""
    from apps.stores.api import household_store_ids

    mine = household_store_ids(household)
    saved, compared = Decimal(0), 0
    for x in lines:
        r = x.receipt
        if not (x.product_id and r.store_id and x.price > 0 and x.quantity > 0):
            continue
        latest: dict[int, Decimal] = {}
        readings = PriceReading.objects.filter(product_id=x.product_id, store_id__in=mine - {r.store_id}, observed_on__lte=r.purchased_on)
        for reading in readings.order_by("observed_on", "id"):
            latest[reading.store_id] = reading.price
        if not latest:
            continue
        compared += 1
        elsewhere = sum(latest.values()) / len(latest)
        saved += max(Decimal(0), elsewhere - x.price / x.quantity) * x.quantity
    return saved.quantize(Decimal("0.01")), compared

def _shift(month: date, delta: int) -> date:
    index = month.year * 12 + month.month - 1 + delta
    return date(index // 12, index % 12 + 1, 1)


@router.get("/spending", response=SpendingOut)
def spending(request, params: Query[SpendingQuery]):
    today = date.today()
    month = date(int(params.month[:4]), int(params.month[5:]), 1) if params.month else today.replace(day=1)
    confirmed = m.Receipt.objects.filter(household=request.household, status=m.Status.CONFIRMED)
    first = _shift(month, -5)
    rows = confirmed.filter(purchased_on__gte=first, purchased_on__lt=_shift(month, 1))
    by_month = {x["m"].strftime("%Y-%m"): x["t"] for x in rows.annotate(m=TruncMonth("purchased_on")).values("m").annotate(t=Sum("amount"))}
    key = month.strftime("%Y-%m")
    current = confirmed.filter(purchased_on__gte=month, purchased_on__lt=_shift(month, 1))
    stores = current.values("store_id", "store__name").annotate(t=Sum("amount")).order_by("-t")
    secondary = m.ReceiptLine.objects.filter(receipt__in=current, decision=m.Decision.SECONDARY).aggregate(t=Sum("price"))["t"]
    lines = list(m.ReceiptLine.objects.select_related("receipt").filter(receipt__in=current))
    saved, compared = _savings(request.household, lines)
    household = request.household
    previous = _shift(month, -1)
    return SpendingOut(
        month=key, total=float(by_month.get(key, 0)), previous_total=float(by_month.get(previous.strftime("%Y-%m"), 0)),
        secondary_total=float(secondary or 0),
        budget=float(household.monthly_budget) if household and household.monthly_budget is not None else None,
        months=[MonthTotal(month=k, total=float(by_month.get(k, 0))) for k in (_shift(month, i - 5).strftime("%Y-%m") for i in range(6))],
        by_store=[StoreTotal(store_id=s["store_id"], name=s["store__name"], total=float(s["t"])) for s in stores],
        by_category=_by_category(lines), savings=float(saved), savings_lines=compared,
    )  # fmt: skip


@router.put("/spending/budget", response=BudgetOut)
def set_budget(request, data: BudgetIn):
    household = request.household
    household.monthly_budget = Decimal(str(round(data.amount, 2))) if data.amount is not None else None
    household.save()
    return BudgetOut(amount=float(household.monthly_budget) if household.monthly_budget is not None else None)
