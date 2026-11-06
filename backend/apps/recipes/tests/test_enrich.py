import json
from decimal import Decimal
from io import StringIO

import httpx
import pytest
from django.core.management import call_command

from apps.assistant import llm
from apps.foods import services as foods
from apps.recipes import enrich, providers
from apps.recipes.models import Recipe, RecipeIngredient
from config import envfile

pytestmark = pytest.mark.django_db

ANSWER = {
    "name": "Poulet au curry",
    "steps": ["Couper le poulet.", "Laisser mijoter."],
    "ingredients": [{"i": 0, "name": "Poulet", "quantity": 500, "unit": "g"}, {"i": 1, "name": "Ail", "quantity": 2, "unit": "pc"}],
    "meal_type": "main",
    "protein": "poultry",
    "fast_food": False,
    "kcal_per_serving": 450,
    "servings": 4,
    "minutes": 40,
}


class Fake:
    calls = 0
    answer = json.dumps(ANSWER)

    def __init__(self):
        self.usage = llm.Usage()

    def complete(self, prompt: str) -> str:
        type(self).calls += 1
        self.usage.add(100, 50)
        return type(self).answer


@pytest.fixture
def model(settings, monkeypatch):
    settings.LLM_PROVIDER = "fake"
    monkeypatch.setitem(llm.PROVIDERS, "fake", Fake)
    Fake.calls = 0
    Fake.answer = json.dumps(ANSWER)
    return Fake


def recipe(name="Chicken curry", **over):
    r = Recipe.objects.create(name=name, steps=["Cut the chicken.", "Simmer."], source="themealdb", external_id="1", **over)
    RecipeIngredient.objects.create(recipe=r, name="Chicken", quantity=Decimal("1"), unit="lb")
    RecipeIngredient.objects.create(recipe=r, name="Garlic", quantity=Decimal("2"), unit="cloves chopped")
    return r


class TestEnvFile:
    def test_reads_values_comments_and_quotes(self):
        assert envfile.parse('# note\nA=1\n\nexport B = "deux"\nC=\nD=a=b\n') == {"A": "1", "B": "deux", "C": "", "D": "a=b"}

    def test_the_real_environment_wins(self, tmp_path, monkeypatch):
        path = tmp_path / ".env"
        path.write_text("CM_TEST_A=file\nCM_TEST_B=file\n", encoding="utf-8")
        monkeypatch.setenv("CM_TEST_A", "real")
        monkeypatch.delenv("CM_TEST_B", raising=False)
        envfile.load(path)
        import os

        assert os.environ["CM_TEST_A"] == "real" and os.environ.pop("CM_TEST_B") == "file"

    def test_a_missing_file_is_fine(self, tmp_path):
        envfile.load(tmp_path / "nope")


class TestOpenAiCompatible:
    def client(self, handler):
        return httpx.Client(transport=httpx.MockTransport(handler))

    def test_sends_the_key_and_counts_tokens(self, settings):
        settings.LLM_API_URL, settings.LLM_API_KEY, settings.LLM_MODEL = "https://x/v1", "secret", "gpt-oss-20b"
        settings.LLM_REASONING_EFFORT = "low"
        seen = {}

        def handler(request):
            seen.update(url=str(request.url), auth=request.headers["authorization"], body=json.loads(request.content))
            return httpx.Response(200, json={"choices": [{"message": {"content": "bonjour"}}], "usage": {"prompt_tokens": 10, "completion_tokens": 5}})

        model = llm.OpenAiCompatible(self.client(handler))
        assert model.complete("salut") == "bonjour"
        assert seen["url"] == "https://x/v1/chat/completions" and seen["auth"] == "Bearer secret"
        assert seen["body"]["model"] == "gpt-oss-20b" and seen["body"]["reasoning_effort"] == "low"
        assert (model.usage.input, model.usage.output) == (10, 5)

    def test_errors_become_llm_errors(self, settings):
        settings.LLM_API_KEY = "secret"
        model = llm.OpenAiCompatible(self.client(lambda r: httpx.Response(429, json={})))
        with pytest.raises(llm.LlmError):
            model.complete("x")

    def test_a_malformed_answer_is_an_error(self, settings):
        settings.LLM_API_KEY = "secret"
        model = llm.OpenAiCompatible(self.client(lambda r: httpx.Response(200, json={"nope": 1})))
        with pytest.raises(llm.LlmError):
            model.complete("x")

    @pytest.mark.parametrize("status", [401, 403])
    def test_a_refused_key_is_its_own_error(self, settings, status):
        settings.LLM_API_KEY = "secret"
        model = llm.OpenAiCompatible(self.client(lambda r: httpx.Response(status, json={})))
        with pytest.raises(llm.LlmAuthError):
            model.complete("x")

    def test_the_status_helps_without_revealing_the_key(self, settings):
        settings.LLM_API_KEY = "secret"
        model = llm.OpenAiCompatible(self.client(lambda r: httpx.Response(429, json={})))
        with pytest.raises(llm.LlmError, match="429") as e:
            model.complete("x")
        assert "secret" not in str(e.value)

    def test_without_a_key_there_is_no_provider(self, settings):
        settings.LLM_PROVIDER, settings.LLM_API_KEY = "openai", ""
        assert llm.provider() is None

    def test_with_a_key_it_is_available(self, settings):
        settings.LLM_PROVIDER, settings.LLM_API_KEY = "openai", "secret"
        assert isinstance(llm.provider(), llm.OpenAiCompatible)

    def test_the_key_never_reaches_the_integrations_page(self, admin, settings):
        settings.LLM_PROVIDER, settings.LLM_API_KEY = "openai", "super-secret"
        assert "super-secret" not in admin.get_json("/integrations").content.decode()


class TestEnrich:
    def test_stores_the_translation_and_the_labels(self, model):
        r = recipe()
        assert enrich.enrich(r, model()) is True
        r.refresh_from_db()
        assert (r.name_fr, r.steps_fr, r.meal_type, r.protein, r.fast_food) == ("Poulet au curry", ANSWER["steps"], "main", "poultry", False)
        assert (r.kcal, r.kcal_estimated, r.minutes, r.servings) == (450, True, 40, 4)
        assert r.enriched_model and r.enriched_at
        assert r.name == "Chicken curry"  # l'original reste

    def test_normalises_the_quantities_and_keeps_the_original(self, model):
        r = recipe()
        enrich.enrich(r, model())
        first, second = r.ingredients.order_by("id")
        assert (first.quantity, first.unit, first.raw_measure) == (Decimal("500"), "g", "1 lb")
        assert (second.quantity, second.unit, second.raw_measure) == (Decimal("2"), "", "2 cloves chopped")

    def test_links_the_french_name_to_its_food(self, model):
        f = foods.create_food("Poulet")
        r = recipe()
        enrich.enrich(r, model())
        assert r.ingredients.order_by("id").first().food == f

    def test_a_kcal_entered_by_hand_is_not_replaced(self, model):
        r = recipe(kcal=700)
        enrich.enrich(r, model())
        r.refresh_from_db()
        assert (r.kcal, r.kcal_estimated) == (700, False)

    @pytest.mark.parametrize(
        "answer",
        [
            "pas du json",
            "[]",
            json.dumps({**ANSWER, "name": ""}),
            json.dumps({**ANSWER, "protein": "unicorn"}),
            json.dumps({**ANSWER, "meal_type": "brunch"}),
            json.dumps({**ANSWER, "steps": "pas une liste"}),
            json.dumps({**ANSWER, "kcal_per_serving": 99999}),
        ],
    )
    def test_refuses_an_unusable_answer_without_touching_the_recipe(self, model, answer):
        model.answer = answer
        r = recipe()
        assert enrich.enrich(r, model()) is False
        r.refresh_from_db()
        assert r.enriched_at is None and r.name_fr == ""

    def test_accepts_json_inside_a_code_fence(self, model):
        model.answer = "```json\n" + json.dumps(ANSWER) + "\n```"
        assert enrich.enrich(recipe(), model()) is True

    def test_ignores_quantities_it_cannot_trust(self, model):
        model.answer = json.dumps({**ANSWER, "ingredients": [{"i": 0, "name": "Poulet", "quantity": -3, "unit": "g"}, {"i": 9, "name": "X", "quantity": 1, "unit": "g"}]})
        r = recipe()
        enrich.enrich(r, model())
        assert r.ingredients.order_by("id").first().quantity == 1


class TestCommand:
    def run(self, **kw):
        out = StringIO()
        call_command("enrich_recipes", stdout=out, **kw)
        return out.getvalue()

    def test_never_calls_the_model_twice_for_a_recipe(self, model):
        recipe()
        self.run()
        self.run()
        assert model.calls == 1

    def test_limit_and_cost_report(self, model, settings):
        settings.LLM_PRICE_INPUT, settings.LLM_PRICE_OUTPUT = 0.04, 0.15
        for i in range(3):
            Recipe.objects.create(name=f"R{i}", source="themealdb", external_id=str(i))
        text = self.run(limit=2)
        assert model.calls == 2 and "2 recette" in text and "€" in text

    def test_a_failure_leaves_the_recipe_for_next_time(self, model):
        model.answer = "non"
        recipe()
        assert "1 échec" in self.run()
        model.answer = json.dumps(ANSWER)
        self.run()
        assert model.calls == 2 and Recipe.objects.get().enriched_at

    def test_a_refused_key_stops_at_the_first_recipe(self, settings, monkeypatch):
        class Refused(Fake):
            def complete(self, prompt):
                type(self).calls += 1
                raise llm.LlmAuthError("HTTP 403")

        settings.LLM_PROVIDER = "fake"
        monkeypatch.setitem(llm.PROVIDERS, "fake", Refused)
        Refused.calls = 0
        for i in range(3):
            Recipe.objects.create(name=f"R{i}", source="themealdb", external_id=str(i))
        from django.core.management.base import CommandError

        with pytest.raises(CommandError, match="LLM_API_KEY"):
            self.run()
        assert Refused.calls == 1

    def test_explains_when_no_key_is_set(self, settings):
        settings.LLM_PROVIDER, settings.LLM_API_KEY = "openai", ""
        from django.core.management.base import CommandError

        with pytest.raises(CommandError, match="LLM_API_KEY"):
            self.run()


class TestImportCatalog:
    def test_imports_each_recipe_once_with_its_category(self, monkeypatch):
        class Source:
            name = "themealdb"

            def catalog_ids(self):
                return ["1", "2"]

            def get(self, external_id):
                return providers.RecipeData(external_id=external_id, name=f"Meal {external_id}", category="Seafood", area="France", ingredients=[providers.IngredientData("Salmon")])

        monkeypatch.setattr(providers, "active", lambda: [Source()])
        out = StringIO()
        call_command("import_recipes", delay=0, stdout=out)
        call_command("import_recipes", delay=0, stdout=out)
        assert Recipe.objects.count() == 2
        r = Recipe.objects.get(external_id="1")
        assert (r.category, r.area, r.protein) == ("Seafood", "France", "fish")


class TestDisplay:
    def test_french_when_asked_original_otherwise(self, member, model):
        r = recipe()
        enrich.enrich(r, model())
        assert member.get_json(f"/recipes/{r.id}").json()["name"] == "Chicken curry"
        b = member.get(f"/api/recipes/{r.id}", HTTP_ACCEPT_LANGUAGE="fr").json()
        assert b["name"] == "Poulet au curry" and b["steps"] == ANSWER["steps"]

    def test_french_list_and_search(self, member, model):
        r = recipe()
        enrich.enrich(r, model())
        rows = member.get("/api/recipes", {"q": "curry"}, HTTP_ACCEPT_LANGUAGE="fr").json()
        assert rows[0]["name"] == "Poulet au curry"
        assert member.get_json("/recipes", q="poulet").json()[0]["id"] == r.id


class TestProteinRules:
    @pytest.mark.parametrize(
        "category, names, protein",
        [
            ("Beef", [], "red_meat"),
            ("Lamb", [], "red_meat"),
            ("Pork", [], "red_meat"),
            ("Chicken", [], "poultry"),
            ("Seafood", [], "fish"),
            ("Vegetarian", ["Rice"], "vegetarian"),
            ("Vegetarian", ["Lentilles", "Riz"], "legume"),
            ("Miscellaneous", ["Oeufs"], "egg"),
            ("", ["Saumon"], "fish"),
            ("", ["Filet de poulet"], "poultry"),
            ("", ["Pois chiches"], "legume"),
            ("", ["Courgette"], "vegetarian"),
        ],
    )
    def test_guesses_without_any_model(self, category, names, protein):
        assert enrich.protein_of(category, names) == protein
