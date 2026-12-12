from functools import lru_cache

from django.conf import settings
from django.core.exceptions import ImproperlyConfigured

from .base import ProductProvider
from .openfacts import OpenFactsProvider
from .upcitemdb import UpcItemDbProvider

# Ajouter une source = écrire un adaptateur (voir base.py) et l'enregistrer ici ; l'ordre se règle dans PRODUCT_PROVIDERS.
_FACTORIES = {
    "openfoodfacts": lambda: OpenFactsProvider("openfoodfacts", "world.openfoodfacts.org"),
    "openproductsfacts": lambda: OpenFactsProvider("openproductsfacts", "world.openproductsfacts.org"),
    "openbeautyfacts": lambda: OpenFactsProvider("openbeautyfacts", "world.openbeautyfacts.org"),
    "upcitemdb": UpcItemDbProvider,
}


@lru_cache(maxsize=8)
def _build(names: tuple[str, ...]) -> list[ProductProvider]:
    unknown = [n for n in names if n not in _FACTORIES]
    if unknown:
        raise ImproperlyConfigured(f"Unknown product provider(s): {', '.join(unknown)}. Available: {', '.join(_FACTORIES)}")
    return [_FACTORIES[n]() for n in names]


def get_providers() -> list[ProductProvider]:
    """Les sources de produits, dans l'ordre de la cascade (réutilisées entre les requêtes : connexions HTTP persistantes)."""
    return _build(tuple(settings.PRODUCT_PROVIDERS))
