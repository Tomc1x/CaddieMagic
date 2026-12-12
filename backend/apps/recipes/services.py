"""Ce que le foyer peut cuisiner : correspondance entre ingrédients et stock, quantités comprises."""

import time
from dataclasses import dataclass
from datetime import date, timedelta
from decimal import Decimal

from django.db.models.signals import post_delete, post_save

from apps.foods import measures
from apps.foods.measures import Amount
from apps.foods.models import Food
from apps.inventory.models import StockItem
from apps.receipts.matching import LIST_THRESHOLD, normalize, similarity, tokens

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


# ───────── Arbre des aliments (chargé une fois, rafraîchi toutes les minutes) ─────────
_TREE: dict = {"at": 0.0, "parent": {}, "names": {}}
TREE_SECONDS = 60


def _tree() -> dict:
    if time.monotonic() - _TREE["at"] > TREE_SECONDS:
        parent, names = {}, {}
        for fid, pid, name, name_en, key, aliases in Food.objects.values_list("id", "parent_id", "name", "name_en", "key", "aliases"):
            parent[fid] = pid
            names[fid] = {n for n in (normalize(name), normalize(name_en), key, *(normalize(a) for a in aliases or [])) if n}
        _TREE.update(at=time.monotonic(), parent=parent, names=names)
    return _TREE


def forget_food_tree(*args, **kwargs) -> None:
    """Un aliment a changé (créé, renommé, rangé ailleurs) : relire l'arbre au prochain appel."""
    _TREE["at"] = 0.0


post_save.connect(forget_food_tree, sender=Food, dispatch_uid="recipes-food-tree-save")
post_delete.connect(forget_food_tree, sender=Food, dispatch_uid="recipes-food-tree-delete")


def _ancestors(food_id: int | None) -> list[int]:
    """L'aliment puis ses catégories, jusqu'à la racine : Lardon fumé → Lardons → Bacon → Viande de porc → Viande."""
    parent, out = _tree()["parent"], []
    while food_id is not None and food_id not in out:
        out.append(food_id)
        food_id = parent.get(food_id)
    return out


def related(wanted: int, have: int) -> bool:
    """L'aliment `have` (au stock) répond-il à l'aliment `wanted` (de la recette) ?"""
    if wanted == have:
        return True
    tree = _tree()
    parent = tree["parent"]
    if wanted in _ancestors(have):  # plus précis : des lardons fumés pour « bacon », des œufs plein air pour « œuf »
        return True
    up = parent.get(wanted)
    if up is not None and up == have:  # le générique de la recette : des « pâtes » pour « spaghetti »
        return True
    if up is not None and up == parent.get(have) and parent.get(up) is not None:
        return True  # voisins dans une même famille précise : crème entière pour « crème épaisse » (mais pas saucisse pour bacon)
    return bool(tree["names"].get(wanted, set()) & tree["names"].get(have, set()))  # deux fiches au même nom


# Familles interchangeables en cuisine, pour les aliments isolés (créés à l'import, sans catégorie)
FAMILIES = {
    "pasta": {
        "pasta", "pates", "pate", "spaghetti", "fettuccine", "fettucine", "tagliatelle", "tagliatelles", "linguine", "penne",
        "rigatoni", "fusilli", "farfalle", "macaroni", "tortiglioni", "coquillettes", "papardelle", "pappardelle",
    },
    "cream": {"cream", "creme"},
    "bacon": {"bacon", "lardon", "lardons", "pancetta", "guanciale"},
    "egg": {"egg", "eggs", "oeuf", "oeufs"},
}  # fmt: skip
NOT_FAMILY = {"cheese", "fromage", "ice", "glace", "coconut", "coco", "sour", "tartar", "chantilly"}  # « cream cheese », « ice cream »…


def family(*texts: str) -> str | None:
    words = {w for t in texts for w in tokens(t)}
    if words & NOT_FAMILY:
        return None
    return next((f for f, keys in FAMILIES.items() if words & keys), None)


def _food_texts(food_id: int | None) -> list[str]:
    names = _tree()["names"]
    return [n for fid in _ancestors(food_id)[:3] for n in names.get(fid, ())]


# Basiques de cuisine : jamais au stock, toujours à la maison. Ils ne bloquent pas une recette.
BASICS = {
    "salt", "sea salt", "table salt", "sel", "sel fin", "gros sel", "pepper", "black pepper", "ground pepper", "poivre", "poivre noir",
    "water", "cold water", "warm water", "hot water", "boiling water", "eau", "sugar", "caster sugar", "granulated sugar", "white sugar",
    "sucre", "sucre en poudre", "oil", "olive oil", "extra virgin olive oil", "vegetable oil", "sunflower oil", "huile",
    "huile olive", "huile vegetale", "huile tournesol", "salt and pepper", "sel et poivre", "sel poivre",
}  # fmt: skip


def is_basic(ingredient: RecipeIngredient) -> bool:
    if ingredient.food_id and ingredient.food.staple:
        return True
    names = {normalize(ingredient.name)} | (_tree()["names"].get(ingredient.food_id, set()) if ingredient.food_id else set())
    return bool(names & {normalize(b) for b in BASICS})


def matches(ingredient: RecipeIngredient, item: StockItem) -> bool:
    if ingredient.product_id:
        return ingredient.product_id == item.product_id
    p = item.product
    if ingredient.food_id and p.food_id and related(ingredient.food_id, p.food_id):
        return True
    wanted = family(ingredient.name, *_food_texts(ingredient.food_id))
    if wanted and wanted == family(p.name, *_food_texts(p.food_id)):
        return True
    if ingredient.food_id and p.food_id:
        return False  # deux aliments connus et sans lien : les noms ne doivent pas les rapprocher par hasard
    return any(similarity(n, p.name, p.brand) >= LIST_THRESHOLD or _contains(n, p.name) for n in _names(ingredient.name))


def _contains(ingredient: str, product_name: str) -> bool:
    """« Chicken » → « Filet de poulet » : les mots de l'ingrédient se retrouvent dans le nom du produit, et en font l'essentiel
    (« ail » ne désigne pas un « Boursin salade ail & fines herbes »)."""
    wanted, have = tokens(ingredient), [h for h in tokens(product_name) if len(h) >= 3]
    if not wanted or not have:
        return False
    found = [h for h in have if any(h.startswith(w) or w.startswith(h) for w in wanted)]
    return all(any(h.startswith(w) or w.startswith(h) for h in have) for w in wanted) and len(found) * 2 >= len(have)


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
    if is_basic(ingredient):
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
