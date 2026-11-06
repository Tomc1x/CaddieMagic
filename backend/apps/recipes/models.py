from django.db import models
from django.db.models import Q


class Utensil(models.Model):
    """Ustensile ou appareil. `owned` : le foyer le possède, et les recettes qui l'exigent restent réalisables."""

    name = models.CharField(max_length=80, unique=True)
    owned = models.BooleanField(default=False)

    class Meta:
        ordering = ["name"]

    def __str__(self) -> str:
        return self.name


class Recipe(models.Model):
    """Recette du foyer, personnelle ou copiée depuis une source externe (`source`, `external_id`)."""

    name = models.CharField(max_length=200)
    servings = models.PositiveSmallIntegerField(default=4)
    minutes = models.PositiveSmallIntegerField(null=True, blank=True)
    kcal = models.PositiveIntegerField(null=True, blank=True)
    steps = models.JSONField(default=list, blank=True)
    image_url = models.URLField(max_length=500, blank=True)
    source = models.CharField(max_length=40, default="manual")
    external_id = models.CharField(max_length=60, blank=True)
    utensils = models.ManyToManyField(Utensil, blank=True, related_name="recipes")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["name"]
        constraints = [
            models.UniqueConstraint(fields=["source", "external_id"], condition=~Q(external_id=""), name="one_copy_per_external_recipe"),
            models.CheckConstraint(condition=Q(servings__gt=0), name="recipe_servings_positive"),
        ]

    def __str__(self) -> str:
        return self.name


class RecipeIngredient(models.Model):
    recipe = models.ForeignKey(Recipe, on_delete=models.CASCADE, related_name="ingredients")
    name = models.CharField(max_length=120)
    quantity = models.DecimalField(max_digits=9, decimal_places=3, null=True, blank=True)  # pour `recipe.servings` personnes
    unit = models.CharField(max_length=20, blank=True)
    product = models.ForeignKey("catalog.Product", null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    food = models.ForeignKey("foods.Food", null=True, blank=True, on_delete=models.SET_NULL, related_name="+")

    class Meta:
        ordering = ["id"]

    def __str__(self) -> str:
        return self.name


class Meal(models.TextChoices):
    MORNING = "morning", "Morning"
    NOON = "noon", "Noon"
    EVENING = "evening", "Evening"


class MealSlot(models.Model):
    """Un repas du planning : une recette ou un texte libre, pour un nombre de personnes."""

    day = models.DateField()
    meal = models.CharField(max_length=10, choices=Meal.choices)
    recipe = models.ForeignKey(Recipe, null=True, blank=True, on_delete=models.SET_NULL, related_name="slots")
    label = models.CharField(max_length=200, blank=True)
    people = models.PositiveSmallIntegerField(default=2)
    leftovers = models.PositiveSmallIntegerField(default=0)  # portions supplémentaires à cuisiner pour un autre repas
    from_leftovers = models.BooleanField(default=False)  # déjà cuisiné : rien à acheter

    class Meta:
        ordering = ["day", "meal"]
        constraints = [
            models.UniqueConstraint(fields=["day", "meal"], name="one_meal_per_slot"),
            models.CheckConstraint(condition=Q(people__gt=0), name="meal_people_positive"),
        ]

    def __str__(self) -> str:
        return f"{self.day} {self.meal}"

    @property
    def name(self) -> str:
        return self.recipe.name if self.recipe_id else self.label
