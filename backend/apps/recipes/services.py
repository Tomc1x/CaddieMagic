"""Ce que le foyer peut cuisiner : correspondance entre ingrédients et stock, quantités comprises."""

from dataclasses import dataclass
from datetime import date, timedelta
from decimal import Decimal

from apps.foods import measures
from apps.foods.measures import Amount
from apps.inventory.models import StockItem
from apps.receipts.matching import LIST_THRESHOLD, similarity, tokens

from .models import MealSlot, Recipe, RecipeIngredient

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


def _names(ingredient: str) -> list[str]:
    translated = " ".join(SYNONYMS.get(w, w) for w in tokens(ingredient))
    return [ingredient] if translated == " ".join(tokens(ingredient)) else [ingredient, translated]


def matches(ingredient: RecipeIngredient, item: StockItem) -> bool:
    if ingredient.product_id:
        return ingredient.product_id == item.product_id
    p = item.product
    if ingredient.food_id and p.food_id:
        # Un aliment précis répond à un aliment général (demi-écrémé pour « lait »), jamais l'inverse ni entre voisins.
        return ingredient.food_id == p.food_id or ingredient.food_id == p.food.parent_id
    return any(similarity(n, p.name, p.brand) >= LIST_THRESHOLD or _contains(n, p.name) for n in _names(ingredient.name))


def _contains(ingredient: str, product_name: str) -> bool:
    """« Chicken » → « Filet de poulet » : tous les mots de l'ingrédient se retrouvent dans le nom du produit."""
    wanted, have = tokens(ingredient), tokens(product_name)
    return bool(wanted) and all(any(h.startswith(w) or w.startswith(h) for h in have if len(h) >= 3) for w in wanted)


@dataclass
class Availability:
    have: bool
    items: list[StockItem]
    packs_needed: Decimal | None = None  # conditionnements à retirer, quand les unités se comparent
    needed: Amount | None = None
    missing: Amount | None = None
    uncertain: bool = False
    staple: bool = False


def _note(ingredient: RecipeIngredient, ratio: Decimal) -> str:
    """Le texte de la recette, pour ce qui ne se mesure pas : « 8 cloves chopped »."""
    if ingredient.quantity is None or measures.parse(ingredient.quantity, ingredient.unit):
        return ""
    quantity = (ingredient.quantity * ratio).quantize(Decimal("0.01")).normalize()
    return f"{quantity:f} {ingredient.unit}"[:60]


def _available(items: list[StockItem], kind: str) -> tuple[list[StockItem], Decimal]:
    comparable = [i for i in items if (size := measures.size_of(i.product)) and size.kind == kind]
    return comparable, sum((i.quantity * measures.size_of(i.product).value for i in comparable), Decimal("0"))


def compare(ingredient: RecipeIngredient, needed: Amount | None, stock: list[StockItem], ratio: Decimal = Decimal(1)) -> Availability:
    """Confronte un besoin au stock. `needed` peut être le cumul de plusieurs recettes."""
    if ingredient.food_id and ingredient.food.staple:
        return Availability(True, [], staple=True)
    measured = ingredient.quantity is None or needed is not None
    found = [i for i in stock if i.quantity > 0 and matches(ingredient, i)]
    if not found:
        return Availability(False, [], None, needed, needed, not measured)
    if needed is None:
        return Availability(True, found, None, None, None, not measured)
    comparable, total = _available(found, needed.kind)
    if comparable:
        pack = measures.size_of(comparable[0].product).value
        missing = Amount(needed.kind, needed.value - total) if needed.value > total else None
        return Availability(not missing, comparable, (needed.value / pack).quantize(Decimal("0.001")), needed, missing)
    if needed.kind == "piece":  # « 2 tomates » face à un produit au poids : on compte les paquets
        count = sum((i.quantity for i in found), Decimal("0"))
        return Availability(count >= needed.value, found, None, needed, None, True)
    return Availability(True, found, None, needed, None, True)


def availability(ingredient: RecipeIngredient, ratio: Decimal, stock: list[StockItem]) -> Availability:
    needed = measures.parse(ingredient.quantity * ratio if ingredient.quantity is not None else None, ingredient.unit)
    return compare(ingredient, needed, stock, ratio)


def load_stock(household) -> list[StockItem]:
    return list(StockItem.objects.filter(household=household).select_related("product", "product__food"))


def fallback_quantity(ingredient: RecipeIngredient, ratio: Decimal) -> Decimal:
    """Sans mesure comparable : un conditionnement, ou les pièces demandées."""
    if ingredient.quantity is not None and not ingredient.unit:
        return (ingredient.quantity * ratio).quantize(Decimal("0.001"))
    return Decimal("1")


@dataclass
class Need:
    name: str
    ingredient: RecipeIngredient
    amount: Amount | None
    note: str = ""
    quantity: Decimal = Decimal("0")
    missing: Amount | None = None

    @property
    def product_id(self) -> int | None:
        return self.ingredient.product_id

    @property
    def food(self):
        return self.ingredient.food


def _key(ingredient: RecipeIngredient) -> str:
    if ingredient.product_id:
        return f"p{ingredient.product_id}"
    return f"f{ingredient.food_id}" if ingredient.food_id else ingredient.name.lower()


def week_needs(household, start: date, days: int = 7) -> list[Need]:
    """Ce qu'il manque pour la semaine : les besoins s'additionnent d'abord, le stock n'est déduit qu'une fois."""
    needs: dict[str, Need] = {}
    portions = Decimal(str((household.habits or {}).get("portions") or 1))  # appétit moyen du foyer (habitudes)
    slots = MealSlot.objects.filter(
        household=household, day__gte=start, day__lt=start + timedelta(days=days), recipe__isnull=False, from_leftovers=False
    )
    for slot in slots:
        recipe = Recipe.objects.prefetch_related("ingredients__food").get(id=slot.recipe_id)
        ratio = Decimal(slot.people + slot.leftovers) * portions / Decimal(recipe.servings)
        for ingredient in recipe.ingredients.all():
            need = needs.setdefault(_key(ingredient), Need(ingredient.name, ingredient, None))
            amount = measures.parse(ingredient.quantity * ratio if ingredient.quantity is not None else None, ingredient.unit)
            if amount and (need.amount is None or need.amount.kind == amount.kind):
                need.amount = Amount(amount.kind, (need.amount.value if need.amount else Decimal(0)) + amount.value)
            need.note = need.note or _note(ingredient, ratio)
            need.quantity += fallback_quantity(ingredient, ratio)
    stock = load_stock(household)
    missing = []
    for need in needs.values():
        state = compare(need.ingredient, need.amount, stock)
        if not state.have:
            need.missing = state.missing
            missing.append(need)
    return missing
