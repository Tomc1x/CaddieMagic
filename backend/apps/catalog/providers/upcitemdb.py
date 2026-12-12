"""UPCitemdb (formule d'essai gratuite, quota journalier limité) : nom, marque, taille, image — pas de nutrition."""

from decimal import Decimal

import httpx

from ..units import parse_pack
from .base import TIMEOUT_SECONDS, USER_AGENT, ProductData, ProviderError

URL = "https://api.upcitemdb.com/prod/trial/lookup"


class UpcItemDbProvider:
    name = "upcitemdb"

    def __init__(self, client: httpx.Client | None = None):
        self.client = client or httpx.Client(timeout=TIMEOUT_SECONDS)

    def lookup(self, barcode: str) -> ProductData | None:
        try:
            res = self.client.get(URL, params={"upc": barcode}, headers={"User-Agent": USER_AGENT})
        except httpx.HTTPError as e:
            raise ProviderError(f"upcitemdb: {e}") from e
        if res.status_code in (400, 404):  # code invalide ou inconnu
            return None
        if res.status_code != 200:
            raise ProviderError(f"upcitemdb: HTTP {res.status_code}")  # 429 = quota atteint
        try:
            items = res.json().get("items") or []
        except ValueError as e:
            raise ProviderError("upcitemdb: invalid response") from e
        if not items or not (items[0].get("title") or "").strip():
            return None
        it = items[0]
        parsed = parse_pack(it.get("size")) or parse_pack(it.get("title")) or None
        quantity, unit, pack_count = parsed if parsed else (Decimal(1), "pc", 1)
        return ProductData(
            barcode=barcode, name=it["title"].strip(), brand=(it.get("brand") or "").strip(),
            quantity=quantity, unit=unit, pack_count=pack_count,
            image_url=(it.get("images") or [""])[0], source=self.name, confidence=0.6 if parsed else 0.5,
            quantity_known=bool(parsed),
        )  # fmt: skip
