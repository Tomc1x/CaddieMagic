"""Règles des rayons : rayons par défaut, ordre, association produit ↔ rayon."""

from django.db import transaction

from .models import Aisle, Store

DEFAULT_AISLES = {
    "en": ["Fruit & veg", "Bakery", "Dairy", "Meat & fish", "Pantry", "Frozen", "Drinks", "Household"],
    "fr": ["Fruits et légumes", "Boulangerie", "Crèmerie", "Viandes et poissons", "Épicerie", "Surgelés", "Boissons", "Entretien"],
}


def seed_default_aisles(store: Store, language: str) -> None:
    names = DEFAULT_AISLES.get(language, DEFAULT_AISLES["en"])
    Aisle.objects.bulk_create([Aisle(store=store, name=n, position=i + 1) for i, n in enumerate(names)])


@transaction.atomic
def reorder(store: Store, ids: list[int]) -> bool:
    """Applique le nouvel ordre. Renvoie False si la liste n'est pas exactement celle des rayons du magasin."""
    current = set(store.aisles.values_list("id", flat=True))
    if len(ids) != len(set(ids)) or set(ids) != current:
        return False
    for position, aisle_id in enumerate(ids, start=1):
        Aisle.objects.filter(id=aisle_id).update(position=position)
    return True
