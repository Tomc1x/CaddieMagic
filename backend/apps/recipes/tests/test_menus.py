from datetime import date, timedelta
from decimal import Decimal

import pytest

from apps.accounts.models import Household
from apps.catalog.models import PriceReading, Product
from apps.catalog.providers.openfacts import ready_meal_from
from apps.core.testing import home
from apps.foods import services as foods
from apps.foods.models import FoodSetting
from apps.recipes import menus
from apps.recipes.models import MealSlot, Recipe, RecipeIngredient, RecipeVote, Utensil
from apps.shopping.models import ShoppingList
from apps.stores.models import Store

pytestmark = pytest.mark.django_db
START = "2026-11-09"  # un lundi


def recipe(name, protein="poultry", kcal=500, ingredients=(), servings=2, area="", category="", **over):
    over.setdefault("household", home())
    r = Recipe.objects.create(name=name, protein=protein, kcal=kcal, servings=servings, area=area, category=category, **over)
    for food, quantity, unit in ingredients:
        RecipeIngredient.objects.create(recipe=r, name=food.name, quantity=Decimal(str(quantity)), unit=unit, food=food)
    return r


def priced(food, price, quantity="1000", unit="g", name=None, **over):
    p = Product.objects.create(name=name or f"Produit {food.name}", quantity=Decimal(quantity), unit=unit, food=food, food_certain=True, **over)
    PriceReading.objects.create(product=p, store=Store.objects.get_or_create(name="Nord")[0], price=Decimal(str(price)))
    return p


def pool():
    """Assez de recettes variées pour une semaine de deux repas par jour."""
    for i in range(4):
        recipe(f"Poisson {i}", "fish")
        recipe(f"Lentilles {i}", "legume")
        recipe(f"Poulet {i}", "poultry")
        recipe(f"Boeuf {i}", "red_meat")
        recipe(f"Légumes {i}", "vegetarian")


def propose(member, **over):
    return member.post_json("/menus/propose", {"period": "week", "start": START, "people": 2, **over})


class TestTaste:
    def test_cards_are_main_dishes_not_yet_voted(self, member):
        a = recipe("A")
        b = recipe("B")
        recipe("Dessert", meal_type="dessert")
        member.post_json(f"/recipes/{a.id}/vote", {"value": 1})
        assert [c["id"] for c in member.get_json("/taste/cards").json()] == [b.id]

    def test_cards_mix_the_proteins(self, member):
        for i in range(5):
            recipe(f"Poulet {i}", "poultry")
        recipe("Poisson", "fish")
        assert "fish" in [c["protein"] for c in member.get_json("/taste/cards", limit=2).json()]

    def test_a_vote_can_change_or_be_removed(self, member, member_user):
        r = recipe("A")
        member.post_json(f"/recipes/{r.id}/vote", {"value": 1})
        member.post_json(f"/recipes/{r.id}/vote", {"value": -1})
        assert RecipeVote.objects.get(recipe=r, user=member_user).value == -1
        member.post_json(f"/recipes/{r.id}/vote", {"value": 0})
        assert not RecipeVote.objects.exists()

    def test_invalid_vote(self, member):
        assert member.post_json(f"/recipes/{recipe('A').id}/vote", {"value": 5}).status_code == 422

    def test_the_profile_comes_from_tags(self, member):
        chicken = foods.create_food("Poulet")
        a = recipe("Curry", "poultry", area="India", category="Chicken", ingredients=[(chicken, 200, "g")])
        b = recipe("Tikka", "poultry", area="India", category="Chicken", ingredients=[(chicken, 200, "g")])
        c = recipe("Bavette", "red_meat", area="France", category="Beef")
        member.post_json(f"/recipes/{a.id}/vote", {"value": 1})
        member.post_json(f"/recipes/{b.id}/vote", {"value": 1})
        member.post_json(f"/recipes/{c.id}/vote", {"value": -1})
        b = member.get_json("/taste").json()
        tags = {t["tag"]: t["score"] for t in b["tags"]}
        assert b["votes"] == 3 and tags["protein:poultry"] > 0 > tags["protein:red_meat"] and tags["area:India"] > 0

    def test_a_food_to_avoid(self, member):
        f = foods.create_food("Coriandre")
        assert member.put_json(f"/foods/{f.id}/avoid", {"avoid": True}).status_code == 200
        assert [x["name"] for x in member.get_json("/taste").json()["avoided"]] == ["Coriandre"]


class TestPropose:
    def test_requires_authentication(self, anon):
        assert anon.post_json("/menus/propose", {"period": "week"}).status_code == 401

    def test_fills_lunch_and_dinner_for_the_week(self, member):
        pool()
        b = propose(member).json()
        assert len(b["slots"]) == 14 and {s["meal"] for s in b["slots"]} == {"noon", "evening"}
        assert b["slots"][0]["day"] == START

    def test_follows_the_meals_eaten_at_home(self, member, household):
        pool()
        household.habits = {"meals_home": {"morning": True, "noon": False, "evening": True}, "shopping_days": [], "portions": 1}
        household.save()
        assert {s["meal"] for s in propose(member).json()["slots"]} == {"evening"}

    def test_never_repeats_a_dish_in_the_week(self, member):
        pool()
        ids = [s["recipe_id"] for s in propose(member).json()["slots"]]
        assert len(ids) == len(set(ids))

    def test_is_balanced(self, member):
        pool()
        b = propose(member).json()
        week = b["balance"][0]
        assert week["fish"] >= 2 and week["legume"] >= 2 and week["red_meat"] <= 3 and week["ok"] is True

    def test_says_when_balance_is_impossible(self, member):
        for i in range(14):
            recipe(f"Poulet {i}", "poultry")
        b = propose(member).json()
        assert b["balance"][0]["ok"] is False and "fish" in b["balance"][0]["missing"]

    def test_liked_dishes_come_first_and_disliked_never(self, member):
        pool()
        liked, hated = recipe("Adoré", "poultry"), recipe("Détesté", "poultry")
        member.post_json(f"/recipes/{liked.id}/vote", {"value": 1})
        member.post_json(f"/recipes/{hated.id}/vote", {"value": -1})
        ids = [s["recipe_id"] for s in propose(member).json()["slots"]]
        assert liked.id in ids and hated.id not in ids

    def test_excludes_avoided_foods_and_missing_utensils(self, member):
        pool()
        f = foods.create_food("Coriandre")
        FoodSetting.objects.create(household=home(), food=f, avoid=True)
        a = recipe("Coriandre", ingredients=[(f, 10, "g")])
        b = recipe("Au four")
        b.utensils.add(Utensil.objects.get_or_create(name="Four spécial")[0])
        ids = [s["recipe_id"] for s in propose(member).json()["slots"]]
        assert a.id not in ids and b.id not in ids

    def test_only_main_dishes(self, member):
        pool()
        d = recipe("Tarte", meal_type="dessert")
        assert d.id not in [s["recipe_id"] for s in propose(member).json()["slots"]]

    def test_keeps_meals_already_planned(self, member):
        pool()
        MealSlot.objects.create(household=home(), day=START, meal="noon", label="Restaurant", people=2)
        assert (START, "noon") not in [(s["day"], s["meal"]) for s in propose(member).json()["slots"]]

    def test_uses_what_is_going_to_waste_first(self, member):
        pool()
        f = foods.create_food("Courgette")
        p = priced(f, 2)
        from apps.inventory.models import StockItem

        StockItem.objects.create(household=home(), product=p, quantity=3, expires_on=date.today() + timedelta(days=2))
        r = recipe("Gratin", "vegetarian", ingredients=[(f, 200, "g")])
        assert r.id in [s["recipe_id"] for s in propose(member).json()["slots"]]

    def test_shared_ingredients_do_not_turn_the_week_into_one_cuisine(self, member):
        spice = foods.create_food("Piment")
        for area in ("Jamaican", "Italian", "French", "Indian", "Japanese", "Mexican"):
            for i, protein in enumerate(("fish", "legume", "poultry", "vegetarian")):
                recipe(f"{area} {i}", protein, area=area, ingredients=[(spice, 10, "g")] if area == "Jamaican" else ())
        slots = propose(member).json()["slots"]
        cuisines = [Recipe.objects.get(id=s["recipe_id"]).area for s in slots]
        assert max(cuisines.count(a) for a in set(cuisines)) <= 5 and len(set(cuisines)) >= 4

    def test_another_seed_gives_another_week(self, member):
        pool()
        a = [s["recipe_id"] for s in propose(member, seed=1).json()["slots"]]
        b = [s["recipe_id"] for s in propose(member, seed=2).json()["slots"]]
        assert a != b

    def test_the_same_seed_gives_the_same_week(self, member):
        pool()
        assert propose(member, seed=1).json()["slots"] == propose(member, seed=1).json()["slots"]

    def test_month_is_four_weeks_without_repeating_if_possible(self, member):
        for i in range(20):
            recipe(f"Poisson {i}", "fish")
            recipe(f"Lentilles {i}", "legume")
            recipe(f"Poulet {i}", "poultry")
        b = propose(member, period="month").json()
        ids = [s["recipe_id"] for s in b["slots"]]
        assert len(ids) == 56 and len(set(ids)) == 56 and len(b["balance"]) == 4

    def test_a_small_catalog_repeats_rather_than_leaving_holes(self, member):
        recipe("Seul", "poultry")
        assert len(propose(member).json()["slots"]) == 14

    def test_no_recipe_at_all(self, member):
        b = propose(member).json()
        assert b["slots"] == [] and b["total_cost"] == 0


class TestCost:
    def test_estimates_from_the_cheapest_product_of_each_food(self, member):
        f = foods.create_food("Riz")
        priced(f, 4)  # 4 €/kg
        priced(f, 2, name="Moins cher")  # 2 €/kg
        recipe("Riz", ingredients=[(f, 200, "g")], servings=2)  # 100 g par personne
        s = propose(member).json()["slots"][0]
        assert s["cost"] == pytest.approx(0.40)  # 200 g pour 2 personnes à 2 €/kg

    def test_says_how_much_of_the_total_is_really_priced(self, member):
        known, unknown = foods.create_food("Riz"), foods.create_food("Safran")
        priced(known, 2)
        recipe("Riz", ingredients=[(known, 200, "g"), (unknown, 1, "g")])
        assert propose(member).json()["priced_share"] == 0.5

    def test_cheapest_mode_prefers_cheap_dishes(self, member):
        dear, cheap = foods.create_food("Homard"), foods.create_food("Lentilles")
        priced(dear, 60)
        priced(cheap, 2)
        for i in range(8):
            recipe(f"Cher {i}", "fish", ingredients=[(dear, 300, "g")])
            recipe(f"Pas cher {i}", "legume", ingredients=[(cheap, 100, "g")])
        balanced = propose(member, mode="balanced", seed=1).json()["total_cost"]
        cheapest = propose(member, mode="cheapest", seed=1).json()["total_cost"]
        assert cheapest <= balanced

    def test_a_budget_is_respected_when_possible(self, member):
        dear, cheap = foods.create_food("Homard"), foods.create_food("Lentilles")
        priced(dear, 60)
        priced(cheap, 2)
        for i in range(10):
            recipe(f"Cher {i}", "fish", ingredients=[(dear, 300, "g")])
            recipe(f"Sardines {i}", "fish", ingredients=[(cheap, 100, "g")])
            recipe(f"Pas cher {i}", "legume", ingredients=[(cheap, 100, "g")])
        b = propose(member, budget=30).json()
        assert b["total_cost"] <= 30 and b["over_budget"] is False

    def test_balance_wins_over_the_budget(self, member):
        dear, cheap = foods.create_food("Homard"), foods.create_food("Lentilles")
        priced(dear, 60)
        priced(cheap, 2)
        for i in range(10):
            recipe(f"Cher {i}", "fish", ingredients=[(dear, 300, "g")])
            recipe(f"Pas cher {i}", "legume", ingredients=[(cheap, 100, "g")])
        b = propose(member, budget=30).json()
        assert b["balance"][0]["fish"] == 2 and b["over_budget"] is True  # sain d'abord, et on le dit

    def test_says_when_the_budget_cannot_be_met(self, member):
        dear = foods.create_food("Homard")
        priced(dear, 60)
        recipe("Cher", "fish", ingredients=[(dear, 300, "g")])
        b = propose(member, budget=1).json()
        assert b["over_budget"] is True


class TestQuality:
    @pytest.mark.parametrize(
        "tags, ready",
        [
            (["en:meals", "en:pasta-dishes"], True),
            (["en:instant-noodles"], True),
            (["en:frozen-ready-made-meals"], True),
            (["en:pastas"], False),
            ([], False),
        ],
    )
    def test_recognises_ready_meals(self, tags, ready):
        assert ready_meal_from(tags) is ready

    def test_imported_ready_meals_are_not_used_for_prices(self, member):
        f = foods.create_food("Carbonara")
        priced(f, 1, name="Pot importé", ready_meal=True, made_in="Italie")
        priced(f, 9, name="Frais")
        recipe("Pâtes", ingredients=[(f, 1000, "g")], servings=2)
        assert propose(member).json()["slots"][0]["cost"] == pytest.approx(9.0)  # 1 kg à 9 €/kg, pas le pot à 1 €

    def test_a_ready_meal_made_in_the_country_is_tolerated(self):
        Household.objects.create(name="H", habits={"country": "France"})
        p = Product(name="X", ready_meal=True, made_in="France, Guadeloupe")
        assert menus.acceptable(p, "France") is True

    def test_unknown_origin_counts_as_imported(self):
        assert menus.acceptable(Product(name="X", ready_meal=True, made_in=""), "France") is False

    def test_another_country_gets_another_rule(self):
        p = Product(name="X", ready_meal=True, made_in="France")
        assert menus.acceptable(p, "Belgique") is False

    def test_ordinary_products_are_always_fine(self):
        assert menus.acceptable(Product(name="X"), "France") is True

    def test_imported_ready_meals_are_hidden_from_the_choices(self, member):
        from apps.inventory.models import StockItem, StockMovement

        f = foods.create_food("Carbonara")
        good, bad = priced(f, 3, name="Bon"), priced(f, 1, name="Pot", ready_meal=True, made_in="Italie")
        for p in (good, bad):
            StockMovement.objects.create(item=StockItem.objects.create(household=home(), product=p, quantity=0), delta=1, reason="added")
        r = recipe("Pâtes", ingredients=[(f, 2000, "g")])
        assert [p["name"] for p in member.get_json(f"/recipes/{r.id}/missing").json()[0]["products"]] == ["Bon"]

    def test_correcting_a_product(self, member):
        p = Product.objects.create(name="X", quantity=1, unit="pc")
        r = member.put_json(f"/products/{p.id}/quality", {"ready_meal": True, "made_in": "France"})
        assert (r.json()["ready_meal"], r.json()["made_in"]) == (True, "France")

    def test_the_country_is_a_household_setting(self, member):
        h = member.get_json("/habits").json()
        assert h["country"] == "France"
        assert member.put_json("/habits", {**h, "country": "Belgique"}).json()["country"] == "Belgique"


class TestAlternatives:
    def test_offers_other_dishes_of_the_same_protein_first(self, member):
        pool()
        taken = [Recipe.objects.get(name="Poisson 0").id]
        rows = member.post_json("/menus/alternatives", {"recipe_id": taken[0], "taken": taken, "people": 2}).json()
        assert len(rows) >= 3 and taken[0] not in [r["recipe_id"] for r in rows]
        assert rows[0]["protein"] == "fish"


class TestApply:
    def test_fills_the_planner_and_creates_the_list(self, member):
        f = foods.create_food("Riz")
        a = recipe("Riz", ingredients=[(f, 400, "g")], servings=2)
        r = member.post_json("/menus/apply", {"start": START, "period": "week", "people": 2, "name": "Semaine 46", "slots": [{"day": START, "meal": "noon", "recipe_id": a.id}]})
        assert r.status_code == 201
        slot = MealSlot.objects.get()
        assert (slot.recipe, slot.people) == (a, 2)
        lst = ShoppingList.objects.get(name="Semaine 46")
        item = lst.items.get()
        assert (item.food, item.needed_amount) == (f, 400)
        assert r.json()["lists"] == [{"id": lst.id, "name": "Semaine 46"}]

    def test_never_replaces_a_planned_meal(self, member):
        a = recipe("A")
        MealSlot.objects.create(household=home(), day=START, meal="noon", label="Restaurant", people=2)
        member.post_json("/menus/apply", {"start": START, "period": "week", "people": 2, "name": "S", "slots": [{"day": START, "meal": "noon", "recipe_id": a.id}]})
        assert MealSlot.objects.get().label == "Restaurant"

    def test_unknown_recipe(self, member):
        r = member.post_json("/menus/apply", {"start": START, "period": "week", "people": 2, "name": "S", "slots": [{"day": START, "meal": "noon", "recipe_id": 999}]})
        assert r.status_code == 404

    def test_month_separates_the_pantry_from_fresh_weeks(self, member):
        rice, salad = foods.create_food("Riz"), foods.create_food("Salade")
        a = recipe("A", ingredients=[(rice, 100, "g"), (salad, 100, "g")])
        second_week = (date.fromisoformat(START) + timedelta(days=7)).isoformat()
        slots = [{"day": START, "meal": "noon", "recipe_id": a.id}, {"day": second_week, "meal": "noon", "recipe_id": a.id}]
        b = member.post_json("/menus/apply", {"start": START, "period": "month", "people": 2, "name": "Novembre", "slots": slots}).json()
        names = {x["name"]: ShoppingList.objects.get(id=x["id"]) for x in b["lists"]}
        assert sorted(names) == ["Novembre — fond", "Novembre — semaine 1", "Novembre — semaine 2"]
        base = names["Novembre — fond"].items.get()
        assert (base.food, base.needed_amount) == (rice, 200)  # le riz des deux semaines d'un coup
        assert names["Novembre — semaine 2"].items.get().food == salad


class TestPerishable:
    @pytest.mark.parametrize("name, fresh", [("Riz", False), ("Pâtes alimentaires", False), ("Huile d'olive", False), ("Lentilles", False), ("Salade", True), ("Poulet", True), ("Inconnu", True)])
    def test_groups_foods(self, name, fresh):
        assert menus.perishable(foods.create_food(name)) is fresh


class TestCalories:
    def test_the_proposal_estimates_per_person_and_per_day(self, member):
        recipe("A", kcal=600)
        b = propose(member).json()
        assert b["kcal_per_day"] == 1200 and b["kcal_target"] == 2000

    def test_the_target_can_be_changed(self, member):
        h = member.get_json("/habits").json()
        assert h["kcal_target"] == 2000
        member.put_json("/habits", {**h, "kcal_target": 1800})
        assert member.get_json("/habits").json()["kcal_target"] == 1800

    @pytest.mark.parametrize("value", [0, -5, 100000])
    def test_invalid_target(self, member, value):
        h = member.get_json("/habits").json()
        assert member.put_json("/habits", {**h, "kcal_target": value}).status_code == 422

    def test_the_planner_adds_up_each_day(self, member):
        a, b = recipe("A", kcal=600), recipe("B", kcal=700)
        MealSlot.objects.create(household=home(), day=START, meal="noon", recipe=a, people=2)
        MealSlot.objects.create(household=home(), day=START, meal="evening", recipe=b, people=2)
        MealSlot.objects.create(household=home(), day=START, meal="morning", label="Tartines", people=2)
        w = member.get_json("/planner", start=START).json()
        assert w["kcal_target"] == 2000
        assert w["kcal_by_day"][START] == {"kcal": 1300, "unknown": 1}

    def test_a_portion_of_leftovers_does_not_change_the_person_count(self, member):
        a = recipe("A", kcal=600)
        MealSlot.objects.create(household=home(), day=START, meal="noon", recipe=a, people=2, leftovers=1)
        assert member.get_json("/planner", start=START).json()["kcal_by_day"][START]["kcal"] == 600
