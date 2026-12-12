"""Suggestion des prochaines courses et alertes : uniquement des règles sur les données du foyer, aucun LLM requis."""

import math
from dataclasses import dataclass, field
from datetime import date, timedelta
from decimal import Decimal
from types import SimpleNamespace

from django.db.models import Min, Sum
from django.utils import timezone

from apps.catalog.models import PriceReading
from apps.foods import services as foods
from apps.inventory.models import Reason, StockItem, StockMovement
from apps.receipts.models import Receipt, Status
from apps.recipes.services import week_needs
from apps.shopping import totals
from apps.shopping.models import ListItem
from apps.stores.api import household_stores
from apps.stores.models import Store

from .models import PlannedTrip

WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
HORIZON_DAYS = 7
HISTORY_DAYS = 30
MIN_HISTORY_DAYS = 7
PRICE_WINDOW_DAYS = 30
PRICE_CHANGE_PCT = 10
TRIP_NOTICE_DAYS = 2
SOON_DAYS = 3


@dataclass
class Item:
    name: str
    product_id: int | None
    quantity: Decimal
    reason: str  # low · runout · planner
    food: object = None
    amount: object = None
    note: str = ""


@dataclass
class Suggestion:
    day: date | None = None
    items: list[Item] = field(default_factory=list)
    reasons: list[dict] = field(default_factory=list)
    store: Store | None = None
    total: float | None = None
    saving: float | None = None


def _next_day(start: date, days: list[str]) -> date | None:
    wanted = {WEEKDAYS.index(d) for d in days if d in WEEKDAYS}
    return next((start + timedelta(days=i) for i in range(7) if (start + timedelta(days=i)).weekday() in wanted), None)


def _days_left(item: StockItem, used: Decimal, first_use, now) -> int:
    """Jours avant rupture, au rythme réel depuis le premier usage du mois (une semaine au minimum, pour lisser un pic)."""
    period = max(MIN_HISTORY_DAYS, (now - first_use).days)
    return int(item.quantity / (-used / period))


def _candidates(household, start: date) -> tuple[dict[str, Item], list[tuple[str, int]]]:
    now = timezone.now()
    used = StockMovement.objects.filter(
        item__household=household, reason=Reason.USED, created_at__gte=now - timedelta(days=HISTORY_DAYS)
    )
    consumption = {row["item_id"]: row for row in used.values("item_id").annotate(total=Sum("delta"), first=Min("created_at"))}
    items: dict[str, Item] = {}
    soonest: list[tuple[str, int]] = []
    for s in StockItem.objects.filter(household=household).select_related("product"):
        key = f"p{s.product_id}"
        if s.min_quantity > 0 and s.quantity <= s.min_quantity:
            items[key] = Item(s.product.name, s.product_id, Decimal(max(1, math.ceil(s.min_quantity - s.quantity))), "low")
            continue
        use = consumption.get(s.id)
        left = _days_left(s, use["total"], use["first"], now) if use else None
        if left is not None and left <= HORIZON_DAYS:
            items[key] = Item(s.product.name, s.product_id, Decimal(1), "runout")
            soonest.append((s.product.name, left))
    for need in week_needs(household, start):
        key = f"p{need.product_id}" if need.product_id else need.name.lower()
        items.setdefault(key, Item(need.name, need.product_id, need.quantity, "planner", need.food, need.missing or need.amount, need.note))
    for level in foods.levels(household):
        if level.low:
            items.setdefault(f"f{level.food.id}", Item(level.food.label, None, Decimal(1), "low", level.food, level.to_buy))
    return items, soonest


def _not_listed(household, items: dict[str, Item]) -> list[Item]:
    open_items = ListItem.objects.filter(list__household=household, list__archived=False, checked=False)
    products = set(open_items.exclude(product=None).values_list("product_id", flat=True))
    labels = {x.lower() for x in open_items.filter(product=None).values_list("label", flat=True)}
    listed_foods = set(open_items.exclude(food=None).values_list("food_id", flat=True))
    return [
        i
        for i in items.values()
        if i.product_id not in products and i.name.lower() not in labels and not (i.food and i.food.id in listed_foods)
    ]


def _pick_store(household, s: Suggestion) -> None:
    stores = list(household_stores(household))
    known = [SimpleNamespace(product_id=i.product_id, quantity=i.quantity) for i in s.items if i.product_id]
    if not stores or not known:
        return
    prices = totals.latest_prices({i.product_id for i in known})
    if not prices:
        return
    ranked = sorted(((totals.estimate(known, st.id, prices)["total"], st) for st in stores), key=lambda x: x[0])
    s.total, s.store = ranked[0]
    if len(ranked) > 1:
        s.saving = round(ranked[1][0] - ranked[0][0], 2)
    s.reasons.append({"code": "cheapest", "store": s.store.name, "amount": s.saving or 0})


def suggest(household, after: date | None = None) -> Suggestion:
    today = date.today()
    start = max(today, after + timedelta(days=1)) if after else today
    candidates, soonest = _candidates(household, start)
    s = Suggestion(items=_not_listed(household, candidates))
    if not s.items:
        return s
    usual = (household.habits if household else {}).get("shopping_days", [])
    day = _next_day(start, usual)
    if day:
        s.reasons.append({"code": "habit", "day": WEEKDAYS[day.weekday()]})
    else:
        day = start + timedelta(days=min((left for _, left in soonest), default=1))
    s.day = day
    for code in ("low", "planner"):
        n = sum(1 for i in s.items if i.reason == code)
        if n:
            s.reasons.append({"code": code, "n": n})
    if soonest:
        name, left = min(soonest, key=lambda x: x[1])
        s.reasons.append({"code": "runout", "name": name, "days": left})
    _pick_store(household, s)
    return s


def alerts(household, prefs: dict[str, bool]) -> list[dict]:
    today = date.today()
    out: list[dict] = []
    stock = list(StockItem.objects.filter(household=household).select_related("product"))
    if prefs["expiry"]:
        for s in stock:
            if s.expires_on and s.expires_on <= today + timedelta(days=SOON_DAYS):
                kind = "expired" if s.expires_on < today else "expiring"
                out.append({"kind": kind, "name": s.product.name, "date": s.expires_on.isoformat(), "link": f"/stock/{s.id}"})
    if prefs["low"]:
        out += [
            {"kind": "low", "name": s.product.name, "link": f"/stock/{s.id}"}
            for s in stock
            if s.min_quantity > 0 and s.quantity <= s.min_quantity
        ]
        out += [{"kind": "low", "name": x.food.label, "link": f"/foods/{x.food.id}"} for x in foods.levels(household) if x.low]
    if prefs["price"]:
        out += _price_alerts(household, today)
    if prefs["trip"]:
        soon = today + timedelta(days=TRIP_NOTICE_DAYS)
        for t in PlannedTrip.objects.select_related("store").filter(household=household, day__gte=today, day__lte=soon):
            out.append(
                {
                    "kind": "trip",
                    "name": t.store.name if t.store_id else "",
                    "date": t.day.isoformat(),
                    "link": f"/lists/{t.list_id}" if t.list_id else "/next-trip",
                }
            )
    out += [
        {"kind": "receipt", "name": "", "date": r.purchased_on.isoformat(), "link": f"/receipts/{r.id}"}
        for r in Receipt.objects.filter(household=household, status=Status.DRAFT)
    ]
    return out


def _followed_products(household) -> set[int]:
    """Les produits qui concernent le foyer : en stock, sur ses listes, ou déjà achetés."""
    stock = StockItem.objects.filter(household=household).values_list("product_id", flat=True)
    listed = ListItem.objects.filter(list__household=household, product__isnull=False).values_list("product_id", flat=True)
    return set(stock) | set(listed) | set(foods.purchases(household))


def _price_alerts(household, today: date) -> list[dict]:
    """Variation notable entre les deux derniers relevés d'un produit suivi par le foyer, dans l'un de ses magasins.

    Les prix sont communs à tous les foyers : on ne signale que ce qui concerne celui-ci.
    """
    recent = PriceReading.objects.select_related("product", "store").filter(
        observed_on__gte=today - timedelta(days=PRICE_WINDOW_DAYS),
        store__household_links__household=household,
        product_id__in=_followed_products(household),
    )
    by_pair: dict[tuple[int, int], list[PriceReading]] = {}
    for r in recent.order_by("observed_on", "id"):
        by_pair.setdefault((r.product_id, r.store_id), []).append(r)
    out = []
    for readings in by_pair.values():
        if len(readings) < 2:
            continue
        old, new = readings[-2].price, readings[-1].price
        pct = round((new - old) / old * 100)
        if abs(pct) >= PRICE_CHANGE_PCT:
            r = readings[-1]
            out.append(
                {
                    "kind": "price",
                    "name": r.product.name,
                    "store": r.store.name,
                    "pct": pct,
                    "date": r.observed_on.isoformat(),
                    "link": f"/products/{r.product_id}",
                }
            )
    return out
