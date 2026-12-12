from django.db import models
from django.utils import translation


class Food(models.Model):
    """Un aliment (« Beurre »), entre l'ingrédient d'une recette et les produits précis (« Président 250 g »)."""

    name = models.CharField(max_length=120)
    name_en = models.CharField(max_length=120, blank=True)
    key = models.CharField(max_length=120, unique=True)  # nom normalisé : pas deux aliments de même nom
    aliases = models.JSONField(default=list, blank=True)
    search = models.TextField(default="|", blank=True)  # tous les noms normalisés : |beurre|butter|
    taxonomy_id = models.CharField(max_length=160, null=True, blank=True, unique=True)  # en:butter (Open Food Facts)
    parent = models.ForeignKey("self", null=True, blank=True, on_delete=models.SET_NULL, related_name="children")
    staple = models.BooleanField(default=False)  # basique : toujours à la maison, jamais demandé en courses
    substitutes = models.ManyToManyField("self", blank=True)  # déclarés à la main, jamais utilisés automatiquement
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["name"]

    def __str__(self) -> str:
        return self.name

    @property
    def label(self) -> str:
        english = (translation.get_language() or "en").startswith("en")
        return self.name_en if english and self.name_en else self.name


class FoodSetting(models.Model):
    """Ce qu'un foyer décide pour un aliment : l'exclure des menus, ou être prévenu sous un seuil."""

    household = models.ForeignKey("accounts.Household", on_delete=models.CASCADE, related_name="food_settings")
    food = models.ForeignKey(Food, on_delete=models.CASCADE, related_name="settings")
    avoid = models.BooleanField(default=False)  # exclu des menus : allergie, dégoût
    min_amount = models.DecimalField(max_digits=10, decimal_places=3, null=True, blank=True)  # seuil d'alerte, en g, ml ou pièces
    min_kind = models.CharField(max_length=6, blank=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["household", "food"], name="one_setting_per_household_and_food")]

    def __str__(self) -> str:
        return f"{self.household} · {self.food}"
