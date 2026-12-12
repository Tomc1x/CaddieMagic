from decimal import Decimal
from types import SimpleNamespace

import pytest

from apps.catalog.models import PriceReading, Product
from apps.core.testing import home, make_store
from apps.foods import measures, services
from apps.foods.measures import Amount
from apps.inventory.models import Reason, StockItem, StockMovement
from apps.receipts.models import Receipt, ReceiptLine
from apps.recipes.models import MealSlot, Recipe, RecipeIngredient
from apps.shopping.models import ListItem, ShoppingList

pytestmark = pytest.mark.django_db


def pack(quantity, unit):
    return SimpleNamespace(quantity=Decimal(str(quantity)), unit=unit)


class TestMeasures:
    @pytest.mark.parametrize(
        "quantity, unit, kind, value",
        [
            ("500", "g", "mass", "500"),
            ("1.5", "kg", "mass", "1500"),
            ("25", "cl", "volume", "250"),
            ("1", "L", "volume", "1000"),
            ("2", "", "piece", "2"),
            ("1", "tbsp", "volume", "15"),
            ("2", "cuillères à soupe", "volume", "30"),
            ("1", "c. à s.", "volume", "15"),
            ("1", "tsp", "volume", "5"),
            ("3", "cuillère à café", "volume", "15"),
            ("1", "cup", "volume", "240"),
            ("2", "cups", "volume", "480"),
        ],
    )
    def test_units(self, quantity, unit, kind, value):
        assert measures.parse(Decimal(quantity), unit) == Amount(kind, Decimal(value))

    @pytest.mark.parametrize("unit", ["cloves chopped", "thinly sliced", "pinch"])
    def test_what_does_not_measure_stays_unknown(self, unit):
        assert measures.parse(Decimal("1"), unit) is None

    def test_no_quantity(self):
        assert measures.parse(None, "g") is None

    def test_the_packs_needed_are_rounded_up_with_what_remains(self):
        p = measures.packs_for(Amount("mass", Decimal("500")), pack(250, "g"))
        assert (p.count, p.leftover, p.uncertain) == (2, None, False)
        p = measures.packs_for(Amount("mass", Decimal("300")), pack(250, "g"))
        assert (p.count, p.leftover, p.uncertain) == (2, Amount("mass", Decimal("200")), False)
        p = measures.packs_for(Amount("mass", Decimal("500")), pack(1, "kg"))
        assert (p.count, p.leftover) == (1, Amount("mass", Decimal("500")))

    def test_pieces_fill_their_box(self):
        p = measures.packs_for(Amount("piece", Decimal("7")), pack(6, "pc"))
        assert (p.count, p.leftover) == (2, Amount("piece", Decimal("5")))

    def test_a_volume_for_a_weight_is_only_an_estimate(self):
        p = measures.packs_for(Amount("volume", Decimal("300")), pack(250, "g"))
        assert (p.count, p.uncertain) == (2, True)

    def test_pieces_against_a_weight_cannot_be_computed(self):
        p = measures.packs_for(Amount("piece", Decimal("2")), pack(1, "kg"))
        assert (p.count, p.leftover, p.uncertain) == (1, None, True)

    def test_nothing_to_compute(self):
        p = measures.packs_for(None, pack(250, "g"))
        assert (p.count, p.uncertain) == (1, False)


def food(name):
    return services.create_food(name)


def product(name, quantity="250", unit="g", f=None, **over):
    return Product.objects.create(name=name, quantity=Decimal(quantity), unit=unit, food=f, food_certain=bool(f), **over)


def stock(p, qty=1, place=""):
    return StockItem.objects.create(household=home(), product=p, quantity=Decimal(str(qty)), place=place)


def bought(p, days_ago=1):
    item = StockItem.objects.filter(product=p).first() or stock(p, 0, place="old")
    m = StockMovement.objects.create(item=item, delta=Decimal("1"), reason=Reason.ADDED)
    return m


def recipe(f, quantity="300", unit="g", servings=2, name="Tarte"):
    r = Recipe.objects.create(name=name, servings=servings)
    RecipeIngredient.objects.create(recipe=r, name=f.name, quantity=Decimal(quantity) if quantity else None, unit=unit, food=f)
    return r


class TestRecipeNeeds:
    def test_says_how_much_is_missing(self, member):
        butter = food("Beurre")
        stock(product("Président", f=butter), qty=1)
        i = member.get_json(f"/recipes/{recipe(butter, '400').id}").json()["ingredients"][0]
        assert (i["have"], i["missing_amount"], i["missing_unit"], i["uncertain"]) == (False, 150.0, "g", False)

    def test_every_brand_of_a_food_counts(self, member):
        butter = food("Beurre")
        stock(product("Président", f=butter))
        stock(product("Marque verte", "500", f=butter))
        i = member.get_json(f"/recipes/{recipe(butter, '700').id}").json()["ingredients"][0]
        assert i["have"] is True and i["missing_amount"] is None

    def test_scaling_changes_what_is_missing(self, member):
        butter = food("Beurre")
        stock(product("Président", f=butter))
        i = member.get_json(f"/recipes/{recipe(butter, '200').id}", people=4).json()["ingredients"][0]
        assert (i["quantity"], i["missing_amount"]) == (400.0, 150.0)

    def test_a_different_food_never_counts(self, member):
        whole, skimmed = food("Lait entier"), food("Lait demi-écrémé")
        stock(product("Entier", "1", "L", f=whole), qty=3)
        i = member.get_json(f"/recipes/{recipe(skimmed, '100', 'ml').id}").json()["ingredients"][0]
        assert i["have"] is False

    def test_a_precise_food_answers_a_general_ingredient(self, member):
        milk, skimmed = food("Lait"), food("Lait demi-écrémé")
        skimmed.parent = milk
        skimmed.save()
        stock(product("Demi", "1", "L", f=skimmed))
        assert member.get_json(f"/recipes/{recipe(milk, '100', 'ml').id}").json()["ingredients"][0]["have"] is True

    def test_a_general_stock_answers_a_precise_ingredient(self, member):
        # en cuisine, du lait fait l'affaire pour « lait demi-écrémé » (comme des pâtes pour « spaghetti ») ; mais un seul niveau
        dairy, milk, skimmed = food("Produits laitiers"), food("Lait"), food("Lait demi-écrémé")
        milk.parent, skimmed.parent = dairy, milk
        milk.save()
        skimmed.save()
        stock(product("Lait", "1", "L", f=milk))
        assert member.get_json(f"/recipes/{recipe(skimmed, '100', 'ml').id}").json()["ingredients"][0]["have"] is True
        StockItem.objects.all().delete()
        stock(product("Crèmerie", "1", "L", f=dairy))
        assert member.get_json(f"/recipes/{recipe(skimmed, '100', 'ml').id}").json()["ingredients"][0]["have"] is False

    def test_what_cannot_be_compared_is_flagged(self, member):
        butter = food("Beurre")
        stock(product("Président", f=butter))
        i = member.get_json(f"/recipes/{recipe(butter, '2', 'tbsp').id}").json()["ingredients"][0]
        assert i["have"] is True and i["uncertain"] is True

    def test_an_unknown_unit_is_flagged_with_its_text(self, member):
        garlic = food("Ail")
        i = member.get_json(f"/recipes/{recipe(garlic, '8', 'cloves chopped').id}").json()["ingredients"][0]
        assert i["have"] is False and i["uncertain"] is True and i["missing_amount"] is None


class TestChoices:
    def test_proposes_products_already_bought_even_if_finished(self, member):
        butter = food("Beurre")
        gone = product("Président", f=butter)
        bought(gone)
        StockItem.objects.filter(product=gone).update(quantity=0)
        product("Jamais acheté", f=butter)
        b = member.get_json(f"/recipes/{recipe(butter, '400').id}/missing").json()
        assert len(b) == 1 and b[0]["food"]["name"] == "Beurre"
        assert (b[0]["amount"], b[0]["unit"]) == (400.0, "g")
        assert [(p["name"], p["packs"]) for p in b[0]["products"]] == [("Président", 2)]

    def test_a_receipt_also_counts_as_bought_most_recent_first(self, member):
        butter = food("Beurre")
        old, recent = product("Ancien", f=butter), product("Récent", f=butter)
        r = Receipt.objects.create(household=home(), purchased_on="2026-01-01", status="confirmed")
        ReceiptLine.objects.create(receipt=r, label="x", price=1, product=old, decision="accepted")
        r2 = Receipt.objects.create(household=home(), purchased_on="2026-03-01", status="confirmed")
        ReceiptLine.objects.create(receipt=r2, label="y", price=1, product=recent, decision="accepted")
        b = member.get_json(f"/recipes/{recipe(butter).id}/missing").json()
        assert [p["name"] for p in b[0]["products"]] == ["Récent", "Ancien"]

    def test_a_draft_receipt_does_not_count(self, member):
        butter = food("Beurre")
        p = product("Brouillon", f=butter)
        r = Receipt.objects.create(household=home(), purchased_on="2026-01-01")
        ReceiptLine.objects.create(receipt=r, label="x", price=1, product=p, decision="accepted")
        assert member.get_json(f"/recipes/{recipe(butter).id}/missing").json()[0]["products"] == []

    def test_shows_the_price_of_each_product(self, member):
        butter = food("Beurre")
        p = product("Président", f=butter)
        bought(p)
        PriceReading.objects.create(product=p, store=make_store(name="Nord"), price=Decimal("2.50"))
        row = member.get_json(f"/recipes/{recipe(butter).id}/missing").json()[0]["products"][0]
        assert (row["price"], row["unit_price"], row["unit_label"]) == (2.5, 10.0, "/kg")

    def test_what_is_at_home_is_not_listed(self, member):
        butter = food("Beurre")
        stock(product("Président", "1", "kg", f=butter))
        assert member.get_json(f"/recipes/{recipe(butter).id}/missing").json() == []


class TestToList:
    def lst(self):
        return ShoppingList.objects.create(household=home(), name="Samedi")

    def test_the_chosen_product_arrives_with_its_packs(self, member):
        butter = food("Beurre")
        p = product("Président", f=butter)
        r, lst = recipe(butter, "400"), self.lst()
        res = member.post_json(f"/recipes/{r.id}/to-list", {"list_id": lst.id, "choices": [{"name": "Beurre", "product_id": p.id}]})
        assert res.json()["added"] == 1
        item = lst.items.get()
        assert (item.product, item.quantity, item.food, item.needed_amount, item.needed_kind) == (p, 2, butter, 400, "mass")

    def test_without_a_choice_the_food_stays_without_a_brand(self, member):
        butter = food("Beurre")
        r, lst = recipe(butter, "400"), self.lst()
        member.post_json(f"/recipes/{r.id}/to-list", {"list_id": lst.id})
        item = lst.items.get()
        assert (item.product, item.food, item.label, item.needed_amount) == (None, butter, "Beurre", 400)

    def test_only_what_is_missing_is_requested(self, member):
        butter = food("Beurre")
        stock(product("Président", f=butter))
        r, lst = recipe(butter, "400"), self.lst()
        member.post_json(f"/recipes/{r.id}/to-list", {"list_id": lst.id})
        assert lst.items.get().needed_amount == 150

    def test_two_recipes_add_up_on_the_same_line(self, member):
        butter = food("Beurre")
        p = product("Président", f=butter)
        lst = self.lst()
        member.post_json(f"/recipes/{recipe(butter, '200').id}/to-list", {"list_id": lst.id, "choices": [{"name": "Beurre", "product_id": p.id}]})
        member.post_json(f"/recipes/{recipe(butter, '150', name='B').id}/to-list", {"list_id": lst.id, "choices": [{"name": "Beurre", "product_id": p.id}]})
        item = lst.items.get()
        assert (item.needed_amount, item.quantity) == (350, 2)

    def test_generic_lines_add_up_too(self, member):
        butter = food("Beurre")
        lst = self.lst()
        member.post_json(f"/recipes/{recipe(butter, '200').id}/to-list", {"list_id": lst.id})
        member.post_json(f"/recipes/{recipe(butter, '300', name='B').id}/to-list", {"list_id": lst.id})
        assert lst.items.get().needed_amount == 500

    def test_pieces_become_the_quantity(self, member):
        eggs = food("Oeuf")
        r, lst = recipe(eggs, "3", ""), self.lst()
        member.post_json(f"/recipes/{r.id}/to-list", {"list_id": lst.id})
        item = lst.items.get()
        assert (item.quantity, item.needed_kind) == (3, "piece")

    def test_keeps_the_recipe_wording_when_it_cannot_be_measured(self, member):
        garlic = food("Ail")
        r, lst = recipe(garlic, "8", "cloves chopped"), self.lst()
        member.post_json(f"/recipes/{r.id}/to-list", {"list_id": lst.id})
        item = lst.items.get()
        assert item.needed_amount is None and item.needed_note == "8 cloves chopped"

    def test_shows_on_the_list(self, member):
        butter = food("Beurre")
        p = product("Président", f=butter)
        r, lst = recipe(butter, "300"), self.lst()
        member.post_json(f"/recipes/{r.id}/to-list", {"list_id": lst.id, "choices": [{"name": "Beurre", "product_id": p.id}]})
        i = member.get_json(f"/lists/{lst.id}").json()["items"][0]
        assert (i["food_id"], i["needed_amount"], i["needed_unit"], i["leftover_amount"]) == (butter.id, 300.0, "g", 200.0)


class TestWeekNeeds:
    def test_recipes_add_up_before_looking_at_the_stock(self, member):
        butter = food("Beurre")
        stock(product("Président", "500", f=butter))
        for i, day in enumerate(("2026-11-03", "2026-11-04")):
            MealSlot.objects.create(household=home(), day=day, meal="evening", recipe=recipe(butter, "300", name=f"R{i}"), people=2)
        member.post_json("/planner/shopping-list", {"start": "2026-11-02", "name": "S"})
        assert ListItem.objects.get().needed_amount == 100  # chacune tient seule, pas les deux

    def test_the_week_keeps_foods_without_a_brand(self, member):
        butter = food("Beurre")
        MealSlot.objects.create(household=home(), day="2026-11-03", meal="evening", recipe=recipe(butter), people=2)
        member.post_json("/planner/shopping-list", {"start": "2026-11-02", "name": "S"})
        item = ListItem.objects.get()
        assert (item.food, item.product, item.needed_amount) == (butter, None, 300)


class TestScanReplaces:
    def setup_item(self, amount="500", kind="mass"):
        butter = food("Beurre")
        lst = ShoppingList.objects.create(household=home(), name="Samedi")
        item = ListItem.objects.create(list=lst, food=butter, label="Beurre", needed_amount=Decimal(amount), needed_kind=kind)
        return butter, lst, item

    def test_the_scan_finds_the_line_and_says_how_many_to_take(self, member):
        butter, lst, item = self.setup_item()
        p = product("Président", f=butter)
        b = member.get_json(f"/products/{p.id}/list-needs").json()
        assert len(b) == 1
        assert (b[0]["list_id"], b[0]["item_id"], b[0]["item_name"], b[0]["packs"], b[0]["needed_amount"], b[0]["needed_unit"]) == (lst.id, item.id, "Beurre", 2, 500.0, "g")

    def test_says_what_will_remain(self, member):
        butter, _, _ = self.setup_item()
        p = product("Pot", "1", "kg", f=butter)
        b = member.get_json(f"/products/{p.id}/list-needs").json()[0]
        assert (b["packs"], b["leftover_amount"], b["leftover_unit"]) == (1, 500.0, "g")

    def test_other_foods_and_archived_lists_are_ignored(self, member):
        butter, lst, _ = self.setup_item()
        other = product("Lait", "1", "L", f=food("Lait"))
        assert member.get_json(f"/products/{other.id}/list-needs").json() == []
        lst.archived = True
        lst.save()
        assert member.get_json(f"/products/{product('P', f=butter).id}/list-needs").json() == []

    def test_a_line_with_a_product_is_not_a_need(self, member):
        butter, lst, item = self.setup_item()
        p = product("Président", f=butter)
        item.product = p
        item.save()
        assert member.get_json(f"/products/{p.id}/list-needs").json() == []

    def test_the_product_replaces_the_food_entirely(self, member):
        butter, lst, item = self.setup_item()
        p = product("Président", f=butter)
        r = member.post_json(f"/lists/{lst.id}/items/{item.id}/replace", {"product_id": p.id, "quantity": 2})
        assert r.status_code == 200
        item.refresh_from_db()
        assert (item.product, item.quantity, item.label) == (p, 2, "Président")
        assert lst.items.count() == 1
        assert r.json()["name"] == "Président" and r.json()["quantity"] == 2.0

    def test_joins_a_line_already_holding_that_product(self, member):
        butter, lst, item = self.setup_item()
        p = product("Président", f=butter)
        ListItem.objects.create(list=lst, product=p, label="Président", quantity=1)
        member.post_json(f"/lists/{lst.id}/items/{item.id}/replace", {"product_id": p.id, "quantity": 2})
        assert lst.items.get().quantity == 3

    @pytest.mark.parametrize("quantity", [0, -1])
    def test_validation(self, member, quantity):
        butter, lst, item = self.setup_item()
        p = product("Président", f=butter)
        assert member.post_json(f"/lists/{lst.id}/items/{item.id}/replace", {"product_id": p.id, "quantity": quantity}).status_code == 422

    def test_unknown_product(self, member):
        _, lst, item = self.setup_item()
        assert member.post_json(f"/lists/{lst.id}/items/{item.id}/replace", {"product_id": 999, "quantity": 1}).status_code == 404


