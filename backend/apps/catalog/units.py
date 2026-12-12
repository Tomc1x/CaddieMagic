"""Unités et prix comparables.

Un produit a une quantité de conditionnement (500 g, 1 L, 6 pièces). Pour comparer deux formats ou deux
magasins, on ramène tout à une unité de base (g, ml, pc) puis à un prix au kg, au litre ou à la pièce.
"""

import re
from decimal import ROUND_HALF_UP, Decimal

UNITS = ("g", "kg", "ml", "L", "pc")

# unité → (facteur vers l'unité de base, unité de base)
_BASE = {
    "g": (Decimal(1), "g"),
    "kg": (Decimal(1000), "g"),
    "ml": (Decimal(1), "ml"),
    "L": (Decimal(1000), "ml"),
    "pc": (Decimal(1), "pc"),
}
# base → (diviseur pour afficher un prix « pour 1 kg / 1 L », libellé)
_PRICE_LABEL = {"g": (Decimal(1000), "/kg"), "ml": (Decimal(1000), "/L"), "pc": (Decimal(1), "/pc")}
_CENT = Decimal("0.01")


class UnitError(ValueError):
    pass


def to_base(quantity: Decimal, unit: str) -> tuple[Decimal, str]:
    """Ramène une quantité à l'unité de base : 1,5 kg → (1500, "g")."""
    if unit not in _BASE:
        raise UnitError(f"Unknown unit: {unit}")
    if quantity <= 0:
        raise UnitError("Quantity must be positive.")
    factor, base = _BASE[unit]
    return quantity * factor, base


def unit_price(price: Decimal, quantity: Decimal, unit: str) -> tuple[Decimal, str]:
    """Prix au kg / au litre / à la pièce, arrondi au centime."""
    base_qty, base = to_base(quantity, unit)
    multiplier, label = _PRICE_LABEL[base]
    return (price / base_qty * multiplier).quantize(_CENT, rounding=ROUND_HALF_UP), label


_NUM = r"(\d+(?:[.,]\d+)?)"
_UNIT_RE = r"(kg|g|ml|cl|dl|l)"
_MULTI = re.compile(rf"^(\d+)\s*[x×]\s*{_NUM}\s*{_UNIT_RE}\b", re.I)
_SINGLE = re.compile(rf"^{_NUM}\s*{_UNIT_RE}\b", re.I)
# unité lue → (facteur, unité stockée)
_READ = {"kg": (1, "kg"), "g": (1, "g"), "ml": (1, "ml"), "cl": (10, "ml"), "dl": (100, "ml"), "l": (1, "L")}


def _dec(text: str) -> Decimal:
    return Decimal(text.replace(",", "."))


def parse_quantity(text: str | None) -> tuple[Decimal, str] | None:
    """Lit le texte libre d'une base ouverte : « 33 cl » → (330, "ml") ; « 6 x 1 L » → (6, "L")."""
    pack = parse_pack(text)
    return (pack[0], pack[1]) if pack else None


def parse_pack(text: str | None) -> tuple[Decimal, str, int] | None:
    """Comme `parse_quantity`, avec le nombre de portions du lot : « 3 x 200 ml » → (600, "ml", 3)."""
    if not text or not text.strip():
        return None
    t = text.strip()
    m = _MULTI.match(t)
    if m:
        count, amount, unit = int(m.group(1)), _dec(m.group(2)), m.group(3).lower()
    else:
        m = _SINGLE.match(t)
        if not m:
            return None
        count, amount, unit = 1, _dec(m.group(1)), m.group(2).lower()
    factor, stored = _READ[unit]
    total = amount * factor * count
    return (total, stored, count) if total > 0 and 1 <= count <= 99 else None
