"""Copie localement le catalogue des sources de recettes, sans IA. À relancer sans risque : le déjà importé est ignoré."""

import time

from django.core.management.base import BaseCommand

from apps.foods import services as foods
from apps.recipes import enrich, providers
from apps.recipes.models import Recipe, RecipeIngredient


MEAL_TYPES = {"Dessert": "dessert", "Breakfast": "breakfast", "Side": "side", "Starter": "starter"}


class Command(BaseCommand):
    help = "Importe le catalogue de recettes (TheMealDB par défaut)."

    def add_arguments(self, parser):
        parser.add_argument("--limit", type=int)
        parser.add_argument("--delay", type=float, default=0.25, help="Pause entre deux appels, par respect pour la source.")

    def handle(self, *args, limit=None, delay=0.25, **options):
        added = failed = 0
        for source in providers.active():
            known = set(Recipe.objects.filter(source=source.name).values_list("external_id", flat=True))
            for external_id in source.catalog_ids():
                if limit and added >= limit:
                    break
                if external_id in known:
                    continue
                try:
                    data = source.get(external_id)
                except providers.RecipeProviderError:
                    failed += 1
                    continue
                if data:
                    store(source.name, data)
                    added += 1
                if delay:
                    time.sleep(delay)
        self.stdout.write(f"{added} recette(s) importée(s), {failed} échec(s).")


def store(source: str, data: providers.RecipeData) -> Recipe:
    names = [i.name for i in data.ingredients]
    recipe = Recipe.objects.create(
        name=data.name[:200], servings=data.servings, minutes=data.minutes, steps=data.steps, image_url=data.image_url[:500], source=source,
        external_id=data.external_id, category=data.category[:40], area=data.area[:60], protein=enrich.protein_of(data.category, names),
        meal_type=MEAL_TYPES.get(data.category, "main"),
    )  # fmt: skip
    for i in data.ingredients:
        RecipeIngredient.objects.create(
            recipe=recipe, name=i.name[:120], quantity=i.quantity, unit=i.unit[:20], food=foods.food_for(i.name[:120])
        )
    return recipe
