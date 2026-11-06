"""Importe les aliments depuis la taxonomie d'Open Food Facts (licence ODbL). À relancer sans risque pour se mettre à jour."""

import json
from pathlib import Path

import httpx
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from apps.catalog.models import Product
from apps.foods import services
from apps.foods.models import Food
from apps.receipts.matching import normalize
from apps.recipes.models import RecipeIngredient
from apps.shopping.models import ListItem

URL = "https://static.openfoodfacts.org/data/taxonomies/ingredients.json"
TIMEOUT_SECONDS = 120.0
# Le vocabulaire de tous les jours, que la taxonomie nomme autrement.
EVERYDAY_NAMES = {"en:pasta": ["pâtes"]}


def _load(file: str | None) -> dict:
    if file:
        return json.loads(Path(file).read_text(encoding="utf-8"))
    try:
        res = httpx.get(
            URL, timeout=TIMEOUT_SECONDS, headers={"User-Agent": "CaddieMagic/0.1 (self-hosted household app)"}, follow_redirects=True
        )
        res.raise_for_status()
        return res.json()
    except (httpx.HTTPError, ValueError) as e:
        raise CommandError(f"Taxonomie indisponible : {e}") from e


def _title(text: str) -> str:
    text = text.strip()
    return text[:1].upper() + text[1:]


def _names(entry: dict) -> tuple[str, str, list[str]]:
    names = entry.get("name") or {}
    synonyms = entry.get("synonyms") or {}
    fr, en = _title(names.get("fr") or ""), _title(names.get("en") or "")
    return fr or en, en if fr else "", [s for lang in ("fr", "en") for s in synonyms.get(lang) or []]


class Command(BaseCommand):
    help = "Importe les aliments d'Open Food Facts, puis rattache les produits qui n'ont pas encore d'aliment."

    def add_arguments(self, parser):
        parser.add_argument("--file", help="Fichier ingredients.json local, au lieu de le télécharger.")
        parser.add_argument("--if-empty", action="store_true", dest="if_empty", help="Ne rien faire si des aliments existent déjà.")

    @transaction.atomic
    def handle(self, *args, file=None, if_empty=False, **options):
        if if_empty and Food.objects.exists():
            return
        data = _load(file)
        existing = {f.key: f for f in Food.objects.all()}
        by_taxonomy: dict[str, Food] = {}
        created = 0
        for taxonomy_id, entry in data.items():
            name, name_en, aliases = _names(entry)
            key = normalize(name)[:120]
            if not key:
                continue
            food = existing.get(key)
            if food is None:
                food = Food(name=name[:120], key=key)
                existing[key] = food
                created += 1
            elif food.taxonomy_id and food.taxonomy_id != taxonomy_id:
                continue  # deux entrées pour un même nom : la première fait foi
            food.taxonomy_id, food.name_en = taxonomy_id, name_en[:120] or food.name_en
            food.aliases = list(dict.fromkeys([*food.aliases, *aliases, *EVERYDAY_NAMES.get(taxonomy_id, [])]))
            services.refresh_search(food)
            food.save()
            by_taxonomy[taxonomy_id] = food
        for taxonomy_id, food in by_taxonomy.items():
            parents = (data[taxonomy_id].get("parents") or [])[:1]
            parent = by_taxonomy.get(parents[0]) if parents else None
            if parent and food.parent_id != parent.id:
                food.parent = parent
                food.save(update_fields=["parent"])
        attached = sum(1 for p in Product.objects.filter(food__isnull=True) if services.attach(p).food_id)
        for row in [*RecipeIngredient.objects.filter(food__isnull=True), *ListItem.objects.filter(food__isnull=True, product__isnull=True)]:
            found, certain = services.guess(row.name if isinstance(row, RecipeIngredient) else row.label)
            if certain:
                row.food = found
                row.save(update_fields=["food"])
        self.stdout.write(f"{created} aliment(s) ajouté(s), {attached} produit(s) rattaché(s).")
