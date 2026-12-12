import hashlib
import hmac
import json
import secrets
from datetime import date, timedelta

from django.conf import settings
from django.db import transaction
from django.http import HttpResponse, JsonResponse
from ninja import Field, Query, Router, Schema, Status
from ninja.errors import HttpError
from ninja.security import HttpBearer
from pydantic import ConfigDict

from apps.catalog.models import Product
from apps.core.auth import require_admin
from apps.recipes.models import MealSlot
from apps.shopping.models import ListItem, ShoppingList
from apps.shopping.needs import add_need

from . import llm, mcp, push, services, webhooks
from .models import Integration, PlannedTrip, PushSubscription

router = Router(tags=["assistant"])
MEAL_HOURS = {"morning": 8, "noon": 12, "evening": 19}
CALENDAR_DAYS = 60


# ───────── Schémas ─────────
class AlertOut(Schema):
    kind: str
    name: str
    link: str
    date: str | None = None
    store: str | None = None
    pct: int | None = None


class AlertPrefs(Schema):
    expiry: bool
    low: bool
    price: bool
    trip: bool


class TripItem(Schema):
    name: str
    product_id: int | None
    quantity: float
    reason: str


class TripOut(Schema):
    model_config = ConfigDict(extra="allow")

    date: str | None
    items: list[TripItem]
    reasons: list[dict]
    store_id: int | None
    store_name: str | None
    total: float | None
    saving: float | None
    advice_available: bool


class TripQuery(Schema):
    after: date | None = None


class AcceptIn(Schema):
    name: str = Field(min_length=1, max_length=120)
    after: date | None = None


class AcceptOut(Schema):
    list_id: int


class AdviceOut(Schema):
    text: str


class IntegrationOut(Schema):
    n8n_enabled: bool
    n8n_url: str
    mcp_enabled: bool
    ics_enabled: bool
    ics_url: str
    has_token: bool
    product_sources: list[str]
    recipe_sources: list[str]
    llm: str


class IntegrationIn(Schema):
    n8n_enabled: bool
    n8n_url: str = Field("", max_length=500)
    mcp_enabled: bool
    ics_enabled: bool


class TokenOut(Schema):
    token: str


class IncomingItem(Schema):
    label: str = Field(min_length=1, max_length=200)
    list_id: int | None = None


class IncomingOut(Schema):
    list_id: int


# ───────── Alertes ─────────
@router.get("/alerts", response=list[AlertOut])
def alerts(request):
    return services.alerts(request.household, Integration.of(request.household).alerts)


@router.get("/alerts/settings", response=AlertPrefs)
def alert_settings(request):
    return Integration.of(request.household).alerts


@router.put("/alerts/settings", response=AlertPrefs)
def update_alert_settings(request, data: AlertPrefs):
    i = Integration.of(request.household)
    i.alert_prefs = data.model_dump()
    i.save()
    return i.alerts


# ───────── Notifications sur cet appareil (Web Push) ─────────
class PushKeys(Schema):
    p256dh: str = Field(max_length=200)
    auth: str = Field(max_length=100)


class PushIn(Schema):
    endpoint: str = Field(max_length=1000, pattern=r"^https://")
    keys: PushKeys


class PushKeyOut(Schema):
    public_key: str | None


@router.get("/push/key", response=PushKeyOut)
def push_key(request):
    """Clé publique pour s'abonner ; vide si l'instance n'envoie pas de notifications."""
    return PushKeyOut(public_key=settings.VAPID_PUBLIC_KEY if push.enabled() else None)


@router.post("/push/subscriptions", response={201: None})
def subscribe(request, data: PushIn):
    if not push.enabled():
        raise HttpError(404, "Notifications are not available on this server.")
    PushSubscription.objects.update_or_create(
        endpoint=data.endpoint, defaults={"user": request.user, "p256dh": data.keys.p256dh, "auth": data.keys.auth}
    )
    return Status(201, None)


@router.delete("/push/subscriptions", response={204: None})
def unsubscribe(request, endpoint: str):
    PushSubscription.objects.filter(user=request.user, endpoint=endpoint).delete()
    return Status(204, None)


# ───────── Prochaines courses ─────────
def _trip_out(s: services.Suggestion) -> TripOut:
    return TripOut(
        date=s.day.isoformat() if s.day else None,
        items=[TripItem(name=i.name, product_id=i.product_id, quantity=float(i.quantity), reason=i.reason) for i in s.items],
        reasons=s.reasons,
        store_id=s.store.id if s.store else None,
        store_name=s.store.name if s.store else None,
        total=s.total,
        saving=s.saving,
        advice_available=llm.provider() is not None,
    )


@router.get("/next-trip", response=TripOut)
def next_trip(request, params: Query[TripQuery]):
    return _trip_out(services.suggest(request.household, params.after))


@router.post("/next-trip/accept", response={201: AcceptOut})
@transaction.atomic
def accept_trip(request, data: AcceptIn):
    s = services.suggest(request.household, data.after)
    if not s.items:
        raise HttpError(409, "There is nothing to buy for now.")
    lst = ShoppingList.objects.create(household=request.household, name=data.name.strip(), store=s.store, created_by=request.user)
    for i in s.items:
        product = Product.objects.filter(id=i.product_id).first() if i.product_id else None
        add_need(lst, name=i.name, food=i.food, product=product, amount=i.amount, note=i.note, fallback=i.quantity, user=request.user)
    PlannedTrip.objects.create(household=request.household, day=s.day, list=lst, store=s.store)
    push.notify_household(
        request.household,
        push.text("trip_planned", name=request.user.name or request.user.email, date=s.day.isoformat()),
        url=f"/lists/{lst.id}", exclude=request.user,
    )  # fmt: skip
    webhooks.emit(request.household, "trip_planned", {"date": s.day.isoformat(), "list": lst.name, "items": len(s.items)})
    return Status(201, AcceptOut(list_id=lst.id))


@router.post("/next-trip/advice", response=AdviceOut)
def advice(request):
    model = llm.provider()
    if model is None:
        raise HttpError(404, "No language model is configured.")
    s = services.suggest(request.household)
    items = ", ".join(f"{i.name} ({i.reason})" for i in s.items) or "nothing"
    prompt = (
        "You help a household plan grocery shopping. In two short sentences, explain when to shop and why. "
        f"Suggested date: {s.day}. Store: {s.store.name if s.store else 'unknown'}. Items: {items}."
    )
    try:
        return AdviceOut(text=model.complete(prompt))
    except llm.LlmError as e:
        raise HttpError(503, "The language model is unreachable.") from e


# ───────── Réglages des intégrations ─────────
def _integration_out(i: Integration) -> IntegrationOut:
    return IntegrationOut(
        n8n_enabled=i.n8n_enabled,
        n8n_url=i.n8n_url,
        mcp_enabled=i.mcp_enabled,
        ics_enabled=i.ics_enabled,
        ics_url=f"/api/calendar.ics?token={i.ics_token}" if i.ics_enabled else "",
        has_token=bool(i.api_token_hash),
        product_sources=list(settings.PRODUCT_PROVIDERS),
        recipe_sources=list(settings.RECIPE_PROVIDERS),
        llm=settings.LLM_PROVIDER,
    )


@router.get("/integrations", response=IntegrationOut)
def integrations(request):
    require_admin(request)
    return _integration_out(Integration.of(request.household))


@router.put("/integrations", response=IntegrationOut)
def update_integrations(request, data: IntegrationIn):
    require_admin(request)
    url = data.n8n_url.strip()
    if data.n8n_enabled and not url.startswith(("http://", "https://")):
        raise HttpError(422, "Enter the address of your n8n webhook.")
    i = Integration.of(request.household)
    i.n8n_enabled, i.n8n_url, i.mcp_enabled, i.ics_enabled = data.n8n_enabled, url, data.mcp_enabled, data.ics_enabled
    if i.ics_enabled and not i.ics_token:
        i.ics_token = secrets.token_urlsafe(32)
    i.save()
    return _integration_out(i)


@router.post("/integrations/token", response=TokenOut)
def new_token(request):
    """Crée un nouveau jeton, affiché une seule fois ; l'ancien cesse de fonctionner."""
    require_admin(request)
    token = secrets.token_urlsafe(32)
    i = Integration.of(request.household)
    i.api_token_hash = _digest(token)
    i.save()
    return TokenOut(token=token)


# ───────── Accès par jeton : n8n, MCP, calendrier ─────────
def _digest(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


class ApiToken(HttpBearer):
    """Jeton d'un foyer (n8n, MCP) : il donne accès à ce foyer-là, et à lui seul."""

    def authenticate(self, request, token):
        if not token:
            return None
        found = Integration.objects.select_related("household").filter(api_token_hash=_digest(token)).first()
        if found is None or not hmac.compare_digest(found.api_token_hash, _digest(token)):
            return None
        request.household, request.integration = found.household, found
        return found


@router.post("/hooks/list-items", auth=ApiToken(), response={201: IncomingOut})
def incoming_item(request, data: IncomingItem):
    lists = ShoppingList.objects.filter(household=request.household)
    lst = lists.filter(id=data.list_id).first() if data.list_id else lists.filter(archived=False).first()
    if lst is None:
        raise HttpError(404, "List not found.")
    ListItem.objects.create(list=lst, label=data.label.strip())
    lst.save(update_fields=["updated_at"])
    return Status(201, IncomingOut(list_id=lst.id))


@router.post("/mcp", auth=ApiToken())
def mcp_endpoint(request):
    if not request.integration.mcp_enabled:
        raise HttpError(404, "The MCP server is disabled.")
    try:
        message = json.loads(request.body)
    except ValueError:
        return JsonResponse({"jsonrpc": "2.0", "id": None, "error": {"code": -32700, "message": "Parse error"}})
    answer = mcp.handle(request.household, message)
    return HttpResponse(status=202) if answer is None else JsonResponse(answer)


def _escape(text: str) -> str:
    return text.replace("\\", "\\\\").replace(";", "\\;").replace(",", "\\,").replace("\n", "\\n")


@router.get("/calendar.ics", auth=None)
def calendar(request, token: str = ""):
    i = Integration.objects.filter(ics_token=token).first() if token else None
    if not (i and i.ics_enabled and i.ics_token and hmac.compare_digest(i.ics_token, token)):
        raise HttpError(404, "Not found.")
    today = date.today()
    until = today + timedelta(days=CALENDAR_DAYS)
    stamp = f"{today:%Y%m%d}T000000Z"
    lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//CaddieMagic//FR", "X-WR-CALNAME:CaddieMagic"]
    for s in MealSlot.objects.select_related("recipe").filter(household=i.household_id, day__gte=today, day__lte=until):
        lines += [
            "BEGIN:VEVENT",
            f"UID:meal-{s.id}@caddiemagic",
            f"DTSTAMP:{stamp}",
            f"DTSTART:{s.day:%Y%m%d}T{MEAL_HOURS[s.meal]:02d}0000",
            f"SUMMARY:{_escape(s.name)}",
            "END:VEVENT",
        ]
    for t in PlannedTrip.objects.select_related("store").filter(household=i.household_id, day__gte=today, day__lte=until):
        title = f"Shopping: {t.store.name}" if t.store_id else "Shopping"
        lines += [
            "BEGIN:VEVENT",
            f"UID:trip-{t.id}@caddiemagic",
            f"DTSTAMP:{stamp}",
            f"DTSTART;VALUE=DATE:{t.day:%Y%m%d}",
            f"SUMMARY:{_escape(title)}",
            "END:VEVENT",
        ]
    lines.append("END:VCALENDAR")
    return HttpResponse("\r\n".join(lines) + "\r\n", content_type="text/calendar; charset=utf-8")
