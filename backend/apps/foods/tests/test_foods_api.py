import json
from decimal import Decimal
from io import StringIO

import pytest
from django.core.management import call_command

from apps.catalog.models import PriceReading, Product
from apps.core.testing import home, make_store
from apps.foods import services
from apps.foods.models import Food
from apps.inventory.models import StockItem, StockMovement
from apps.receipts.models import Receipt, ReceiptAlias, ReceiptLine
from apps.recipes.models import Recipe, RecipeIngredient
from apps.shopping.models import ListItem, ShoppingList
from apps.stores.models import Aisle, ProductAisle

pytestmark = pytest.mark.django_db


def food(name, aliases=(), **over):
    return services.create_food(name, aliases=list(aliases), **over)


def product(name="Président beurre doux", quantity="250", unit="g", **over):
    return Product.objects.create(name=name, quantity=Decimal(quantity), unit=unit, **over)


class TestGuess:
    def test_exact_name_is_certain(self):
        f = food("Beurre")
        assert services.guess("beurre") == (f, True)

    def test_english_alias_and_accents(self):
        f = food("Crème fraîche", aliases=["fresh cream"])
        assert services.guess("CREME FRAICHE") == (f, True)
        assert services.guess("Fresh cream") == (f, True)

    def test_a_product_name_with_a_brand_and_a_size(self):
        food("Lait")
        f = food("Beurre doux")
        assert services.guess("Président Beurre doux 250g") == (f, True)

    def test_a_weak_match_is_only_a_candidate(self):
        f = food("Pain d'épices aux figues")
        found, certain = services.guess("Pain")
        assert found is None and certain is False
        assert f in services.candidates("Pain")

    def test_nothing_close(self):
        food("Beurre")
        assert services.guess("Nutella") == (None, False)
        assert services.candidates("Nutella") == []

    def test_food_for_creates_only_when_unknown(self):
        f = food("Beurre")
        assert services.food_for("BEURRE") == f
        new = services.food_for(" Sumac ")
        assert new.name == "Sumac" and Food.objects.count() == 2


class TestPlurals:
    @pytest.mark.parametrize("text", ["Tomatoes", "tomates", "Tomato", "TOMATE"])
    def test_singular_and_plural_are_the_same_food(self, text):
        f = food("Tomate", aliases=["tomato"])
        assert services.guess(text) == (f, True)

    def test_the_exact_word_wins_over_its_singular(self):
        food("Pâte")
        pasta = food("Pâtes alimentaires", aliases=["pâtes"])
        assert services.guess("Pâtes") == (pasta, True)

    def test_the_oe_ligature_is_kept(self):
        f = food("Œuf")
        assert services.guess("Oeufs") == (f, True) and services.guess("œuf") == (f, True)

    def test_vague_candidates_are_not_proposed(self):
        food("Conservateur naturel")
        assert services.candidates("Chips nature") == []


class TestIngredientsAndItems:
    def test_a_recipe_ingredient_gets_its_food(self, member):
        f = food("Poulet", aliases=["chicken"])
        rid = member.post_json("/recipes", {"name": "Curry", "ingredients": [{"name": "Chicken"}, {"name": "Sumac"}]}).json()["id"]
        first, second = RecipeIngredient.objects.filter(recipe_id=rid).order_by("id")
        assert first.food == f and second.food.name == "Sumac"

    def test_an_imported_recipe_too(self, member, monkeypatch):
        from apps.recipes import providers

        class Fake:
            name = "fake"

            def search(self, query):
                return []

            def get(self, external_id):
                return providers.RecipeData(external_id="1", name="X", ingredients=[providers.IngredientData("Chicken")])

        monkeypatch.setattr(providers, "active", lambda: [Fake()])
        f = food("Poulet", aliases=["chicken"])
        member.post_json("/recipes/import", {"source": "fake", "external_id": "1"})
        assert RecipeIngredient.objects.get().food == f

    def test_a_typed_list_item_gets_its_food_when_sure(self, member):
        f = food("Beurre")
        lst = ShoppingList.objects.create(household=home(), name="L")
        member.post_json(f"/lists/{lst.id}/items", {"label": "beurre"})
        member.post_json(f"/lists/{lst.id}/items", {"label": "Éponges"})
        by = {i.label: i.food for i in lst.items.all()}
        assert by == {"beurre": f, "Éponges": None}
        assert Food.objects.count() == 1  # un texte libre ne crée jamais d'aliment


class TestProductFood:
    def test_a_new_product_guesses_its_food(self, member):
        f = food("Beurre doux")
        r = member.post_json("/products", {"name": "Président Beurre doux", "quantity": 250, "unit": "g"})
        assert r.json()["food"] == {"id": f.id, "name": "Beurre doux"} and r.json()["food_certain"] is True

    def test_doubt_leaves_the_choice_open(self, member):
        food("Pain d'épices aux figues")
        b = member.post_json("/products", {"name": "Pain", "quantity": 1, "unit": "pc"}).json()
        assert b["food"] is None and b["food_certain"] is False

    def test_scanned_products_are_attached_too(self, member, monkeypatch):
        f = food("Beurre doux")
        existing = product(barcode="3017620422003")
        assert existing.food_id is None
        member.get_json("/products/lookup", barcode="3017620422003")
        existing.refresh_from_db()
        assert existing.food == f

    def test_choosing_the_food_is_definitive(self, member):
        p, f = product("Nutella"), food("Pâte à tartiner")
        r = member.put_json(f"/products/{p.id}/food", {"food_id": f.id})
        assert r.status_code == 200 and r.json()["food"]["id"] == f.id and r.json()["food_certain"] is True
        p.name = "Beurre"
        member.get_json(f"/products/{p.id}")
        assert Product.objects.get(id=p.id).food == f

    def test_a_correction_teaches_the_name(self, member):
        p, f = product("Nutella"), food("Pâte à tartiner")
        member.put_json(f"/products/{p.id}/food", {"food_id": f.id})
        assert services.guess("nutella") == (f, True)

    def test_unknown_food(self, member):
        assert member.put_json(f"/products/{product().id}/food", {"food_id": 999}).status_code == 404


class TestFoodsApi:
    def test_requires_authentication(self, anon):
        assert anon.get_json("/foods").status_code == 401

    def test_search_and_counts(self, member):
        f = food("Beurre")
        food("Lait")
        product(food=f)
        r = member.get_json("/foods", q="beur").json()
        assert [(x["name"], x["product_count"]) for x in r] == [("Beurre", 1)]

    def test_guess_endpoint(self, member):
        f = food("Pain d'épices aux figues")
        b = member.get_json("/foods/guess", text="Pain").json()
        assert b["food"] is None and b["certain"] is False and b["candidates"][0]["id"] == f.id

    def test_create_returns_the_existing_one(self, member):
        a = member.post_json("/foods", {"name": "Beurre"})
        b = member.post_json("/foods", {"name": " beurre "})
        assert a.status_code == 201 and b.json()["id"] == a.json()["id"]

    def test_update(self, member):
        f = food("Beurre")
        r = member.put_json(f"/foods/{f.id}", {"name": "Beurre doux", "aliases": ["butter"], "staple": True})
        assert (r.json()["name"], r.json()["aliases"], r.json()["staple"]) == ("Beurre doux", ["butter"], True)
        assert services.guess("Butter") == (Food.objects.get(), True)

    def test_update_refuses_a_name_already_taken(self, member):
        f = food("Beurre")
        food("Lait")
        assert member.put_json(f"/foods/{f.id}", {"name": "lait", "aliases": [], "staple": False}).status_code == 409

    def test_english_name_in_english_french_otherwise(self, member):
        f = food("Beurre", name_en="Butter")
        assert member.get_json(f"/foods/{f.id}").json()["name"] == "Butter"
        r = member.get(f"/api/foods/{f.id}", HTTP_ACCEPT_LANGUAGE="fr")
        assert r.json()["name"] == "Beurre"


class TestMergeFoods:
    def test_moves_everything_and_keeps_the_names(self, member):
        keep, drop = food("Beurre"), food("Beurre doux", aliases=["sweet butter"])
        p = product(food=drop)
        r = Recipe.objects.create(name="Tarte")
        ing = RecipeIngredient.objects.create(recipe=r, name="Beurre doux", food=drop)
        item = ListItem.objects.create(list=ShoppingList.objects.create(household=home(), name="L"), label="Beurre doux", food=drop)
        assert member.post_json(f"/foods/{drop.id}/merge", {"into_id": keep.id}).status_code == 200
        for row in (p, ing, item):
            row.refresh_from_db()
            assert row.food == keep
        assert not Food.objects.filter(id=drop.id).exists()
        assert services.guess("sweet butter") == (keep, True) and services.guess("beurre doux") == (keep, True)

    def test_refuses_itself_and_unknown(self, member):
        f = food("Beurre")
        assert member.post_json(f"/foods/{f.id}/merge", {"into_id": f.id}).status_code == 422
        assert member.post_json(f"/foods/{f.id}/merge", {"into_id": 999}).status_code == 404


class TestMergeProducts:
    def test_moves_everything(self, member):
        keep, drop = product("Beurre A", barcode="1234"), product("Beurre B")
        store = make_store(name="Nord")
        a = StockItem.objects.create(household=home(), product=keep, quantity=2, place="Frigo")
        b = StockItem.objects.create(household=home(), product=drop, quantity=3, place="Frigo")
        c = StockItem.objects.create(household=home(), product=drop, quantity=1, place="Cave")
        StockMovement.objects.create(item=b, delta=3, reason="added")
        PriceReading.objects.create(product=drop, store=store, price=Decimal("2.10"))
        lst = ShoppingList.objects.create(household=home(), name="L")
        ListItem.objects.create(list=lst, product=keep, label="A", quantity=1)
        ListItem.objects.create(list=lst, product=drop, label="B", quantity=2)
        rec = Recipe.objects.create(name="R")
        RecipeIngredient.objects.create(recipe=rec, name="Beurre", product=drop)
        receipt = Receipt.objects.create(household=home(), purchased_on="2026-11-01")
        ReceiptLine.objects.create(receipt=receipt, label="B", price=1, product=drop)
        ReceiptAlias.objects.create(household=home(), text="b", product=drop)
        aisle = Aisle.objects.create(store=store, name="Frais")
        ProductAisle.objects.create(store=store, product=drop, aisle=aisle)
        assert member.post_json(f"/products/{drop.id}/merge", {"into_id": keep.id}).status_code == 200
        assert not Product.objects.filter(id=drop.id).exists()
        a.refresh_from_db()
        assert a.quantity == 5 and a.movements.count() == 1
        assert StockItem.objects.get(id=c.id).product == keep
        assert keep.prices.count() == 1 and lst.items.get().quantity == 3
        assert RecipeIngredient.objects.get().product == keep and ReceiptLine.objects.get().product == keep
        assert ReceiptAlias.objects.get().product == keep and ProductAisle.objects.get().product == keep

    def test_refuses_itself(self, member):
        p = product()
        assert member.post_json(f"/products/{p.id}/merge", {"into_id": p.id}).status_code == 422


TAXONOMY = {
    "en:butter": {
        "name": {"en": "butter", "fr": "beurre"},
        "synonyms": {"en": ["butter"], "fr": ["beurre", "beurre doux"]},
        "parents": ["en:dairy"],
    },
    "en:dairy": {"name": {"en": "dairy", "fr": "produits laitiers"}, "synonyms": {}, "parents": []},
    "en:seaweed": {"name": {"en": "seaweed"}, "synonyms": {"en": ["seaweed", "algae"]}},
    "fr:cancoillotte": {"name": {"fr": "cancoillotte"}},
    "en:nameless": {"name": {"de": "etwas"}},
    "en:twin": {"name": {"fr": "beurre"}},
}


class TestImport:
    @pytest.fixture
    def file(self, tmp_path):
        path = tmp_path / "ingredients.json"
        path.write_text(json.dumps(TAXONOMY), encoding="utf-8")
        return str(path)

    def run(self, file):
        out = StringIO()
        call_command("import_foods", file=file, stdout=out)
        return out.getvalue()

    def test_imports_names_synonyms_and_parents(self, file):
        self.run(file)
        f = Food.objects.get(taxonomy_id="en:butter")
        assert (f.name, f.name_en, f.parent.name) == ("beurre".capitalize(), "Butter", "Produits laitiers")
        assert services.guess("butter") == (f, True) and services.guess("Beurre doux") == (f, True)
        assert Food.objects.get(taxonomy_id="en:seaweed").name == "Seaweed"
        assert Food.objects.get(taxonomy_id="fr:cancoillotte").name_en == ""
        assert Food.objects.count() == 4  # ni l'entrée sans nom utile, ni le doublon

    def test_can_run_again_without_touching_household_choices(self, file):
        self.run(file)
        Food.objects.filter(taxonomy_id="en:butter").update(staple=True)
        self.run(file)
        assert Food.objects.count() == 4 and Food.objects.get(taxonomy_id="en:butter").staple is True

    def test_links_foods_created_by_hand(self, file):
        mine = food("Beurre")
        self.run(file)
        mine.refresh_from_db()
        assert mine.taxonomy_id == "en:butter" and mine.name_en == "Butter"

    def test_then_attaches_existing_products(self, file):
        p = product("Beurre doux Président")
        self.run(file)
        p.refresh_from_db()
        assert p.food.taxonomy_id == "en:butter" and p.food_certain is True

    def test_never_overrides_a_chosen_food(self, file):
        mine = food("Tartinade")
        p = product("Beurre doux", food=mine, food_certain=True)
        self.run(file)
        p.refresh_from_db()
        assert p.food == mine

    def test_attaches_recipes_and_lists_already_there(self, file, household):
        rec = Recipe.objects.create(name="R")
        ing = RecipeIngredient.objects.create(recipe=rec, name="Butter")
        item = ListItem.objects.create(list=ShoppingList.objects.create(household=home(), name="L"), label="Beurre")
        self.run(file)
        ing.refresh_from_db()
        item.refresh_from_db()
        assert ing.food.taxonomy_id == "en:butter" and item.food.taxonomy_id == "en:butter"

    def test_if_empty_skips_a_filled_base(self, file):
        food("Beurre")
        out = StringIO()
        call_command("import_foods", file=file, if_empty=True, stdout=out)
        assert Food.objects.count() == 1
