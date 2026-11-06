"""Ce que le foyer peut cuisiner : correspondance entre ingrédients et stock, quantités comprises."""

from dataclasses import dataclass
from decimal import Decimal

from apps.inventory.models import StockItem
from apps.receipts.matching import LIST_THRESHOLD, similarity, tokens

from .models import RecipeIngredient

# Unités ramenées au gramme ou au millilitre, pour comparer une recette au stock.
UNITS = {
    "g": ("mass", 1),
    "gr": ("mass", 1),
    "kg": ("mass", 1000),
    "lb": ("mass", Decimal("453.6")),
    "pound": ("mass", Decimal("453.6")),
    "oz": ("mass", Decimal("28.35")),
    "ml": ("volume", 1),
    "cl": ("volume", 10),
    "dl": ("volume", 100),
    "l": ("volume", 1000),
}

# Les recettes de TheMealDB sont en anglais, le stock souvent en français : le minimum pour les relier.
SYNONYMS = {
    "chicken": "poulet",
    "beef": "boeuf",
    "pork": "porc",
    "lamb": "agneau",
    "fish": "poisson",
    "salmon": "saumon",
    "tuna": "thon",
    "egg": "oeuf",
    "eggs": "oeufs",
    "milk": "lait",
    "butter": "beurre",
    "cheese": "fromage",
    "cream": "creme",
    "yogurt": "yaourt",
    "flour": "farine",
    "sugar": "sucre",
    "salt": "sel",
    "pepper": "poivre",
    "oil": "huile",
    "rice": "riz",
    "pasta": "pates",
    "bread": "pain",
    "potato": "pomme de terre",
    "potatoes": "pommes de terre",
    "tomato": "tomate",
    "tomatoes": "tomates",
    "onion": "oignon",
    "onions": "oignons",
    "garlic": "ail",
    "carrot": "carotte",
    "carrots": "carottes",
    "lemon": "citron",
    "apple": "pomme",
    "apples": "pommes",
    "water": "eau",
    "mushrooms": "champignons",
    "spinach": "epinards",
    "ham": "jambon",
}


def _to_base(quantity: Decimal, unit: str) -> tuple[str, Decimal] | None:
    kind = UNITS.get(unit.strip().lower())
    return (kind[0], quantity * kind[1]) if kind else None


def _names(ingredient: str) -> list[str]:
    translated = " ".join(SYNONYMS.get(w, w) for w in tokens(ingredient))
    return [ingredient] if translated == " ".join(tokens(ingredient)) else [ingredient, translated]


def matches(ingredient: RecipeIngredient, item: StockItem) -> bool:
    if ingredient.product_id:
        return ingredient.product_id == item.product_id
    p = item.product
    return any(similarity(n, p.name, p.brand) >= LIST_THRESHOLD or _contains(n, p.name) for n in _names(ingredient.name))


def _contains(ingredient: str, product_name: str) -> bool:
    """« Chicken » → « Filet de poulet » : tous les mots de l'ingrédient se retrouvent dans le nom du produit."""
    wanted, have = tokens(ingredient), tokens(product_name)
    return bool(wanted) and all(any(h.startswith(w) or w.startswith(h) for h in have if len(h) >= 3) for w in wanted)


@dataclass
class Availability:
    have: bool
    items: list[StockItem]
    packs_needed: Decimal | None  # conditionnements à retirer, quand les unités se comparent


def availability(ingredient: RecipeIngredient, ratio: Decimal, stock: list[StockItem]) -> Availability:
    found = [i for i in stock if i.quantity > 0 and matches(ingredient, i)]
    if not found:
        return Availability(False, [], None)
    if ingredient.quantity is None:
        return Availability(True, found, None)
    needed = ingredient.quantity * ratio
    wanted = _to_base(needed, ingredient.unit)
    if wanted:
        comparable = [i for i in found if (b := _to_base(i.product.quantity, i.product.unit)) and b[0] == wanted[0]]
        if comparable:
            pack = _to_base(comparable[0].product.quantity, comparable[0].product.unit)[1]
            total = sum((i.quantity * _to_base(i.product.quantity, i.product.unit)[1] for i in comparable), Decimal("0"))
            return Availability(total >= wanted[1], comparable, (wanted[1] / pack).quantize(Decimal("0.001")))
        return Availability(True, found, None)
    if not ingredient.unit:  # « 2 œufs » : on compte des pièces
        pieces = sum((i.quantity * (i.product.quantity if i.product.unit == "pc" else 1) for i in found), Decimal("0"))
        return Availability(pieces >= needed, found, None)
    return Availability(True, found, None)


def load_stock() -> list[StockItem]:
    return list(StockItem.objects.select_related("product"))
