"""Coût d'une liste dans un magasin.

Un prix absent est estimé par la moyenne des derniers prix des autres magasins : sans cela, un magasin où l'on n'a
rien relevé paraîtrait « moins cher » simplement parce qu'il est mal renseigné. Les lignes sans aucun prix connu
(texte libre, produit jamais relevé) sont comptées à part et n'entrent dans aucun total.
"""

from decimal import ROUND_HALF_UP, Decimal

from apps.catalog.models import PriceReading

CENT = Decimal("0.01")


def latest_prices(product_ids: set[int]) -> dict[tuple[int, int], Decimal]:
    """Dernier prix relevé par (produit, magasin)."""
    out: dict[tuple[int, int], Decimal] = {}
    for r in PriceReading.objects.filter(product_id__in=product_ids).order_by("observed_on", "id"):
        out[(r.product_id, r.store_id)] = r.price
    return out


def estimate(items, store_id: int, prices: dict[tuple[int, int], Decimal]) -> dict:
    total = Decimal(0)
    priced = estimated = unknown = 0
    for it in items:
        if it.product_id is None:
            unknown += 1
            continue
        real = prices.get((it.product_id, store_id))
        if real is not None:
            total += real * it.quantity
            priced += 1
            continue
        others = [p for (pid, sid), p in prices.items() if pid == it.product_id and sid != store_id]
        if others:
            total += (sum(others) / len(others)) * it.quantity
            estimated += 1
        else:
            unknown += 1
    return {
        "total": float(total.quantize(CENT, rounding=ROUND_HALF_UP)),
        "priced": priced,
        "estimated": estimated,
        "unknown": unknown,
        "count": len(items),
    }
