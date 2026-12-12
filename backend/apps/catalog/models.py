from datetime import date
from decimal import Decimal

from django.conf import settings
from django.db import models
from django.db.models import Q

from . import units


class Unit(models.TextChoices):
    G = "g", "g"
    KG = "kg", "kg"
    ML = "ml", "ml"
    L = "L", "L"
    PC = "pc", "pc"


class NutriScore(models.TextChoices):
    NONE = "", "—"
    A = "A", "A"
    B = "B", "B"
    C = "C", "C"
    D = "D", "D"
    E = "E", "E"


class Product(models.Model):
    """Fiche produit. Valeurs nutritionnelles pour 100 g / 100 ml."""

    barcode = models.CharField(max_length=14, unique=True, null=True, blank=True)  # NULL (pas "") : plusieurs produits sans code
    name = models.CharField(max_length=200)
    brand = models.CharField(max_length=120, blank=True)
    quantity = models.DecimalField(max_digits=10, decimal_places=3)  # conditionnement : 500 (g), 1 (L), 6 (pc)…
    unit = models.CharField(max_length=2, choices=Unit.choices)
    pack_count = models.PositiveSmallIntegerField(default=1)  # lot de 3 briques : 3 portions de quantity / 3
    bulk = models.BooleanField(default=False)  # vrac ou sans emballage : au stock, on suit le poids ou le nombre de pièces
    kcal = models.DecimalField(max_digits=7, decimal_places=1, null=True, blank=True)
    fat = models.DecimalField(max_digits=6, decimal_places=2, null=True, blank=True)
    sugars = models.DecimalField(max_digits=6, decimal_places=2, null=True, blank=True)
    protein = models.DecimalField(max_digits=6, decimal_places=2, null=True, blank=True)
    salt = models.DecimalField(max_digits=6, decimal_places=2, null=True, blank=True)
    nutri_score = models.CharField(max_length=1, choices=NutriScore.choices, blank=True, default="")
    allergens = models.JSONField(default=list, blank=True)
    image_url = models.CharField(max_length=500, blank=True)  # adresse externe ou photo envoyée (/media/…)
    source = models.CharField(max_length=40, default="manual")  # openfoodfacts, upcitemdb, manual…
    ready_meal = models.BooleanField(default=False)  # plat tout prêt : évité, sauf fabriqué dans le pays du foyer
    made_in = models.CharField(max_length=120, blank=True)  # lieu de fabrication, s'il est connu
    food = models.ForeignKey("foods.Food", null=True, blank=True, on_delete=models.SET_NULL, related_name="products")
    food_certain = models.BooleanField(default=False)  # sinon, on demandera à l'utilisateur
    confidence = models.FloatField(default=1.0)  # 1.0 = saisi ou corrigé par l'utilisateur
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["name"]
        constraints = [models.CheckConstraint(condition=Q(quantity__gt=0), name="product_quantity_positive")]

    def __str__(self) -> str:
        return f"{self.name} ({self.brand})" if self.brand else self.name

    def unit_price(self, price: Decimal) -> tuple[Decimal, str]:
        return units.unit_price(price, self.quantity, self.unit)


class PriceSource(models.TextChoices):
    MANUAL = "manual", "Manual"
    SHELF = "shelf", "Shelf"
    RECEIPT = "receipt", "Receipt"


class PriceReading(models.Model):
    """Un prix relevé pour un produit, dans un magasin, à une date."""

    product = models.ForeignKey(Product, on_delete=models.CASCADE, related_name="prices")
    store = models.ForeignKey("stores.Store", on_delete=models.CASCADE, related_name="prices")
    price = models.DecimalField(max_digits=8, decimal_places=2)
    observed_on = models.DateField(default=date.today)
    source = models.CharField(max_length=10, choices=PriceSource.choices, default=PriceSource.MANUAL)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["observed_on", "id"]
        constraints = [models.CheckConstraint(condition=Q(price__gt=0), name="price_positive")]
        indexes = [models.Index(fields=["product", "store", "observed_on"])]

    def __str__(self) -> str:
        return f"{self.product} @ {self.store}: {self.price}"
