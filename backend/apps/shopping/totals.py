"""Coût d'une liste dans un magasin.

Un prix absent est estimé par la moyenne des derniers prix des autres magasins : sans cela, un magasin où l'on n'a
rien relevé paraîtrait « moins cher » simplement parce qu'il est mal renseigné. Les lignes sans aucun prix connu
(texte libre, produit jamais relevé) sont comptées à part et n'entrent dans aucun total.

Une ligne sans marque (un aliment : « Beurre ») est chiffrée d'après le produit de cet aliment le moins cher relevé
dans le magasin : au prix du kilo, du litre ou de la pièce si la quantité voulue est connue, sinon au prix d'un
conditionnement. C'est ce qu'on y paierait au mieux ; sans prix dans ce magasin, la moyenne des autres sert d'estimation.
"""

from dataclasses import dataclass
from decimal import ROUND_HALF_UP, Decimal

from django.db.models import Q

from apps.catalog.models import PriceReading, Product
from apps.foods import measures

CENT = Decimal("0.01")


@dataclass
class Offer:
    """Le meilleur prix d'un aliment dans un magasin."""

    pack: Decimal  # prix du conditionnement le moins cher
    per_base: Decimal | None = None  # prix au gramme, au millilitre ou à la pièce (le plus bas)
    kind: str = ""

    def cost(self, needed, packs: Decimal) -> Decimal:
        if needed is not None and self.per_base is not None and needed.kind == self.kind:
            return self.per_base * needed.value
        return self.pack * packs


def food_offers(food_ids: set[int]) -> dict[tuple[int, int], Offer]:
    """Meilleure offre par (aliment, magasin), produits des sous-aliments compris (« Beurre doux » pour « Beurre »)."""
    if not food_ids:
        return {}
    products = {p.id: p for p in Product.objects.select_related("food").filter(Q(food_id__in=food_ids) | Q(food__parent_id__in=food_ids))}
    out: dict[tuple[int, int], Offer] = {}
    for (pid, sid), price in latest_prices(set(products)).items():
        p = products[pid]
        fid = p.food_id if p.food_id in food_ids else p.food.parent_id
        size = measures.size_of(p)
        per = price / size.value if size and size.value else None
        best = out.get((fid, sid))
        if best is None:
            out[(fid, sid)] = Offer(price, per, size.kind if size else "")
            continue
        best.pack = min(best.pack, price)
        if per is not None and (best.per_base is None or (best.kind == size.kind and per < best.per_base)):
            best.per_base, best.kind = per, size.kind
    return out


def latest_prices(product_ids: set[int]) -> dict[tuple[int, int], Decimal]:
    """Dernier prix relevé par (produit, magasin)."""
    out: dict[tuple[int, int], Decimal] = {}
    for r in PriceReading.objects.filter(product_id__in=product_ids).order_by("observed_on", "id"):
        out[(r.product_id, r.store_id)] = r.price
    return out


def _needed(it):
    amount, kind = getattr(it, "needed_amount", None), getattr(it, "needed_kind", "")
    return measures.Amount(kind, amount) if amount is not None and kind else None


def estimate(
    items, store_id: int, prices: dict[tuple[int, int], Decimal], external: dict[int, Decimal] | None = None,
    offers: dict[tuple[int, int], Offer] | None = None,
) -> dict:
    """Ordre de préférence : prix relevé ici, moyenne des autres magasins du foyer, médiane Open Prices, sinon inconnu."""
    external, offers = external or {}, offers or {}
    total = Decimal(0)
    priced = estimated = ext = unknown = 0
    for it in items:
        if it.product_id is None:
            food_id = getattr(it, "food_id", None)
            here = offers.get((food_id, store_id)) if food_id else None
            if here is not None:
                total += here.cost(_needed(it), it.quantity)
                priced += 1
                continue
            elsewhere = [o.cost(_needed(it), it.quantity) for (fid, sid), o in offers.items() if fid == food_id and sid != store_id]
            if food_id and elsewhere:
                total += sum(elsewhere) / len(elsewhere)
                estimated += 1
            else:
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
        elif it.product_id in external:
            total += external[it.product_id] * it.quantity
            ext += 1
        else:
            unknown += 1
    return {
        "total": float(total.quantize(CENT, rounding=ROUND_HALF_UP)),
        "priced": priced,
        "estimated": estimated,
        "external": ext,
        "unknown": unknown,
        "count": len(items),
    }
