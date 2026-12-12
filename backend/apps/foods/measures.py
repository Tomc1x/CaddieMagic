"""Quantités d'une recette ou d'une liste : ce qu'il faut, et combien de paquets cela représente.

Tout est ramené au gramme, au millilitre ou à la pièce. Ce qui ne se mesure pas (« 8 gousses hachées ») reste inconnu
plutôt que d'être deviné. Un volume demandé pour un produit au poids est estimé comme de l'eau, et signalé à vérifier.
"""

import math
import re
from dataclasses import dataclass
from decimal import Decimal

from apps.catalog import units as catalog_units

BASE_UNIT = {"mass": "g", "volume": "ml", "piece": "pc"}
KIND_OF_BASE = {"g": "mass", "ml": "volume", "pc": "piece"}

_UNITS: dict[str, tuple[str, Decimal]] = {}
for names, kind, factor in (
    (("g", "gr", "gram", "grams", "gramme", "grammes"), "mass", "1"),
    (("kg", "kilo", "kilos", "kilogram", "kilogramme", "kilogrammes"), "mass", "1000"),
    (("lb", "lbs", "pound", "pounds", "livre", "livres"), "mass", "453.6"),
    (("oz", "ounce", "ounces"), "mass", "28.35"),
    (("ml", "millilitre", "millilitres"), "volume", "1"),
    (("cl", "centilitre", "centilitres"), "volume", "10"),
    (("dl", "decilitre", "decilitres"), "volume", "100"),
    (("l", "litre", "litres", "liter", "liters"), "volume", "1000"),
    (("tbsp", "tbs", "tablespoon", "tablespoons", "cs", "c a s", "cas", "cuillere a soupe", "cuilleres a soupe"), "volume", "15"),
    (("tsp", "teaspoon", "teaspoons", "cc", "c a c", "cac", "cuillere a cafe", "cuilleres a cafe"), "volume", "5"),
    (("cup", "cups", "tasse", "tasses"), "volume", "240"),
):
    for name in names:
        _UNITS[name] = (kind, Decimal(factor))


@dataclass(frozen=True)
class Amount:
    kind: str  # mass · volume · piece
    value: Decimal

    @property
    def unit(self) -> str:
        return BASE_UNIT[self.kind]


@dataclass(frozen=True)
class Packs:
    count: int
    leftover: Amount | None  # ce qu'il restera une fois le besoin couvert
    uncertain: bool  # le calcul mérite un coup d'œil


def _clean(unit: str) -> str:
    import unicodedata

    text = unicodedata.normalize("NFKD", unit).encode("ascii", "ignore").decode().lower()
    return " ".join(re.findall(r"[a-z]+", text))


def parse(quantity: Decimal | None, unit: str) -> Amount | None:
    if quantity is None:
        return None
    if not unit.strip():
        return Amount("piece", quantity)
    known = _UNITS.get(_clean(unit))
    return Amount(known[0], quantity * known[1]) if known else None


# « 12 OEUFS FRAIS », « Knacki x10 », « Jambon x4 - 140g » : le nombre de pièces quand la fiche dit seulement « 1 pc »
_COUNT_IN_NAME = re.compile(r"(?:\bx\s?(\d{1,3})\b|\b(\d{1,3})\s?(?:x\b|[oœ]eufs?\b|œufs?\b|pi[eè]ces?\b|tranches?\b))", re.IGNORECASE)


def size_of(product) -> Amount | None:
    try:
        value, base = catalog_units.to_base(product.quantity, product.unit)
    except catalog_units.UnitError:
        return None
    if base == "pc" and value == 1 and (m := _COUNT_IN_NAME.search(product.name or "")):
        count = int(m.group(1) or m.group(2))
        if 1 < count <= 200:
            value = Decimal(count)
    return Amount(KIND_OF_BASE[base], value)


def packs_for(needed: Amount | None, product) -> Packs:
    size = size_of(product)
    if needed is None or size is None:
        return Packs(1, None, False)
    if needed.kind == size.kind:
        count = max(1, math.ceil(needed.value / size.value))
        rest = count * size.value - needed.value
        return Packs(count, Amount(size.kind, rest) if rest > 0 else None, False)
    if "piece" in (needed.kind, size.kind):
        return Packs(1, None, True)
    return Packs(max(1, math.ceil(needed.value / size.value)), None, True)
