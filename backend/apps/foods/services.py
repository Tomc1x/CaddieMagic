"""Reconnaître l'aliment derrière un nom de produit, d'ingrédient ou d'article de liste."""

from dataclasses import dataclass
from datetime import date
from decimal import Decimal

from django.db import transaction
from django.db.models import Q

from apps.catalog.models import Product
from apps.receipts.matching import normalize, similarity, tokens

from . import measures
from .measures import Amount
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
    # Le mot exact d'abord : « pâtes » est un autre aliment que « pâte ».
    for term in dict.fromkeys((key, singular(key))):
        exact = Food.objects.filter(Q(key=term) | Q(search__contains=f"|{term}|")).first()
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
    keep.substitutes.add(*drop.substitutes.exclude(id=keep.id))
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


def purchases() -> dict[int, date]:
    """Dernier achat connu par produit : entrées au stock et tickets validés."""
    from apps.inventory.models import Reason, StockMovement
    from apps.receipts.models import ReceiptLine, Status

    last: dict[int, date] = {}
    moves = StockMovement.objects.filter(reason__in=[Reason.ADDED, Reason.FROM_LIST, Reason.RECEIPT], delta__gt=0).values_list(
        "item__product_id", "created_at"
    )
    for product_id, when in moves:
        day = when.date()
        last[product_id] = max(day, last.get(product_id, day))
    lines = ReceiptLine.objects.filter(receipt__status=Status.CONFIRMED, product__isnull=False, decision="accepted")
    for product_id, day in lines.values_list("product_id", "receipt__purchased_on"):
        last[product_id] = max(day, last.get(product_id, day))
    return last


def bought(food: Food) -> list[Product]:
    """Les produits de cet aliment déjà achetés, même épuisés, du plus récent au plus ancien."""
    from apps.recipes.menus import acceptable, country

    known = purchases()
    home = country()
    products = [p for p in Product.objects.filter(Q(food=food) | Q(food__parent=food), id__in=known) if acceptable(p, home)]
    return sorted(products, key=lambda p: (known[p.id], p.id), reverse=True)


@dataclass
class Level:
    """Ce qu'il y a à la maison pour un aliment, toutes marques confondues."""

    food: Food
    amount: Amount | None
    products: int
    low: bool
    to_buy: Amount | None  # de quoi revenir au seuil


def _quantities() -> dict[int, tuple[dict[str, Decimal], set[int]]]:
    from apps.inventory.models import StockItem

    totals: dict[int, tuple[dict[str, Decimal], set[int]]] = {}
    for item in StockItem.objects.filter(quantity__gt=0, product__food__isnull=False).select_related("product"):
        size = measures.size_of(item.product)
        if size is None:
            continue
        kinds, products = totals.setdefault(item.product.food_id, ({}, set()))
        kinds[size.kind] = kinds.get(size.kind, Decimal(0)) + item.quantity * size.value
        products.add(item.product_id)
    return totals


def levels() -> list[Level]:
    totals = _quantities()
    foods = Food.objects.filter(Q(id__in=totals) | Q(min_amount__isnull=False))
    out = []
    for food in foods:
        kinds, products = totals.get(food.id, ({}, set()))
        kind = food.min_kind or next(iter(kinds), "mass")
        value = kinds.get(kind, Decimal(0))
        low = food.min_amount is not None and value <= food.min_amount
        short = food.min_amount - value if low and food.min_amount > value else food.min_amount if low else None
        out.append(Level(food, Amount(kind, value), len(products), low, Amount(kind, short) if short else None))
    return out


def level_of(food: Food) -> Level:
    return next((x for x in levels() if x.food.id == food.id), Level(food, None, 0, False, None))
