"""Mettre un besoin sur une liste : un produit choisi, un aliment sans marque, ou un simple texte."""

from decimal import Decimal

from apps.foods.measures import BASE_UNIT, Amount, Packs, packs_for

from .models import ListItem, ShoppingList


def needed_of(item: ListItem) -> Amount | None:
    return Amount(item.needed_kind, item.needed_amount) if item.needed_amount is not None and item.needed_kind else None


def packs_of(item: ListItem, product=None) -> Packs:
    return packs_for(needed_of(item), product or item.product)


def _store(item: ListItem, amount: Amount | None) -> None:
    item.needed_amount = amount.value if amount else None
    item.needed_kind = amount.kind if amount else ""


def _added(current: Amount | None, extra: Amount | None) -> Amount | None:
    if current and extra and current.kind == extra.kind:
        return Amount(current.kind, current.value + extra.value)
    return extra or current


def _starting_quantity(amount: Amount | None, fallback: Decimal) -> Decimal:
    return amount.value if amount and amount.kind == "piece" else fallback


def add_need(
    lst: ShoppingList,
    *,
    name: str,
    food=None,
    product=None,
    amount: Amount | None = None,
    note: str = "",
    fallback: Decimal = Decimal(1),
    user=None,
) -> bool:
    """Ajoute ou cumule sur la ligne existante. Faux si un texte identique est déjà là : rien à ajouter."""
    if product is not None:
        item = lst.items.filter(product=product).first()
        if item is None:
            item = ListItem(list=lst, product=product, label=product.name, food=food or product.food, quantity=0, added_by=user)
        _store(item, _added(needed_of(item), amount))
        item.needed_note = note or item.needed_note
        item.quantity = Decimal(packs_of(item, product).count) if needed_of(item) else item.quantity + fallback
        item.save()
        return True
    if food is not None:
        item = lst.items.filter(food=food, product__isnull=True, checked=False).first()
        if item is None:
            item = ListItem(list=lst, food=food, label=food.label, quantity=_starting_quantity(amount, fallback), added_by=user)
            _store(item, amount)
            item.needed_note = note
            item.save()
            return True
        if amount is None:
            return False
        _store(item, _added(needed_of(item), amount))
        if amount.kind == "piece":
            item.quantity = item.needed_amount
        item.save()
        return True
    if lst.items.filter(label__iexact=name).exists():
        return False
    ListItem.objects.create(list=lst, label=name, quantity=_starting_quantity(amount, fallback), needed_note=note, added_by=user)
    return True


def base_unit(item: ListItem) -> str | None:
    return BASE_UNIT.get(item.needed_kind)
