"""Open Prices (Open Food Facts) : prix constatés par la communauté, utilisés comme repli quand le foyer n'a aucune donnée.

Ce sont des relevés datés de particuliers, pas le prix en rayon aujourd'hui : on les prend récents (90 jours) et on
retient la médiane, robuste aux valeurs aberrantes. Jamais de clé d'API, jamais de blocage : en cas de panne, on
renvoie simplement « pas de prix externe ».
"""

import logging
import statistics
from dataclasses import dataclass
from datetime import date, timedelta
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation

import httpx
from django.core.cache import cache

from .providers.base import TIMEOUT_SECONDS, USER_AGENT, ProviderError

logger = logging.getLogger(__name__)
URL = "https://prices.openfoodfacts.org/api/v1/prices"
CACHE_SECONDS = 6 * 3600
CENT = Decimal("0.01")


@dataclass
class ExternalPrice:
    price: Decimal
    date: date
    store_name: str
    city: str


class OpenPricesClient:
    def __init__(self, client: httpx.Client | None = None):
        self.client = client or httpx.Client(timeout=TIMEOUT_SECONDS)

    def recent_prices(self, barcode: str, days: int = 90, limit: int = 30) -> list[ExternalPrice]:
        params = {"product_code": barcode, "currency": "EUR", "order_by": "-date", "size": limit}
        try:
            res = self.client.get(URL, params=params, headers={"User-Agent": USER_AGENT})
        except httpx.HTTPError as e:
            raise ProviderError(f"openprices: {e}") from e
        if res.status_code != 200:
            raise ProviderError(f"openprices: HTTP {res.status_code}")
        try:
            items = res.json().get("items") or []
        except ValueError as e:
            raise ProviderError("openprices: invalid response") from e
        since = date.today() - timedelta(days=days)
        out = []
        for it in items:
            try:
                when = date.fromisoformat(str(it["date"])[:10])
                price = Decimal(str(it["price"]))
            except (KeyError, ValueError, InvalidOperation):
                continue
            if it.get("currency") != "EUR" or when < since or price <= 0:
                continue
            loc = it.get("location") or {}
            out.append(ExternalPrice(price=price, date=when, store_name=loc.get("osm_name") or "", city=loc.get("osm_address_city") or ""))
        return out


def _key(barcode: str) -> str:
    return f"openprices:{barcode}"


def external_prices(barcode: str | None, client: OpenPricesClient | None = None) -> list[ExternalPrice]:
    """Prix récents d'un code-barres (mis en cache 6 h, y compris « aucun »). Lève ProviderError si le service est en panne."""
    if not barcode:
        return []
    cached = cache.get(_key(barcode))
    if cached is not None:
        return cached
    found = (client or OpenPricesClient()).recent_prices(barcode)
    cache.set(_key(barcode), found, CACHE_SECONDS)
    return found


def median_of(prices: list[ExternalPrice]) -> Decimal | None:
    return Decimal(statistics.median(p.price for p in prices)).quantize(CENT, rounding=ROUND_HALF_UP) if prices else None


def external_median(barcode: str | None, client: OpenPricesClient | None = None) -> Decimal | None:
    try:
        return median_of(external_prices(barcode, client))
    except ProviderError as e:
        logger.warning("Open Prices unavailable: %s", e)
        return None


def external_medians(products, client: OpenPricesClient | None = None, max_fetch: int = 10) -> dict[int, Decimal]:
    """Médiane par produit. Au plus `max_fetch` appels réseau par requête : le reste attendra le prochain passage (cache)."""
    out: dict[int, Decimal] = {}
    fetched = 0
    for p in products:
        if not p.barcode:
            continue
        if cache.get(_key(p.barcode)) is None:
            if fetched >= max_fetch:
                continue
            fetched += 1
        m = external_median(p.barcode, client)
        if m is not None:
            out[p.id] = m
    return out
