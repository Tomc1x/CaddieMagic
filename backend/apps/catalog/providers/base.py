"""Contrat commun des sources de produits : un adaptateur par source, interchangeables.

`lookup` renvoie les données du produit, `None` si la source ne le connaît pas, et lève `ProviderError`
si la source est injoignable ou en erreur (la cascade passe alors à la suivante sans mémoriser d'échec).
"""

from dataclasses import dataclass, field
from decimal import Decimal
from typing import Protocol

USER_AGENT = "CaddieMagic/0.1 (self-hosted household app)"
TIMEOUT_SECONDS = 5.0


class ProviderError(Exception):
    """La source n'a pas pu répondre (réseau, quota, erreur serveur, réponse illisible)."""


@dataclass
class ProductData:
    barcode: str
    name: str
    source: str
    brand: str = ""
    quantity: Decimal = Decimal(1)
    unit: str = "pc"
    pack_count: int = 1
    kcal: Decimal | None = None
    fat: Decimal | None = None
    sugars: Decimal | None = None
    protein: Decimal | None = None
    salt: Decimal | None = None
    nutri_score: str = ""
    allergens: list[str] = field(default_factory=list)
    image_url: str = ""
    confidence: float = 0.8
    ready_meal: bool = False
    made_in: str = ""
    quantity_known: bool = True  # False : la source ne donne pas la quantité (valeur de repli, à vérifier)


class ProductProvider(Protocol):
    name: str

    def lookup(self, barcode: str) -> ProductData | None: ...
