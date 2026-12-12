"""Résumé des prix d'un produit : dernier prix par magasin, tendance, prix au kg/L, magasin le moins cher."""

from decimal import Decimal

from .models import Product

FLAT_BELOW_PCT = Decimal("0.5")  # variations inférieures à 0,5 % : considérées stables


def trend(previous: Decimal | None, latest: Decimal) -> tuple[float, str]:
    if previous is None or previous == 0:
        return 0.0, "flat"
    pct = (latest - previous) / previous * 100
    direction = "flat" if abs(pct) < FLAT_BELOW_PCT else ("up" if pct > 0 else "down")
    return round(float(pct), 1), direction


def summarize(product: Product) -> tuple[list[dict], int | None]:
    """Renvoie (prix par magasin, id du magasin le moins cher)."""
    by_store: dict[int, list] = {}
    for r in product.prices.select_related("store").order_by("observed_on", "id"):
        by_store.setdefault(r.store_id, []).append(r)

    rows = []
    for store_id, readings in by_store.items():
        latest = readings[-1]
        previous = readings[-2].price if len(readings) > 1 else None
        pct, direction = trend(previous, latest.price)
        value, label = product.unit_price(latest.price)
        rows.append(
            {
                "store_id": store_id,
                "store_name": latest.store.name,
                "price": float(latest.price),
                "unit_price": float(value),
                "unit_label": label,
                "observed_on": latest.observed_on.isoformat(),
                "trend_pct": pct,
                "trend_dir": direction,
            }
        )
    rows.sort(key=lambda r: (r["price"], r["store_id"]))
    return rows, (rows[0]["store_id"] if rows else None)
