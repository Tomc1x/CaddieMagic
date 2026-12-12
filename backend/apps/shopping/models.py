from django.conf import settings
from django.db import models
from django.db.models import Q


class ShoppingList(models.Model):
    """Une liste de courses partagée par le foyer, éventuellement associée à un magasin."""

    household = models.ForeignKey("accounts.Household", on_delete=models.CASCADE, related_name="lists")
    name = models.CharField(max_length=120)
    store = models.ForeignKey("stores.Store", null=True, blank=True, on_delete=models.SET_NULL, related_name="lists")
    archived = models.BooleanField(default=False)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-updated_at", "-id"]

    def __str__(self) -> str:
        return self.name


class ListItem(models.Model):
    """Un article : un produit connu (`product`) ou un texte libre (`label`). `label` garde le nom si le produit disparaît."""

    list = models.ForeignKey(ShoppingList, on_delete=models.CASCADE, related_name="items")
    product = models.ForeignKey("catalog.Product", null=True, blank=True, on_delete=models.SET_NULL, related_name="list_items")
    food = models.ForeignKey("foods.Food", null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    label = models.CharField(max_length=200, blank=True)
    quantity = models.DecimalField(max_digits=8, decimal_places=3, default=1)  # nombre de conditionnements (2 × 1 L)
    needed_amount = models.DecimalField(max_digits=10, decimal_places=3, null=True, blank=True)  # en g, ml ou pièces
    needed_kind = models.CharField(max_length=6, blank=True)  # mass · volume · piece
    needed_note = models.CharField(max_length=60, blank=True)  # le texte de la recette, quand il ne se mesure pas
    checked = models.BooleanField(default=False)
    added_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["id"]
        constraints = [
            models.CheckConstraint(condition=Q(quantity__gt=0), name="list_item_quantity_positive"),
            models.CheckConstraint(condition=~Q(label="") | Q(product__isnull=False), name="list_item_has_product_or_label"),
        ]

    def __str__(self) -> str:
        return f"{self.quantity} × {self.name}"

    @property
    def name(self) -> str:
        return self.product.name if self.product_id else self.label
