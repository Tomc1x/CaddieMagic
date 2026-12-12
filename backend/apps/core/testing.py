"""Aides pour les tests : le foyer de référence des fixtures, et ce qui lui appartient."""

from apps.accounts.models import Household


def home() -> Household:
    """Le foyer créé par la fixture `household` (le premier de la base de test)."""
    return Household.objects.order_by("id").first()


def make_store(household: Household | None = None, *, favorite: bool = False, **fields):
    """Un magasin de la base commune, déjà dans « mes magasins » du foyer."""
    from apps.stores.models import HouseholdStore, Store

    store = Store.objects.create(**fields)
    household = household or home()
    if household is not None:  # certains tests n'ont aucun foyer : le magasin reste alors seulement dans la base commune
        HouseholdStore.objects.create(household=household, store=store, favorite=favorite)
    return store
