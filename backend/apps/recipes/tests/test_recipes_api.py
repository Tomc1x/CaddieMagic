from decimal import Decimal

import pytest

from apps.catalog.models import Product
from apps.core.testing import home
from apps.inventory.models import StockItem, StockMovement
from apps.recipes import providers
from apps.recipes.models import MealSlot, Recipe, RecipeIngredient, Utensil
from apps.shopping.models import ShoppingList

pytestmark = pytest.mark.django_db


def product(name, quantity="1", unit="pc", **over):
    return Product.objects.create(name=name, quantity=Decimal(quantity), unit=unit, **over)


def stock(p, qty=1, place=""):
    return StockItem.objects.create(household=home(), product=p, quantity=Decimal(str(qty)), place=place)


def recipe(name="Pasta al pomodoro", servings=2, ingredients=(("Pasta", "200", "g"), ("Tomato", "2", "")), utensils=(), **over):
    over.setdefault("household", home() if over.get("source", "manual") == "manual" else None)  # recette perso du foyer
    r = Recipe.objects.create(name=name, servings=servings, steps=["Boil.", "Mix."], **over)
    for ing_name, qty, unit in ingredients:
        RecipeIngredient.objects.create(recipe=r, name=ing_name, quantity=Decimal(qty) if qty else None, unit=unit)
    for u in utensils:
        r.utensils.add(Utensil.objects.get_or_create(name=u)[0])
    return r


PAYLOAD = {
    "name": " Tomato soup ", "servings": 4, "minutes": 25, "kcal": 180, "steps": ["Chop.", " ", "Simmer."],
    "ingredients": [{"name": "Tomatoes", "quantity": 500, "unit": "g"}, {"name": "Salt"}], "utensils": ["Large pot"],
}  # fmt: skip


class TestCrud:
    def test_requires_authentication(self, anon):
        assert anon.get_json("/recipes").status_code == 401

    def test_create_a_personal_recipe(self, member):
        r = member.post_json("/recipes", PAYLOAD)
        assert r.status_code == 201
        b = r.json()
        assert b["name"] == "Tomato soup" and b["source"] == "manual" and b["steps"] == ["Chop.", "Simmer."]
        assert [(i["name"], i["quantity"], i["unit"]) for i in b["ingredients"]] == [("Tomatoes", 500.0, "g"), ("Salt", None, "")]
        assert b["utensils"] == [{"name": "Large pot", "owned": False}]

    @pytest.mark.parametrize("over", [{"name": " "}, {"servings": 0}, {"ingredients": []}, {"minutes": -1}])
    def test_validation(self, member, over):
        assert member.post_json("/recipes", {**PAYLOAD, **over}).status_code == 422

    def test_update_replaces_ingredients(self, member):
        rid = member.post_json("/recipes", PAYLOAD).json()["id"]
        r = member.put_json(f"/recipes/{rid}", {**PAYLOAD, "name": "Soup", "ingredients": [{"name": "Water"}]})
        assert r.json()["name"] == "Soup" and [i["name"] for i in r.json()["ingredients"]] == ["Water"]

    def test_delete(self, member):
        rid = recipe().id
        assert member.delete_json(f"/recipes/{rid}").status_code == 204
        assert member.get_json(f"/recipes/{rid}").status_code == 404


class TestFeasibility:
    def test_counts_what_is_at_home_and_sorts_by_it(self, member):
        recipe("Nothing at home", ingredients=(("Caviar", "1", ""),))
        recipe()
        stock(product("Pasta", "500", "g"))
        rows = member.get_json("/recipes").json()
        assert [(r["name"], r["have"], r["total"]) for r in rows] == [("Pasta al pomodoro", 1, 2), ("Nothing at home", 0, 1)]

    def test_quantities_matter_when_they_can_be_compared(self, member):
        r = recipe(ingredients=(("Pasta", "800", "g"),))
        stock(product("Pasta", "500", "g"), qty=1)
        assert member.get_json(f"/recipes/{r.id}").json()["ingredients"][0]["have"] is False
        StockItem.objects.update(quantity=2)
        assert member.get_json(f"/recipes/{r.id}").json()["ingredients"][0]["have"] is True

    def test_an_empty_stock_line_does_not_count(self, member):
        r = recipe(ingredients=(("Pasta", "", ""),))
        stock(product("Pasta"), qty=0)
        assert member.get_json(f"/recipes/{r.id}").json()["ingredients"][0]["have"] is False

    def test_an_ingredient_linked_to_a_product_is_found_whatever_its_name(self, member):
        p = product("Barilla n°5", "500", "g")
        r = recipe(ingredients=(("Spaghetti", "100", "g"),))
        RecipeIngredient.objects.update(product=p)
        stock(p)
        assert member.get_json(f"/recipes/{r.id}").json()["ingredients"][0]["have"] is True

    def test_english_recipes_match_a_french_stock(self, member):
        r = recipe(ingredients=(("Chicken", "", ""), ("Butter", "", "")))
        stock(product("Filet de poulet"))
        stock(product("Beurre doux"))
        assert [i["have"] for i in member.get_json(f"/recipes/{r.id}").json()["ingredients"]] == [True, True]

    def test_scales_to_the_number_of_people(self, member):
        r = recipe(servings=2, ingredients=(("Pasta", "200", "g"),))
        stock(product("Pasta", "500", "g"))
        b = member.get_json(f"/recipes/{r.id}", people=6).json()
        assert b["people"] == 6 and b["ingredients"][0]["quantity"] == 600.0 and b["ingredients"][0]["have"] is False

    def test_filters(self, member):
        Utensil.owners.through.objects.all().delete()
        recipe("Needs oven", ingredients=(("Pasta", "", ""),), utensils=("Oven",), minutes=15)
        recipe("Quick", ingredients=(("Pasta", "", ""),), minutes=15)
        recipe("Slow", ingredients=(("Pasta", "", ""),), minutes=90)
        recipe("Far away", ingredients=(("Caviar", "", ""),), minutes=5)
        stock(product("Pasta"))
        names = lambda **p: sorted(r["name"] for r in member.get_json("/recipes", **p).json())  # noqa: E731
        assert names(cookable="true") == ["Quick", "Slow"]  # assez d'ingrédients et les ustensiles du foyer
        assert names(quick="true") == ["Far away", "Needs oven", "Quick"]
        assert names(q="slo") == ["Slow"]

    def test_missing_utensils_are_listed(self, member):
        Utensil.owners.through.objects.all().delete()
        recipe(utensils=("Oven",))
        assert member.get_json("/recipes").json()[0]["missing_utensils"] == ["Oven"]


class TestToList:
    def test_adds_only_what_is_missing(self, member, member_user):
        pasta = product("Pasta", "500", "g")
        stock(pasta)
        r = recipe(ingredients=(("Pasta", "200", "g"), ("Tomato", "2", "")))
        lst = ShoppingList.objects.create(household=home(), name="Saturday shop")
        res = member.post_json(f"/recipes/{r.id}/to-list", {"list_id": lst.id})
        assert res.status_code == 200 and res.json() == {"added": 1, "list_name": "Saturday shop"}
        assert [i.label for i in lst.items.all()] == ["Tomato"]

    def test_links_the_product_when_it_is_known_and_merges(self, member):
        p = product("Tomato")
        r = recipe(ingredients=(("Tomato", "", ""),))
        RecipeIngredient.objects.update(product=p)
        lst = ShoppingList.objects.create(household=home(), name="L")
        member.post_json(f"/recipes/{r.id}/to-list", {"list_id": lst.id})
        member.post_json(f"/recipes/{r.id}/to-list", {"list_id": lst.id})
        item = lst.items.get()
        assert item.product == p and item.quantity == 2

    def test_a_free_item_already_on_the_list_is_not_repeated(self, member):
        r = recipe(ingredients=(("Tomato", "", ""),))
        lst = ShoppingList.objects.create(household=home(), name="L")
        member.post_json(f"/recipes/{r.id}/to-list", {"list_id": lst.id})
        assert member.post_json(f"/recipes/{r.id}/to-list", {"list_id": lst.id}).json()["added"] == 0

    def test_unknown_list(self, member):
        assert member.post_json(f"/recipes/{recipe().id}/to-list", {"list_id": 999}).status_code == 404


class TestCook:
    def test_decrements_the_stock_by_real_quantities(self, member):
        pasta = stock(product("Pasta", "500", "g"), qty=2)
        r = recipe(ingredients=(("Pasta", "250", "g"), ("Saffron", "1", "")))
        b = member.post_json(f"/recipes/{r.id}/cook", {"people": 2}).json()
        pasta.refresh_from_db()
        assert pasta.quantity == Decimal("1.5")
        assert b == {"used": 1, "not_found": ["Saffron"]}
        assert StockMovement.objects.get().reason == "used"

    def test_scales_and_never_goes_below_zero(self, member):
        pasta = stock(product("Pasta", "500", "g"), qty=1)
        r = recipe(servings=2, ingredients=(("Pasta", "200", "g"),))
        member.post_json(f"/recipes/{r.id}/cook", {"people": 10})
        pasta.refresh_from_db()
        assert pasta.quantity == 0
        assert StockMovement.objects.get().delta == Decimal("-1")

    def test_without_comparable_quantities_uses_one_unit(self, member):
        eggs = stock(product("Eggs", "6", "pc"), qty=2)
        r = recipe(ingredients=(("Eggs", "", ""),))
        member.post_json(f"/recipes/{r.id}/cook", {"people": 2})
        eggs.refresh_from_db()
        assert eggs.quantity == 1


class FakeProvider:
    name = "fake"

    def search(self, query):
        return [
            providers.RecipeData(
                external_id="52771",
                name="Spicy Arrabiata",
                image_url="http://x/y.jpg",
                servings=4,
                steps=["Boil"],
                ingredients=[providers.IngredientData("penne rigate", Decimal("1"), "pound")],
            )
        ]

    def get(self, external_id):
        return self.search("")[0] if external_id == "52771" else None


class TestOnline:
    @pytest.fixture(autouse=True)
    def fake(self, monkeypatch):
        monkeypatch.setitem(providers.PROVIDERS, "fake", FakeProvider)
        monkeypatch.setattr(providers, "active", lambda: [FakeProvider()])

    def test_search(self, member):
        r = member.get_json("/recipes/online", q="arrab").json()
        assert r[0]["external_id"] == "52771" and r[0]["source"] == "fake" and r[0]["imported_id"] is None

    def test_import_keeps_a_local_copy_once(self, member):
        a = member.post_json("/recipes/import", {"source": "fake", "external_id": "52771"})
        b = member.post_json("/recipes/import", {"source": "fake", "external_id": "52771"})
        assert a.status_code == 201 and b.json()["id"] == a.json()["id"] and Recipe.objects.count() == 1
        assert member.get_json("/recipes/online", q="arrab").json()[0]["imported_id"] == a.json()["id"]

    def test_unknown_external_recipe(self, member):
        assert member.post_json("/recipes/import", {"source": "fake", "external_id": "x"}).status_code == 404

    def test_a_source_that_is_down_is_not_an_error(self, member, monkeypatch):
        class Down(FakeProvider):
            def search(self, query):
                raise providers.RecipeProviderError("down")

        monkeypatch.setattr(providers, "active", lambda: [Down()])
        assert member.get_json("/recipes/online", q="x").json() == []


class TestMealDb:
    def test_parses_ingredients_and_steps(self):
        meal = {
            "idMeal": "1", "strMeal": "Soup", "strMealThumb": "http://t", "strInstructions": "Chop.\r\n\r\nSimmer.\r\n",
            "strIngredient1": "Onion", "strMeasure1": "2", "strIngredient2": "Butter", "strMeasure2": "100g",
            "strIngredient3": "Salt", "strMeasure3": "1 pinch", "strIngredient4": "", "strMeasure4": " ",
        }  # fmt: skip
        d = providers.parse_meal(meal)
        assert (d.external_id, d.name, d.steps) == ("1", "Soup", ["Chop.", "Simmer."])
        assert [(i.name, i.quantity, i.unit) for i in d.ingredients] == [
            ("Onion", Decimal("2"), ""),
            ("Butter", Decimal("100"), "g"),
            ("Salt", Decimal("1"), "pinch"),
        ]


class TestUtensils:
    def test_common_utensils_exist_by_default(self, member):
        names = [u["name"] for u in member.get_json("/utensils").json()]
        assert "Oven" in names and "Large pot" in names

    def test_toggle_add_delete(self, member):
        u = member.post_json("/utensils", {"name": " Pizza stone "}).json()
        assert u["name"] == "Pizza stone" and u["owned"] is True
        assert member.post_json("/utensils", {"name": "pizza STONE"}).status_code == 409
        assert member.put_json(f"/utensils/{u['id']}", {"owned": False}).json()["owned"] is False
        again = member.post_json("/utensils", {"name": "pizza STONE"})  # liste commune : le nom connu est re-coché
        assert again.status_code == 201 and again.json()["id"] == u["id"] and again.json()["owned"] is True
        assert member.delete_json(f"/utensils/{u['id']}").status_code == 204


class TestPlanner:
    def test_week_view(self, member):
        r = recipe()
        MealSlot.objects.create(household=home(), day="2026-11-04", meal="evening", recipe=r, people=3, leftovers=1)
        MealSlot.objects.create(household=home(), day="2026-11-05", meal="noon", label="Restaurant", people=2)
        MealSlot.objects.create(household=home(), day="2026-11-20", meal="noon", label="Later", people=2)
        b = member.get_json("/planner", start="2026-11-02").json()
        assert b["days"][0] == "2026-11-02" and len(b["days"]) == 7
        assert [(s["day"], s["meal"], s["name"]) for s in b["slots"]] == [
            ("2026-11-04", "evening", "Pasta al pomodoro"),
            ("2026-11-05", "noon", "Restaurant"),
        ]

    def test_set_a_meal_and_replace_it(self, member):
        r = recipe()
        a = member.put_json("/planner/2026-11-06/evening", {"recipe_id": r.id, "people": 4, "leftovers": 1})
        assert a.status_code == 200 and a.json()["name"] == r.name
        b = member.put_json("/planner/2026-11-06/evening", {"label": "Pizza", "people": 2})
        assert b.json()["name"] == "Pizza" and MealSlot.objects.count() == 1

    @pytest.mark.parametrize("payload", [{"people": 2}, {"label": "x", "people": 0}, {"recipe_id": 999, "people": 2}])
    def test_validation(self, member, payload):
        assert member.put_json("/planner/2026-11-06/evening", payload).status_code in (404, 422)

    def test_unknown_meal(self, member):
        assert member.put_json("/planner/2026-11-06/brunch", {"label": "x", "people": 1}).status_code == 422

    def test_repeat_every_week_keeps_existing_meals(self, member):
        MealSlot.objects.create(household=home(), day="2026-11-20", meal="evening", label="Birthday", people=8)
        member.put_json("/planner/2026-11-06/evening", {"label": "Pizza", "people": 2, "repeat": True})
        assert MealSlot.objects.filter(label="Pizza").count() == 3  # le 20 novembre reste pris
        assert MealSlot.objects.get(day="2026-11-20").label == "Birthday"

    def test_remove(self, member):
        member.put_json("/planner/2026-11-06/evening", {"label": "Pizza", "people": 2})
        assert member.delete_json("/planner/2026-11-06/evening").status_code == 204
        assert member.delete_json("/planner/2026-11-06/evening").status_code == 404

    def test_leftovers_are_offered_for_later_meals(self, member):
        r = recipe()
        MealSlot.objects.create(household=home(), day="2026-11-04", meal="evening", recipe=r, people=2, leftovers=2)
        MealSlot.objects.create(household=home(), day="2026-11-01", meal="evening", recipe=r, people=2, leftovers=1)  # trop ancien
        b = member.get_json("/planner/leftovers", day="2026-11-06").json()
        assert [(x["day"], x["recipe_id"], x["portions"]) for x in b] == [("2026-11-04", r.id, 2)]

    def test_a_leftover_meal_uses_up_portions(self, member):
        r = recipe()
        MealSlot.objects.create(household=home(), day="2026-11-04", meal="evening", recipe=r, people=2, leftovers=1)
        member.put_json("/planner/2026-11-05/noon", {"recipe_id": r.id, "people": 1, "from_leftovers": True})
        assert member.get_json("/planner/leftovers", day="2026-11-06").json() == []

    def test_generates_the_shopping_list_for_the_week(self, member):
        tomato = product("Tomato")
        pasta = stock(product("Pasta", "500", "g"))
        a = recipe("A", servings=2, ingredients=(("Tomato", "2", ""), ("Pasta", "200", "g"), ("Basil", "", "")))
        b = recipe("B", servings=2, ingredients=(("Tomato", "1", ""), ("Basil", "", "")))
        RecipeIngredient.objects.filter(name="Tomato").update(product=tomato)
        MealSlot.objects.create(household=home(), day="2026-11-03", meal="evening", recipe=a, people=2)
        MealSlot.objects.create(household=home(), day="2026-11-04", meal="evening", recipe=b, people=4)
        MealSlot.objects.create(household=home(), day="2026-11-05", meal="noon", recipe=a, people=2, from_leftovers=True)  # déjà cuisiné
        MealSlot.objects.create(household=home(), day="2026-11-20", meal="noon", recipe=b, people=2)  # hors semaine
        MealSlot.objects.create(household=home(), day="2026-11-04", meal="noon", label="Sandwich", people=1)
        r = member.post_json("/planner/shopping-list", {"start": "2026-11-02", "name": "Week 45"})
        assert r.status_code == 201 and r.json()["added"] == 2 and r.json()["name"] == "Week 45"
        lst = ShoppingList.objects.get(name="Week 45")
        assert sorted(i.name for i in lst.items.all()) == ["Basil", "Tomato"]
        assert lst.items.get(product=tomato).quantity == 4  # 2 + 1 × 2 personnes
        assert pasta.product.list_items.count() == 0

    def test_hearty_eaters_need_more(self, member, household):
        """Habitudes : 1,5 portion par personne en moyenne → 1,5 fois plus à acheter."""
        household.habits = {"portions": 1.5}
        household.save()
        tomato = product("Tomato")
        a = recipe("A", servings=2, ingredients=(("Tomato", "2", ""),))
        RecipeIngredient.objects.filter(name="Tomato").update(product=tomato)
        MealSlot.objects.create(household=home(), day="2026-11-03", meal="evening", recipe=a, people=4)
        member.post_json("/planner/shopping-list", {"start": "2026-11-02", "name": "Big"})
        assert ShoppingList.objects.get(name="Big").items.get(product=tomato).quantity == 6  # 2 × 4 personnes ÷ 2 × 1,5

    def test_generates_into_an_existing_list(self, member):
        lst = ShoppingList.objects.create(household=home(), name="Saturday shop")
        MealSlot.objects.create(household=home(), day="2026-11-03", meal="evening", recipe=recipe(ingredients=(("Basil", "", ""),)), people=2)
        r = member.post_json("/planner/shopping-list", {"start": "2026-11-02", "list_id": lst.id})
        assert r.json()["list_id"] == lst.id and lst.items.count() == 1


class TestHabits:
    def test_defaults_then_save(self, member):
        b = member.get_json("/habits").json()
        assert b == {"meals_home": {"morning": True, "noon": True, "evening": True}, "shopping_days": [], "portions": 1.0, "country": "France", "kcal_target": 2000}
        new = {"meals_home": {"morning": True, "noon": False, "evening": True}, "shopping_days": ["Sat"], "portions": 1.5, "country": "Belgique", "kcal_target": 1800}
        assert member.put_json("/habits", new).json() == new
        assert member.get_json("/habits").json() == new

    @pytest.mark.parametrize("over", [{"shopping_days": ["Funday"]}, {"portions": 0}])
    def test_validation(self, member, over):
        base = {"meals_home": {"morning": True, "noon": True, "evening": True}, "shopping_days": [], "portions": 1}
        assert member.put_json("/habits", {**base, **over}).status_code == 422


class TestIngredientLinks:
    """Le formulaire relie un ingrédient à un aliment ou à un produit précis, au lieu de s'en remettre à la devinette."""

    def test_a_chosen_food_wins_over_the_guess(self, member):
        from apps.foods import services as food_rules

        cream = food_rules.create_food("Crème fraîche")
        payload = {**PAYLOAD, "ingredients": [{"name": "Un peu de crème", "food_id": cream.id}]}
        r = member.post_json("/recipes", payload).json()
        assert r["ingredients"][0]["food"] == {"id": cream.id, "name": "Crème fraîche"}

    def test_a_product_brings_its_food_and_its_name(self, member):
        from apps.catalog.models import Product
        from apps.foods import services as food_rules

        butter = food_rules.create_food("Beurre")
        p = Product.objects.create(name="Beurre doux Président", brand="Président", quantity=250, unit="g", food=butter)
        r = member.post_json("/recipes", {**PAYLOAD, "ingredients": [{"name": "Beurre", "product_id": p.id}]}).json()
        ing = r["ingredients"][0]
        assert ing["product_id"] == p.id and ing["product_name"] == "Beurre doux Président" and ing["food"]["id"] == butter.id

    def test_unknown_ids_are_ignored(self, member):
        r = member.post_json("/recipes", {**PAYLOAD, "ingredients": [{"name": "Sel", "food_id": 999999, "product_id": 999999}]})
        assert r.status_code == 201 and r.json()["ingredients"][0]["product_id"] is None
