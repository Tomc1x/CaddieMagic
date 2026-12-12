from decimal import Decimal

from django.db import transaction
from ninja import Field, Router, Schema, Status
from ninja.errors import HttpError

from apps.catalog import openprices
from apps.catalog.models import Product
from apps.foods import services as foods
from apps.stores.api import household_stores
from apps.stores.geo import distance_km
from apps.stores.models import ProductAisle, Store

from . import needs, totals
from .models import ListItem, ShoppingList

router = Router(tags=["shopping"])


# ───────── Schémas ─────────
class ListIn(Schema):
    name: str = Field(max_length=120)
    store_id: int | None = None
    archived: bool = False


class ListOut(Schema):
    id: int
    name: str
    store_id: int | None
    archived: bool
    item_count: int = 0
    checked_count: int = 0
    updated_at: str


class ItemIn(Schema):
    product_id: int | None = None
    label: str = Field("", max_length=200)
    quantity: float = Field(1, gt=0, lt=1000)


class ItemPatch(Schema):
    quantity: float | None = Field(None, gt=0, lt=1000)
    checked: bool | None = None


class ItemOut(Schema):
    id: int
    product_id: int | None
    name: str
    brand: str = ""
    quantity: float
    unit: str | None = None  # unité du conditionnement du produit (kg, L…)
    pack_quantity: float | None = None
    image_url: str = ""
    food_id: int | None = None
    needed_amount: float | None = None
    needed_unit: str | None = None
    needed_note: str = ""
    leftover_amount: float | None = None
    leftover_unit: str | None = None
    uncertain: bool = False
    checked: bool
    aisle: str | None = None
    aisle_position: int | None = None
    unit_price_here: float | None = None  # prix relevé du conditionnement dans le magasin de la liste
    line_total: float | None = None


class Estimate(Schema):
    total: float
    priced: int
    estimated: int
    external: int = 0  # lignes chiffrées d'après Open Prices (données de la communauté)
    unknown: int
    count: int


class ListDetail(ListOut):
    items: list[ItemOut]
    estimate: Estimate | None = None


class StoreRank(Estimate):
    store_id: int
    store_name: str
    distance_km: float | None = None
    savings_vs_most_expensive: float = 0


# ───────── Aides ─────────
def _get(request, list_id: int) -> ShoppingList:
    lst = ShoppingList.objects.filter(id=list_id, household=request.household).first()
    if lst is None:
        raise HttpError(404, "List not found.")
    return lst


def _store(store_id: int | None) -> Store | None:
    if store_id is None:
        return None
    store = Store.objects.filter(id=store_id).first()
    if store is None:
        raise HttpError(404, "Store not found.")
    return store


def _name(name: str) -> str:
    name = name.strip()
    if not name:
        raise HttpError(422, "A name is required.")
    return name


def _list_out(lst: ShoppingList) -> ListOut:
    items = list(lst.items.all())
    return ListOut(
        id=lst.id, name=lst.name, store_id=lst.store_id, archived=lst.archived, item_count=len(items),
        checked_count=sum(1 for i in items if i.checked), updated_at=lst.updated_at.isoformat(),
    )  # fmt: skip


def _item_out(
    it: ListItem, aisles: dict[int, tuple[str, int]] | None = None, here: dict[int, Decimal] | None = None, inherited: dict | None = None
) -> ItemOut:
    p = it.product
    aisle = (aisles or {}).get(it.product_id) if it.product_id else None
    aisle = aisle or (inherited or {}).get(it.food_id or (p.food_id if p else None))
    unit_price = (here or {}).get(it.product_id) if it.product_id else None
    return ItemOut(
        **_need_fields(it), id=it.id, product_id=it.product_id, name=it.name, brand=p.brand if p else "", quantity=float(it.quantity),
        unit=p.unit if p else None, pack_quantity=float(p.quantity) if p else None, image_url=p.image_url if p else "",
        checked=it.checked,
        aisle=aisle[0] if aisle else None, aisle_position=aisle[1] if aisle else None,
        unit_price_here=float(unit_price) if unit_price is not None else None,
        line_total=float(unit_price * it.quantity) if unit_price is not None else None,
    )  # fmt: skip


def _need_fields(it: ListItem) -> dict:
    needed = needs.needed_of(it)
    packs = needs.packs_of(it) if it.product_id else None
    leftover = packs.leftover if packs else None
    return {
        "food_id": it.food_id,
        "needed_amount": float(needed.value) if needed else None,
        "needed_unit": needed.unit if needed else None,
        "needed_note": it.needed_note,
        "leftover_amount": float(leftover.value) if leftover else None,
        "leftover_unit": leftover.unit if leftover else None,
        "uncertain": bool(packs and packs.uncertain),
    }


def _external(items, prices) -> dict[int, Decimal]:
    """Open Prices pour les produits sans aucun prix dans le foyer (au plus quelques appels réseau par requête)."""
    priced = {pid for pid, _ in prices}
    missing = [i.product for i in items if i.product_id and i.product_id not in priced]
    return openprices.external_medians(missing)


def _detail(lst: ShoppingList) -> ListDetail:
    items = list(lst.items.select_related("product"))
    aisles: dict[int, tuple[str, int]] = {}
    inherited: dict[int, tuple[str, int]] = {}
    here: dict[int, Decimal] = {}
    estimate = None
    if lst.store_id:
        links = ProductAisle.objects.filter(
            store_id=lst.store_id, product_id__in=[i.product_id for i in items if i.product_id]
        ).select_related("aisle")
        aisles = {link.product_id: (link.aisle.name, link.aisle.position) for link in links}
        foods = {i.food_id or (i.product.food_id if i.product_id else None) for i in items} - {None}
        by_food = ProductAisle.objects.filter(store_id=lst.store_id, product__food_id__in=foods).select_related("aisle", "product")
        inherited = {link.product.food_id: (link.aisle.name, link.aisle.position) for link in by_food}
        prices = totals.latest_prices({i.product_id for i in items if i.product_id})
        offers = totals.food_offers({i.food_id for i in items if i.food_id and not i.product_id})
        estimate = totals.estimate(items, lst.store_id, prices, _external(items, prices), offers)
        here = {pid: p for (pid, sid), p in prices.items() if sid == lst.store_id}
    rows = (_item_out(i, aisles, here, inherited) for i in items)
    out = sorted(rows, key=lambda i: (i.aisle_position is None, i.aisle_position or 0, i.id))
    base = _list_out(lst)
    return ListDetail(**base.dict(), items=out, estimate=estimate)


# ───────── Listes ─────────
@router.get("/lists", response=list[ListOut])
def list_lists(request, archived: bool = False):
    rows = ShoppingList.objects.filter(household=request.household, archived=archived).prefetch_related("items")
    return [_list_out(lst) for lst in rows]


@router.post("/lists", response={201: ListOut})
def create_list(request, data: ListIn):
    store = _store(data.store_id)
    lst = ShoppingList.objects.create(household=request.household, name=_name(data.name), store=store, created_by=request.user)
    return Status(201, _list_out(lst))


@router.get("/lists/{list_id}", response=ListDetail)
def list_detail(request, list_id: int):
    return _detail(_get(request, list_id))


@router.put("/lists/{list_id}", response=ListOut)
def update_list(request, list_id: int, data: ListIn):
    lst = _get(request, list_id)
    store = _store(data.store_id)
    lst.name, lst.store, lst.archived = _name(data.name), store, data.archived
    lst.save()
    return _list_out(lst)


@router.delete("/lists/{list_id}", response={204: None})
def delete_list(request, list_id: int):
    _get(request, list_id).delete()
    return Status(204, None)


@router.post("/lists/{list_id}/duplicate", response={201: ListOut})
@transaction.atomic
def duplicate_list(request, list_id: int):
    src = _get(request, list_id)
    copy = ShoppingList.objects.create(
        household=request.household, name=f"{src.name} (copy)"[:120], store=src.store, created_by=request.user
    )
    ListItem.objects.bulk_create(
        [ListItem(list=copy, product_id=i.product_id, label=i.label, quantity=i.quantity, added_by=request.user) for i in src.items.all()]
    )
    return Status(201, _list_out(copy))


# ───────── Articles ─────────
@router.post("/lists/{list_id}/items", response={201: ItemOut})
@transaction.atomic
def add_item(request, list_id: int, data: ItemIn):
    lst = _get(request, list_id)
    label = data.label.strip()
    if (data.product_id is None) == (not label):
        raise HttpError(422, "Provide either a product or a label.")
    qty = Decimal(str(round(data.quantity, 3)))
    if data.product_id is not None:
        product = Product.objects.filter(id=data.product_id).first()
        if product is None:
            raise HttpError(404, "Product not found.")
        item = lst.items.filter(product=product).first()
        if item:  # déjà dans la liste : on augmente la quantité
            item.quantity += qty
            item.save(update_fields=["quantity"])
        else:
            item = ListItem.objects.create(list=lst, product=product, label=product.name, quantity=qty, added_by=request.user)
    else:
        item = ListItem.objects.create(list=lst, label=label, food=foods.guess(label)[0], quantity=qty, added_by=request.user)
    lst.save(update_fields=["updated_at"])
    return Status(201, _item_out(item))


def _item(request, list_id: int, item_id: int) -> ListItem:
    it = (
        ListItem.objects.filter(id=item_id, list_id=list_id, list__household=request.household)
        .select_related("product", "list")
        .first()
    )
    if it is None:
        raise HttpError(404, "Item not found.")
    return it


@router.put("/lists/{list_id}/items/{item_id}", response=ItemOut)
def update_item(request, list_id: int, item_id: int, data: ItemPatch):
    it = _item(request, list_id, item_id)
    if data.quantity is not None:
        it.quantity = Decimal(str(round(data.quantity, 3)))
    if data.checked is not None:
        it.checked = data.checked
    it.save()
    it.list.save(update_fields=["updated_at"])
    return _item_out(it)


class ReplaceIn(Schema):
    product_id: int
    quantity: float = Field(gt=0, lt=1000)


@router.post("/lists/{list_id}/items/{item_id}/replace", response=ItemOut)
@transaction.atomic
def replace_item(request, list_id: int, item_id: int, data: ReplaceIn):
    """Le scan remplace l'aliment sans marque par le produit pris en rayon."""
    it = _item(request, list_id, item_id)
    product = Product.objects.filter(id=data.product_id).first()
    if product is None:
        raise HttpError(404, "Product not found.")
    qty = Decimal(str(round(data.quantity, 3)))
    same = it.list.items.filter(product=product).exclude(id=it.id).first()
    if same:
        same.quantity += qty
        same.save(update_fields=["quantity"])
        it.delete()
        it = same
    else:
        it.product, it.label, it.quantity = product, product.name, qty
        it.save()
    it.list.save(update_fields=["updated_at"])
    return _item_out(it)


class ListNeed(Schema):
    list_id: int
    list_name: str
    item_id: int
    item_name: str
    needed_amount: float | None
    needed_unit: str | None
    packs: int
    leftover_amount: float | None
    leftover_unit: str | None
    uncertain: bool


@router.get("/products/{product_id}/list-needs", response=list[ListNeed])
def list_needs(request, product_id: int):
    """Les lignes sans marque que ce produit peut remplacer, et combien en prendre."""
    product = Product.objects.select_related("food").filter(id=product_id).first()
    if product is None:
        raise HttpError(404, "Product not found.")
    if not product.food_id:
        return []
    foods_ids = [product.food_id, *([product.food.parent_id] if product.food.parent_id else [])]
    rows = ListItem.objects.select_related("list").filter(
        list__household=request.household, food_id__in=foods_ids, product__isnull=True, checked=False, list__archived=False
    )
    out = []
    for it in rows.order_by("-list__updated_at", "id"):
        needed = needs.needed_of(it)
        packs = needs.packs_of(it, product)
        out.append(
            ListNeed(
                list_id=it.list_id, list_name=it.list.name, item_id=it.id, item_name=it.name,
                needed_amount=float(needed.value) if needed else None, needed_unit=needed.unit if needed else None, packs=packs.count,
                leftover_amount=float(packs.leftover.value) if packs.leftover else None,
                leftover_unit=packs.leftover.unit if packs.leftover else None,
                uncertain=packs.uncertain,
            )
        )  # fmt: skip
    return out


@router.delete("/lists/{list_id}/items/{item_id}", response={204: None})
def delete_item(request, list_id: int, item_id: int):
    it = _item(request, list_id, item_id)
    lst = it.list
    it.delete()
    lst.save(update_fields=["updated_at"])
    return Status(204, None)


# ───────── Comparatif des magasins ─────────
@router.get("/lists/{list_id}/stores", response=list[StoreRank])
def compare_stores(request, list_id: int, lat: float | None = None, lng: float | None = None):
    """Classe les magasins par coût total de la liste (prix manquants estimés, voir totals.py)."""
    lst = _get(request, list_id)
    if (lat is None) != (lng is None):
        raise HttpError(422, "Latitude and longitude go together.")
    items = list(lst.items.all())
    stores = list(household_stores(request.household))
    if not items or not stores:
        return []
    prices = totals.latest_prices({i.product_id for i in items if i.product_id})
    external = _external(items, prices)
    offers = totals.food_offers({i.food_id for i in items if i.food_id and not i.product_id})
    rows = []
    for s in stores:
        dist = None
        if lat is not None and s.latitude is not None:
            dist = round(distance_km(lat, lng, float(s.latitude), float(s.longitude)), 2)
        rows.append({**totals.estimate(items, s.id, prices, external, offers), "store_id": s.id, "store_name": s.name, "distance_km": dist})
    rows.sort(key=lambda r: (r["total"], r["store_name"]))
    top = max(r["total"] for r in rows)
    return [StoreRank(**r, savings_vs_most_expensive=round(top - r["total"], 2)) for r in rows]
