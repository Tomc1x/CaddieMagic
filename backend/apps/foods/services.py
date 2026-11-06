"""Reconnaître l'aliment derrière un nom de produit, d'ingrédient ou d'article de liste."""

from django.db import transaction
from django.db.models import Q

from apps.catalog.models import Product
from apps.receipts.matching import normalize, similarity, tokens

from .models import Food

CERTAIN = 0.8  # au-dessus : on rattache sans rien demander
POSSIBLE = 0.55  # au-dessus : proposé parmi les choix quand on doute
SCAN_LIMIT = 300


def _singular(word: str) -> str:
    if len(word) > 4 and word.endswith("oes"):
        return word[:-2]  # tomatoes
    return word[:-1] if len(word) > 3 and word.endswith("s") else word


def singular(key: str) -> str:
    return " ".join(_singular(w) for w in key.split())


def refresh_search(food: Food) -> None:
    terms = [food.name, food.name_en, *food.aliases]
    normalized = [k for k in (normalize(t) for t in terms) if k]
    keys = dict.fromkeys([*normalized, *(singular(k) for k in normalized)])
    food.search = "|" + "|".join(keys) + "|"


def create_food(name: str, *, aliases: list[str] | None = None, name_en: str = "", **fields) -> Food:
    food = Food(
        name=name.strip()[:120], name_en=name_en, key=normalize(name)[:120] or name.strip().lower()[:120], aliases=aliases or [], **fields
    )
    refresh_search(food)
    food.save()
    return food


def _terms(food: Food) -> list[str]:
    return [t for t in food.search.split("|") if t]


def _score(text: str, food: Food) -> float:
    return max((similarity(text, term) for term in _terms(food)), default=0.0)


def _ranked(text: str) -> list[tuple[float, Food]]:
    words = tokens(text)
    if not words:
        return []
    query = Q()
    for word in words:
        query |= Q(search__contains=f"|{word}") | Q(search__contains=f" {word}")
    found = [(_score(text, f), f) for f in Food.objects.filter(query)[:SCAN_LIMIT]]
    # À score égal, le nom le plus précis : « Beurre doux » avant « Beurre ».
    return sorted(found, key=lambda x: (-x[0], -len(x[1].key), x[1].key))


def guess(text: str) -> tuple[Food | None, bool]:
    """L'aliment sûr pour ce texte, sinon `(None, False)` : on ne devine pas au hasard."""
    key = normalize(text)
    if not key:
        return None, False
    exact = Food.objects.filter(Q(key=key) | Q(search__contains=f"|{key}|") | Q(search__contains=f"|{singular(key)}|")).first()
    if exact:
        return exact, True
    ranked = _ranked(text)
    if ranked and ranked[0][0] >= CERTAIN:
        return ranked[0][1], True
    return None, False


def candidates(text: str, limit: int = 5) -> list[Food]:
    return [f for score, f in _ranked(text)[:limit] if score >= POSSIBLE]


def food_for(name: str) -> Food:
    """Pour un ingrédient ou un article : l'aliment connu, sinon on le crée. Il n'y a pas de doute à lever ici."""
    return guess(name)[0] or create_food(name)


def attach(product: Product) -> Product:
    """Rattache un produit à son aliment s'il est sûr. Un choix de l'utilisateur n'est jamais écrasé."""
    if product.food_id:
        return product
    food, certain = guess(product.name)
    if certain:
        product.food, product.food_certain = food, True
        product.save(update_fields=["food", "food_certain"])
    return product


def choose(product: Product, food: Food) -> Product:
    """L'utilisateur tranche : ce nom désignera désormais cet aliment."""
    product.food, product.food_certain = food, True
    product.save(update_fields=["food", "food_certain"])
    key = normalize(product.name)
    if key and f"|{key}|" not in food.search:
        food.aliases = [*food.aliases, product.name]
        refresh_search(food)
        food.save(update_fields=["aliases", "search"])
    return product


@transaction.atomic
def merge_foods(drop: Food, keep: Food) -> Food:
    from apps.recipes.models import RecipeIngredient
    from apps.shopping.models import ListItem

    for model in (Product, RecipeIngredient, ListItem):
        model.objects.filter(food=drop).update(food=keep)
    Food.objects.filter(parent=drop).update(parent=keep)
    keep.aliases = list(dict.fromkeys([*keep.aliases, drop.name, *drop.aliases]))
    drop_id = drop.id
    drop.delete()
    refresh_search(keep)
    keep.save()
    Food.objects.filter(id=drop_id).delete()
    return keep


@transaction.atomic
def merge_products(drop: Product, keep: Product) -> Product:
    """Deux fiches pour le même article : tout rejoint celle qu'on garde, sans perdre ni stock ni historique."""
    from apps.catalog.models import PriceReading
    from apps.inventory.models import StockItem
    from apps.receipts.models import ReceiptAlias, ReceiptLine
    from apps.recipes.models import RecipeIngredient
    from apps.shopping.models import ListItem
    from apps.stores.models import ProductAisle

    for line in StockItem.objects.filter(product=drop):
        target = StockItem.objects.filter(product=keep, place=line.place).first()
        if target is None:
            line.product = keep
            line.save(update_fields=["product"])
            continue
        target.quantity += line.quantity
        if line.expires_on and (target.expires_on is None or line.expires_on < target.expires_on):
            target.expires_on = line.expires_on
        target.save()
        line.movements.update(item=target)
        line.delete()
    for item in ListItem.objects.filter(product=drop):
        target = ListItem.objects.filter(list=item.list, product=keep).first()
        if target is None:
            item.product = keep
            item.save(update_fields=["product"])
        else:
            target.quantity += item.quantity
            target.save(update_fields=["quantity"])
            item.delete()
    for link in ProductAisle.objects.filter(product=drop):
        if ProductAisle.objects.filter(product=keep, store=link.store).exists():
            link.delete()
        else:
            link.product = keep
            link.save(update_fields=["product"])
    for model in (PriceReading, RecipeIngredient, ReceiptLine, ReceiptAlias):
        model.objects.filter(product=drop).update(product=keep)
    if drop.food_id and not keep.food_id:
        keep.food, keep.food_certain = drop.food, drop.food_certain
        keep.save(update_fields=["food", "food_certain"])
    if drop.barcode and not keep.barcode:
        code, drop.barcode = drop.barcode, None
        drop.save(update_fields=["barcode"])
        keep.barcode = code
        keep.save(update_fields=["barcode"])
    drop.delete()
    return keep
