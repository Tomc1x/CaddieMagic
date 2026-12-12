"""Open Food Facts et ses bases sœurs (Open Products Facts, Open Beauty Facts) : même API, hôtes différents."""

from decimal import Decimal, InvalidOperation

import httpx

from ..units import parse_pack
from .base import TIMEOUT_SECONDS, USER_AGENT, ProductData, ProviderError

FIELDS = ",".join(
    [
        "product_name", "generic_name", "brands", "quantity", "product_quantity", "product_quantity_unit",
        "nutriscore_grade", "allergens_tags", "image_front_url", "completeness", "nutriments", "categories_tags",
        "manufacturing_places_tags",
    ]
)  # fmt: skip


READY_MEAL_TAGS = {"en:meals", "en:prepared-meals", "en:instant-noodles", "en:instant-noodle-soups", "en:meals-with-pasta"}
READY_MEAL_WORDS = ("ready-made", "instant-noodle", "ready-meal", "prepared-meal")


def ready_meal_from(tags: list[str]) -> bool:
    return any(t in READY_MEAL_TAGS or any(w in t for w in READY_MEAL_WORDS) for t in tags)


def _dec(value) -> Decimal | None:
    try:
        return None if value in (None, "") else Decimal(str(value))
    except InvalidOperation:
        return None


class OpenFactsProvider:
    def __init__(self, name: str = "openfoodfacts", host: str = "world.openfoodfacts.org", client: httpx.Client | None = None):
        self.name = name
        self.host = host
        self.client = client or httpx.Client(timeout=TIMEOUT_SECONDS)

    def lookup(self, barcode: str) -> ProductData | None:
        url = f"https://{self.host}/api/v2/product/{barcode}.json"
        try:
            res = self.client.get(url, params={"fields": FIELDS}, headers={"User-Agent": USER_AGENT})
        except httpx.HTTPError as e:
            raise ProviderError(f"{self.name}: {e}") from e
        if res.status_code == 404:
            return None
        if res.status_code != 200:
            raise ProviderError(f"{self.name}: HTTP {res.status_code}")
        try:
            body = res.json()
        except ValueError as e:
            raise ProviderError(f"{self.name}: invalid response") from e
        product = body.get("product") if body.get("status") == 1 else None
        return self._map(barcode, product) if product else None

    def search(self, query: str, limit: int = 10) -> list[ProductData]:
        """Recherche par nom. Les résultats sans code-barres ou sans nom sont écartés."""
        url = f"https://{self.host}/cgi/search.pl"
        params = {
            "search_terms": query, "search_simple": 1, "action": "process", "json": 1, "page_size": limit,
            "fields": "code," + FIELDS + ",image_front_small_url",
        }  # fmt: skip
        try:
            res = self.client.get(url, params=params, headers={"User-Agent": USER_AGENT})
        except httpx.HTTPError as e:
            raise ProviderError(f"{self.name}: {e}") from e
        if res.status_code != 200:
            raise ProviderError(f"{self.name}: HTTP {res.status_code}")
        try:
            products = res.json().get("products") or []
        except ValueError as e:
            raise ProviderError(f"{self.name}: invalid response") from e
        out = []
        for p in products:
            code = str(p.get("code") or "").strip()
            if not code.isdigit():
                continue
            data = self._map(code, p)
            if data:
                out.append(data)
        return out

    def _map(self, barcode: str, p: dict) -> ProductData | None:
        name = (p.get("product_name") or p.get("generic_name") or "").strip()
        if not name:
            return None  # fiche inexploitable sans nom
        brand = (p.get("brands") or "").split(",")[0].strip()

        pack = parse_pack(p.get("quantity"))
        parsed, pack_count = ((pack[0], pack[1]), pack[2]) if pack else (None, 1)
        if parsed is None and p.get("product_quantity") and p.get("product_quantity_unit") in ("g", "ml", "kg", "l"):
            unit = {"l": "L"}.get(p["product_quantity_unit"], p["product_quantity_unit"])
            q = _dec(p["product_quantity"])
            parsed = (q, unit) if q and q > 0 else None
        completeness = float(p.get("completeness") or 0)
        confidence = round(min(0.99, 0.5 + 0.49 * completeness), 2)
        known = parsed is not None
        if parsed is None:
            parsed, confidence = (Decimal(1), "pc"), min(confidence, 0.6)  # quantité à vérifier

        n = p.get("nutriments") or {}
        image = p.get("image_front_url") or p.get("image_front_small_url") or ""
        grade = str(p.get("nutriscore_grade") or "").upper()
        allergens = [a.split(":", 1)[-1].replace("-", " ").title() for a in p.get("allergens_tags") or []]
        return ProductData(
            barcode=barcode, name=name, brand=brand, quantity=parsed[0], unit=parsed[1], pack_count=pack_count,
            kcal=_dec(n.get("energy-kcal_100g")), fat=_dec(n.get("fat_100g")), sugars=_dec(n.get("sugars_100g")),
            protein=_dec(n.get("proteins_100g")), salt=_dec(n.get("salt_100g")),
            nutri_score=grade if grade in "ABCDE" and len(grade) == 1 else "",
            allergens=allergens, image_url=image, source=self.name, confidence=confidence, quantity_known=known,
            ready_meal=ready_meal_from(p.get("categories_tags") or []),
            made_in=", ".join(p.get("manufacturing_places_tags") or [])[:120],
        )  # fmt: skip
