"""Recettes françaises du quotidien, livrées avec l'application (pâtes crème-lardons, carbonara, crêpes…).

Communes à tous les foyers, sans IA ni réseau. À relancer sans risque : une recette déjà présente est ignorée.
"""

import json
from decimal import Decimal
from pathlib import Path

from django.core.management.base import BaseCommand
from django.db import transaction

from apps.foods import services as foods
from apps.recipes import enrich
from apps.recipes.models import Recipe, RecipeIngredient

DATA = Path(__file__).resolve().parents[2] / "data" / "maison.json"
SOURCE = "caddiemagic"


def load() -> int:
    added = 0
    known = set(Recipe.objects.filter(source=SOURCE).values_list("external_id", flat=True))
    for data in json.loads(DATA.read_text(encoding="utf-8")):
        if data["id"] in known:
            continue
        names = [i["name"] for i in data["ingredients"]]
        with transaction.atomic():
            recipe = Recipe.objects.create(
                name=data["name"], name_fr=data["name"], steps=data["steps"], steps_fr=data["steps"], servings=data["servings"],
                minutes=data["minutes"], source=SOURCE, external_id=data["id"], category=data["category"], area="French",
                meal_type=data["meal_type"], protein=enrich.protein_of(data["category"], names),
            )  # fmt: skip
            for i in data["ingredients"]:
                quantity = None if i["quantity"] is None else Decimal(str(i["quantity"]))
                RecipeIngredient.objects.create(
                    recipe=recipe, name=i["name"], quantity=quantity, unit=i["unit"], food=foods.food_for(i["name"])
                )
        added += 1
    return added


class Command(BaseCommand):
    help = "Ajoute les recettes françaises du quotidien livrées avec l'application."

    def handle(self, *args, **options):
        self.stdout.write(f"{load()} recette(s) maison ajoutée(s).")
