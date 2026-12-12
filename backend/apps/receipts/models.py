from django.conf import settings
from django.db import models
from django.db.models import Q


class Status(models.TextChoices):
    DRAFT = "draft", "Draft"
    CONFIRMED = "confirmed", "Confirmed"


class Receipt(models.Model):
    """Ticket de fin de courses. La photo n'est pas conservée : seul son texte l'est, pour revoir ce qui a été lu."""

    household = models.ForeignKey("accounts.Household", on_delete=models.CASCADE, related_name="receipts")
    list = models.ForeignKey("shopping.ShoppingList", null=True, blank=True, on_delete=models.SET_NULL, related_name="receipts")
    store = models.ForeignKey("stores.Store", null=True, blank=True, on_delete=models.SET_NULL, related_name="receipts")
    purchased_on = models.DateField()
    total = models.DecimalField(max_digits=8, decimal_places=2, null=True, blank=True)  # total imprimé sur le ticket
    amount = models.DecimalField(max_digits=8, decimal_places=2, default=0)  # somme des lignes, fixée à la validation
    raw_text = models.TextField(blank=True)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.DRAFT)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    created_at = models.DateTimeField(auto_now_add=True)
    confirmed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-purchased_on", "-id"]
        indexes = [models.Index(fields=["status", "purchased_on"])]

    def __str__(self) -> str:
        return f"{self.purchased_on} — {self.amount}"


class Decision(models.TextChoices):
    PENDING = "pending", "Pending"
    ACCEPTED = "accepted", "Accepted"  # acheté et suivi : va au stock (ou coche l'article de la liste)
    SECONDARY = "secondary", "Secondary"  # compte dans les dépenses, n'entre pas au stock


class ReceiptLine(models.Model):
    receipt = models.ForeignKey(Receipt, on_delete=models.CASCADE, related_name="lines")
    raw = models.CharField(max_length=300, blank=True)
    label = models.CharField(max_length=200)
    quantity = models.DecimalField(max_digits=8, decimal_places=3, default=1)
    price = models.DecimalField(max_digits=8, decimal_places=2)  # montant de la ligne, pas le prix unitaire
    product = models.ForeignKey("catalog.Product", null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    list_item = models.ForeignKey("shopping.ListItem", null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    decision = models.CharField(max_length=10, choices=Decision.choices, default=Decision.PENDING)

    class Meta:
        ordering = ["id"]
        constraints = [
            models.CheckConstraint(condition=Q(quantity__gt=0), name="receipt_line_quantity_positive"),
            models.CheckConstraint(condition=Q(price__gte=0), name="receipt_line_price_not_negative"),
        ]

    def __str__(self) -> str:
        return f"{self.label}: {self.price}"


class ReceiptAlias(models.Model):
    """Mémoire des tickets : tel libellé normalisé désigne tel produit, pour ne plus le demander la fois suivante."""

    household = models.ForeignKey("accounts.Household", on_delete=models.CASCADE, related_name="receipt_aliases")
    text = models.CharField(max_length=200)
    product = models.ForeignKey("catalog.Product", on_delete=models.CASCADE, related_name="+")
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["household", "text"], name="one_alias_per_household_and_text")]

    def __str__(self) -> str:
        return f"{self.text} → {self.product}"
