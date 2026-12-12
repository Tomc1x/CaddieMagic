from django.conf import settings
from django.db import models
from django.db.models import Q


class StockItem(models.Model):
    """Ce que le foyer a en réserve : un produit à un emplacement (frigo, placard…).

    Quantité en conditionnements, fractions comprises : 0,33 = un tiers du paquet (330 g d'une farine de 1 kg),
    2/3 = deux briques d'un lot de trois. L'API l'expose aussi en quantité réelle (g, ml ou pièces)."""

    household = models.ForeignKey("accounts.Household", on_delete=models.CASCADE, related_name="stock_items")
    product = models.ForeignKey("catalog.Product", on_delete=models.CASCADE, related_name="stock_items")
    quantity = models.DecimalField(max_digits=14, decimal_places=6, default=1)
    place = models.CharField(max_length=60, blank=True)
    expires_on = models.DateField(null=True, blank=True)
    min_quantity = models.DecimalField(max_digits=14, decimal_places=6, default=0)  # sous ce seuil : « stock bas »
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["place", "product__name", "id"]
        constraints = [
            models.UniqueConstraint(fields=["household", "product", "place"], name="one_stock_line_per_household_product_and_place"),
            models.CheckConstraint(condition=Q(quantity__gte=0), name="stock_quantity_not_negative"),
        ]

    def __str__(self) -> str:
        return f"{self.quantity} × {self.product} ({self.place or '—'})"


class Reason(models.TextChoices):
    ADDED = "added", "Added"
    USED = "used", "Used"
    ADJUST = "adjust", "Adjusted"
    FROM_LIST = "from_list", "From a shopping list"
    RECEIPT = "receipt", "From a receipt"


class StockMovement(models.Model):
    """Historique : permet de connaître la consommation réelle (utile aux suggestions de courses)."""

    item = models.ForeignKey(StockItem, on_delete=models.CASCADE, related_name="movements")
    delta = models.DecimalField(max_digits=14, decimal_places=6)
    reason = models.CharField(max_length=10, choices=Reason.choices)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-id"]

    def __str__(self) -> str:
        return f"{self.delta} ({self.reason})"
