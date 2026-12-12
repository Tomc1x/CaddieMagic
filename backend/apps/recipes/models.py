from django.conf import settings
from django.db import models
from django.db.models import Q
from django.utils import translation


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
    category = models.CharField(max_length=40, blank=True)
    area = models.CharField(max_length=60, blank=True)
    meal_type = models.CharField(max_length=10, default="main")  # main, side, starter, dessert, breakfast, drink
    protein = models.CharField(max_length=12, default="vegetarian")  # red_meat, poultry, fish, legume, egg, vegetarian
    fast_food = models.BooleanField(default=False)
    kcal_estimated = models.BooleanField(default=False)  # calories estimées, pas mesurées
    name_fr = models.CharField(max_length=200, blank=True)
    steps_fr = models.JSONField(default=list, blank=True)
    enriched_model = models.CharField(max_length=60, blank=True)  # enregistré : le modèle n'est jamais rappelé
    enriched_at = models.DateTimeField(null=True, blank=True)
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

    @property
    def french(self) -> bool:
        return (translation.get_language() or "en").startswith("fr") and bool(self.name_fr)

    @property
    def label(self) -> str:
        return self.name_fr if self.french else self.name

    @property
    def steps_label(self) -> list[str]:
        return self.steps_fr if self.french else self.steps


class RecipeIngredient(models.Model):
    recipe = models.ForeignKey(Recipe, on_delete=models.CASCADE, related_name="ingredients")
    name = models.CharField(max_length=120)
    quantity = models.DecimalField(max_digits=9, decimal_places=3, null=True, blank=True)  # pour `recipe.servings` personnes
    unit = models.CharField(max_length=20, blank=True)
    raw_measure = models.CharField(max_length=60, blank=True)  # la mesure d'origine (« 1 cup »), avant conversion
    product = models.ForeignKey("catalog.Product", null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    food = models.ForeignKey("foods.Food", null=True, blank=True, on_delete=models.SET_NULL, related_name="+")

    class Meta:
        ordering = ["id"]

    def __str__(self) -> str:
        return self.name


class RecipeVote(models.Model):
    """J'aime ou je n'aime pas : les étiquettes des plats notés dessinent le profil du foyer."""

    recipe = models.ForeignKey(Recipe, on_delete=models.CASCADE, related_name="votes")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="+")
    value = models.SmallIntegerField()  # 1 ou -1
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["recipe", "user"], name="one_vote_per_user_per_recipe")]

    def __str__(self) -> str:
        return f"{self.recipe}: {self.value}"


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
