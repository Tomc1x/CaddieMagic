"""Recherche d'un produit par code-barres : base locale d'abord, puis cascade de sources externes."""

import hashlib
import logging

from django.core.cache import cache

from .models import Product
from .providers import get_providers
from .providers.base import ProductData, ProviderError

logger = logging.getLogger(__name__)
MISS_TTL_SECONDS = 24 * 3600


class InvalidBarcode(ValueError):
    pass


class NotFound(Exception):
    """Aucune source ne connaît ce produit : l'utilisateur peut le créer lui-même."""


class SourcesUnavailable(Exception):
    """Les sources n'ont pas pu répondre : réessayer plus tard (ce n'est pas un « introuvable » définitif)."""


def is_valid_barcode(code: str) -> bool:
    """EAN-8 / UPC-A (12) / EAN-13 / GTIN-14 avec chiffre de contrôle GS1."""
    if not code.isascii() or not code.isdigit() or len(code) not in (8, 12, 13, 14):
        return False
    digits = [int(c) for c in code]
    total = sum(d * (3 if i % 2 == 0 else 1) for i, d in enumerate(reversed(digits[:-1])))
    return (10 - total % 10) % 10 == digits[-1]


def _save(data: ProductData, user) -> Product:
    product, _ = Product.objects.get_or_create(
        barcode=data.barcode,
        defaults={
            "name": data.name, "brand": data.brand, "quantity": data.quantity, "unit": data.unit, "pack_count": data.pack_count,
            "kcal": data.kcal,
            "fat": data.fat, "sugars": data.sugars, "protein": data.protein, "salt": data.salt, "nutri_score": data.nutri_score,
            "allergens": data.allergens, "image_url": data.image_url, "source": data.source, "confidence": data.confidence,
            "ready_meal": data.ready_meal, "made_in": data.made_in,
            "created_by": user if getattr(user, "is_authenticated", False) else None,
        },
    )  # fmt: skip
    return product


SEARCH_TTL_SECONDS = 600
MIN_QUERY_LENGTH = 2


def search_online(query: str, *, providers=None, limit: int = 10) -> list[dict]:
    """Cherche des produits par nom auprès des sources qui savent le faire (rien n'est enregistré).

    Chaque résultat indique si le foyer connaît déjà le produit (`known`, `product_id`) ; l'enregistrement se fait
    ensuite par `lookup_barcode` quand l'utilisateur choisit un résultat.
    """
    q = " ".join((query or "").split())
    if len(q) < MIN_QUERY_LENGTH:
        raise ValueError("Type at least 2 characters.")

    key = "catalog:search:" + hashlib.sha1(q.lower().encode()).hexdigest()  # pas d'espaces dans une clé de cache
    found = cache.get(key)
    if found is None:
        sources = [s for s in (get_providers() if providers is None else providers) if hasattr(s, "search")]
        for source in sources:
            try:
                found = source.search(q, limit=limit)
                break
            except ProviderError as e:
                logger.warning("Product search failed: %s", e)
        if found is None:
            raise SourcesUnavailable("Product sources are unreachable right now.")
        cache.set(key, found, SEARCH_TTL_SECONDS)

    local = dict(Product.objects.filter(barcode__in=[d.barcode for d in found]).values_list("barcode", "id"))
    return [
        {
            "barcode": d.barcode, "name": d.name, "brand": d.brand,
            "quantity": float(d.quantity) if d.quantity_known else None, "unit": d.unit if d.quantity_known else None,
            "nutri_score": d.nutri_score, "image_url": d.image_url, "source": d.source,
            "known": d.barcode in local, "product_id": local.get(d.barcode),
        }
        for d in found
    ]  # fmt: skip


def lookup_barcode(barcode: str, *, providers=None, user=None) -> Product:
    code = (barcode or "").strip()
    if not is_valid_barcode(code):
        raise InvalidBarcode("This barcode looks invalid. Check the digits.")

    existing = Product.objects.filter(barcode=code).first()
    if existing:
        return existing
    miss_key = f"catalog:miss:{code}"
    if cache.get(miss_key):
        raise NotFound("Product not found.")

    sources = get_providers() if providers is None else providers
    if not sources:
        raise SourcesUnavailable("No product source is configured.")

    failures = 0
    for source in sources:
        try:
            data = source.lookup(code)
        except ProviderError as e:
            failures += 1
            logger.warning("Product source failed: %s", e)
            continue
        if data:
            return _save(data, user)

    if failures:  # une source en panne pourrait connaître le produit : on ne mémorise pas l'échec
        raise SourcesUnavailable("Product sources are unreachable right now.")
    cache.set(miss_key, 1, MISS_TTL_SECONDS)
    raise NotFound("Product not found.")
