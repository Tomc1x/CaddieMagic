"""Ce qui compte comme « à la maison » pour une recette : familles d'aliments, basiques, faux positifs."""

from decimal import Decimal

import pytest

from apps.catalog.models import Product
from apps.core.testing import home
from apps.foods.services import create_food
from apps.inventory.models import StockItem
from apps.recipes.management.commands.load_house_recipes import load
from apps.recipes.models import Recipe, RecipeIngredient
from apps.recipes.services import availability, load_stock

pytestmark = pytest.mark.django_db


@pytest.fixture
def foods(household):
    f = {}
    f["meat"] = create_food("Viande", name_en="Meat")
    f["pork"] = create_food("Viande de porc", name_en="Pork meat", parent=f["meat"])
    f["bacon"] = create_food("Bacon", name_en="Bacon", parent=f["pork"])
    f["lardon"] = create_food("Lardons", name_en="Lardon", parent=f["bacon"])
    f["smoked"] = create_food("Lardon fumé", name_en="Smoked lardoons", parent=f["lardon"])
    f["sausage"] = create_food("Saucisse de porc", name_en="Pork sausage", parent=f["meat"])
    f["dairy"] = create_food("Produits laitiers", name_en="Dairy")
    f["cream"] = create_food("Crème", name_en="Cream", parent=f["dairy"])
    f["whole"] = create_food("Crème entière", name_en="Whole cream", parent=f["cream"])
    f["heavy"] = create_food("Crème épaisse", name_en="Heavy cream", parent=f["cream"])
    f["cheese"] = create_food("Fromage", name_en="Cheese", parent=f["dairy"])
    f["cream_cheese"] = create_food("Fromage frais", name_en="Cream cheese", parent=f["cheese"])
    f["dough"] = create_food("Pâte", name_en="Dough")
    f["pasta"] = create_food("Pâtes alimentaires", name_en="Pasta", parent=f["dough"])
    f["egg"] = create_food("Œuf", name_en="Egg")
    f["fresh_egg"] = create_food("Œuf frais", name_en="Fresh egg", parent=f["egg"])
    f["free_range"] = create_food("Œufs plein air", parent=f["fresh_egg"])
    f["fettuccine"] = create_food("Fettuccine")  # isolé, créé à l'import d'une recette
    f["garlic"] = create_food("Ail", name_en="Garlic")
    f["salt"] = create_food("Sel", name_en="Salt")
    return f


def have(name, food, *stocked):
    """`stocked` : (nom du produit, aliment ou None)."""
    for i, (pname, pfood) in enumerate(stocked):
        p = Product.objects.create(name=pname, quantity=Decimal(1), unit="pc", food=pfood)
        StockItem.objects.create(household=home(), product=p, quantity=1, place=str(i))
    r = Recipe.objects.create(name="R")
    ing = RecipeIngredient.objects.create(recipe=r, name=name, food=food)
    return availability(ing, Decimal(1), load_stock(home())).have


def test_a_more_precise_food_answers_at_any_depth(foods):
    assert have("Bacon", foods["bacon"], ("Lardons fumés", foods["smoked"]))
    assert have("Egg", foods["egg"], ("12 œufs plein air", foods["free_range"]))


def test_siblings_of_a_precise_family_are_interchangeable(foods):
    assert have("Heavy cream", foods["heavy"], ("La Crème Entière 30%", foods["whole"]))


def test_but_not_siblings_under_a_broad_root(foods):
    assert not have("Bacon", foods["bacon"], ("Knacki", foods["sausage"]))


def test_generic_pasta_answers_a_precise_or_isolated_pasta(foods):
    assert have("Fettuccine", foods["fettuccine"], ("Pâtes", foods["pasta"]))
    assert have("Fettuccine", foods["fettuccine"], ("Macaroni", None))


def test_two_foods_with_the_same_name_are_the_same(foods):
    from_recipe = create_food("Penne rigate")
    from_scan = create_food("Pâtes penne", name_en="Penne rigate")
    assert have("Penne rigate", from_recipe, ("Penne", from_scan))


def test_cream_cheese_is_not_cream(foods):
    assert not have("Heavy cream", foods["heavy"], ("Philadelphia", foods["cream_cheese"]))


def test_a_word_hidden_in_a_long_product_name_is_not_enough(foods):
    assert not have("Garlic", foods["garlic"], ("Boursin Salade Ail & Fines Herbes", None))
    assert have("Garlic", foods["garlic"], ("Ail blanc", None))


def test_basics_never_block_a_recipe(foods):
    assert have("Salt", foods["salt"])
    assert have("Black Pepper", None)
    assert have("Olive Oil", None)
    assert not have("Garlic", foods["garlic"])


def test_house_recipes_are_loaded_once_and_cookable_with_a_usual_stock(foods, member):
    assert load() == 12
    assert load() == 0
    r = Recipe.objects.get(source="caddiemagic", external_id="pates-creme-lardons")
    assert r.household is None and r.name_fr == "Pâtes à la crème et aux lardons"
    for name, food in (("Pâtes", foods["pasta"]), ("Lardons fumés", foods["smoked"]), ("Crème entière", foods["whole"])):
        p = Product.objects.create(name=name, quantity=Decimal(500), unit="g", food=food)
        StockItem.objects.create(household=home(), product=p, quantity=1)
    rows = member.get_json("/recipes", cookable="true").json()
    assert "Pâtes à la crème et aux lardons" in [x["name"] for x in rows]


def test_shortcrust_pastry_is_not_pasta(foods):
    assert not have("Pâte brisée", create_food("Pâte brisée"), ("Pates", foods["pasta"]))


def test_a_box_of_12_eggs_counts_12_eggs(foods):
    p = Product.objects.create(
        name="12 OEUFS FRAIS de poules élevées en plein air", quantity=Decimal(1), unit="pc", food=foods["free_range"]
    )
    StockItem.objects.create(household=home(), product=p, quantity=1)
    r = Recipe.objects.create(name="Omelette")
    ing = RecipeIngredient.objects.create(recipe=r, name="Œufs", quantity=Decimal(3), unit="", food=foods["egg"])
    assert availability(ing, Decimal(1), load_stock(home())).have
