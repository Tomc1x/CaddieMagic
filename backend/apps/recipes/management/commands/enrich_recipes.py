"""Traduit et étiquette les recettes qui ne l'ont pas encore été. Une recette traitée n'est plus jamais envoyée au modèle."""

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError

from apps.assistant import llm
from apps.recipes import enrich
from apps.recipes.models import Recipe


class Command(BaseCommand):
    help = "Traduit et étiquette les recettes avec le LLM configuré (LLM_API_KEY dans backend/.env)."

    def add_arguments(self, parser):
        parser.add_argument("--limit", type=int, help="Nombre maximum de recettes à traiter.")

    def handle(self, *args, limit=None, **options):
        model = llm.provider()
        if model is None:
            raise CommandError("Aucun modèle configuré : renseignez LLM_API_KEY dans backend/.env.")
        todo = Recipe.objects.filter(enriched_at__isnull=True).prefetch_related("ingredients").order_by("id")
        rows = list(todo[:limit] if limit else todo)
        done = failed = 0
        for recipe in rows:
            try:
                ok = enrich.enrich(recipe, model)
            except llm.LlmAuthError as e:
                raise CommandError(f"Clé refusée ({e}) : vérifiez LLM_API_KEY dans backend/.env. Arrêt, pour ne pas insister.") from e
            done += ok
            failed += not ok
        usage = getattr(model, "usage", llm.Usage())
        cost = usage.input / 1_000_000 * settings.LLM_PRICE_INPUT + usage.output / 1_000_000 * settings.LLM_PRICE_OUTPUT
        self.stdout.write(f"{done} recette(s) traitée(s), {failed} échec(s).")
        self.stdout.write(f"{usage.input} tokens en entrée, {usage.output} en sortie, soit environ {cost:.4f} €.")
