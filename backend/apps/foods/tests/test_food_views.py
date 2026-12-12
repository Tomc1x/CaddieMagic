from datetime import date
from decimal import Decimal

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile

from apps.catalog.models import PriceReading, Product
from apps.core.testing import home, make_store
from apps.foods import services
from apps.inventory.models import StockItem, StockMovement
from apps.receipts.models import ReceiptAlias
from apps.recipes.models import MealSlot, Recipe, RecipeIngredient
from apps.shopping.models import ListItem, ShoppingList
from apps.stores.models import Aisle, ProductAisle

pytestmark = pytest.mark.django_db
TODAY = date.today()


def food(name, **over):
    return services.create_food(name, **over)


def product(name, quantity="250", unit="g", f=None, **over):
    return Product.objects.create(name=name, quantity=Decimal(quantity), unit=unit, food=f, food_certain=bool(f), **over)


def stock(p, qty=1, place=""):
    return StockItem.objects.create(household=home(), product=p, quantity=Decimal(str(qty)), place=place)


def recipe(f, quantity="300", unit="g", servings=2, name="Tarte"):
    r = Recipe.objects.create(name=name, servings=servings)
    RecipeIngredient.objects.create(recipe=r, name=f.name, quantity=Decimal(quantity) if quantity else None, unit=unit, food=f)
    return r


class TestStockByFood:
    def test_adds_up_every_brand(self, member):
        butter = food("Beurre")
        stock(product("A", f=butter), qty=2)
        stock(product("B", "500", f=butter))
        rows = member.get_json("/stock/foods").json()
        assert [(r["name"], r["total_amount"], r["total_unit"], r["product_count"]) for r in rows] == [("Beurre", 1000.0, "g", 2)]

    def test_each_stock_line_names_its_food(self, member):
        butter = food("Beurre")
        stock(product("A", f=butter))
        row = member.get_json("/stock").json()[0]
        assert (row["food_id"], row["food_name"]) == (butter.id, "Beurre")

    def test_a_threshold_on_the_food(self, member):
        butter = food("Beurre")
        stock(product("A", f=butter), qty=1)
        stock(product("B", f=butter), qty=1)
        assert member.put_json(f"/foods/{butter.id}/minimum", {"amount": 1, "unit": "kg"}).status_code == 200
        row = member.get_json("/stock/foods").json()[0]
        assert (row["min_amount"], row["low"]) == (1000.0, True)
        member.put_json(f"/foods/{butter.id}/minimum", {"amount": 400, "unit": "g"})
        assert member.get_json("/stock/foods").json()[0]["low"] is False

    def test_a_food_entirely_finished_stays_visible_when_it_has_a_threshold(self, member):
        butter = food("Beurre")
        member.put_json(f"/foods/{butter.id}/minimum", {"amount": 100, "unit": "g"})
        row = member.get_json("/stock/foods").json()[0]
        assert (row["total_amount"], row["low"]) == (0.0, True)

    def test_removing_the_threshold(self, member):
        butter = food("Beurre")
        member.put_json(f"/foods/{butter.id}/minimum", {"amount": 100, "unit": "g"})
        member.put_json(f"/foods/{butter.id}/minimum", {"amount": None, "unit": "g"})
        assert member.get_json("/stock/foods").json() == []

    def test_alert_and_next_trip_use_the_food_threshold(self, member):
        butter = food("Beurre")
        stock(product("A", f=butter))
        member.put_json(f"/foods/{butter.id}/minimum", {"amount": 500, "unit": "g"})
        low = [a for a in member.get_json("/alerts").json() if a["kind"] == "low"]
        assert low == [{**low[0], "name": "Beurre", "link": f"/foods/{butter.id}"}]
        item = member.get_json("/next-trip").json()["items"][0]
        assert (item["name"], item["reason"], item["product_id"]) == ("Beurre", "low", None)

    def test_accepting_the_trip_requests_what_brings_back_to_the_threshold(self, member):
        butter = food("Beurre")
        stock(product("A", f=butter))
        member.put_json(f"/foods/{butter.id}/minimum", {"amount": 500, "unit": "g"})
        lid = member.post_json("/next-trip/accept", {"name": "Next"}).json()["list_id"]
        item = ListItem.objects.get(list_id=lid)
        assert (item.food, item.needed_amount) == (butter, 250)

    def test_next_trip_skips_a_food_already_on_a_list(self, member):
        butter = food("Beurre")
        member.put_json(f"/foods/{butter.id}/minimum", {"amount": 500, "unit": "g"})
        ListItem.objects.create(list=ShoppingList.objects.create(household=home(), name="L"), food=butter, label="Beurre")
        assert member.get_json("/next-trip").json()["items"] == []


class TestOverview:
    def test_compares_brands_by_the_kilo(self, member):
        butter = food("Beurre")
        small, big = product("Petit", "250", f=butter), product("Grand", "1", "kg", f=butter)
        store = make_store(name="Nord")
        PriceReading.objects.create(product=small, store=store, price=Decimal("2.50"))  # 10 €/kg
        PriceReading.objects.create(product=big, store=store, price=Decimal("8.00"))  # 8 €/kg
        b = member.get_json(f"/foods/{butter.id}/overview").json()
        assert b["cheapest_product_id"] == big.id
        row = next(p for p in b["products"] if p["id"] == big.id)
        assert (row["unit_price"], row["unit_label"], row["store_name"], row["bought"]) == (8.0, "/kg", "Nord", False)

    def test_only_comparable_units_are_ranked(self, member):
        eggs = food("Oeuf")
        a, b = product("Boîte", "6", "pc", f=eggs), product("Poudre", "100", "g", f=eggs)
        store = make_store(name="Nord")
        PriceReading.objects.create(product=a, store=store, price=Decimal("3.00"))
        PriceReading.objects.create(product=b, store=store, price=Decimal("1.00"))
        assert member.get_json(f"/foods/{eggs.id}/overview").json()["cheapest_product_id"] is None

    def test_says_what_is_at_home_and_what_was_bought(self, member):
        butter = food("Beurre")
        p = product("A", f=butter)
        item = stock(p, qty=2)
        StockMovement.objects.create(item=item, delta=Decimal("2"), reason="added")
        b = member.get_json(f"/foods/{butter.id}/overview").json()
        assert (b["total_amount"], b["total_unit"], b["products"][0]["bought"]) == (500.0, "g", True)
        assert b["products"][0]["last_bought"] == TODAY.isoformat()

    def test_a_product_without_price(self, member):
        butter = food("Beurre")
        product("A", f=butter)
        assert member.get_json(f"/foods/{butter.id}/overview").json()["products"][0]["unit_price"] is None


class TestStaples:
    def test_a_staple_is_always_at_home(self, member):
        salt = food("Sel", staple=True)
        i = member.get_json(f"/recipes/{recipe(salt, '5').id}").json()["ingredients"][0]
        assert (i["have"], i["staple"]) == (True, True)

    def test_never_requested(self, member):
        salt = food("Sel", staple=True)
        r = recipe(salt, "5")
        assert member.get_json(f"/recipes/{r.id}/missing").json() == []
        lst = ShoppingList.objects.create(household=home(), name="L")
        assert member.post_json(f"/recipes/{r.id}/to-list", {"list_id": lst.id}).json()["added"] == 0
        MealSlot.objects.create(household=home(), day="2026-11-03", meal="evening", recipe=r, people=2)
        member.post_json("/planner/shopping-list", {"start": "2026-11-02", "list_id": lst.id})
        assert lst.items.count() == 0

    def test_cooking_with_a_staple_reports_nothing_missing(self, member):
        salt = food("Sel", staple=True)
        assert member.post_json(f"/recipes/{recipe(salt, '5').id}/cook", {"people": 2}).json() == {"used": 0, "not_found": []}


class TestSubstitutes:
    def test_declared_by_hand_and_shown_when_at_home(self, member):
        butter, margarine = food("Beurre"), food("Margarine")
        assert member.put_json(f"/foods/{butter.id}/substitutes", {"food_ids": [margarine.id]}).status_code == 200
        stock(product("M", f=margarine))
        i = member.get_json(f"/recipes/{recipe(butter).id}").json()["ingredients"][0]
        assert i["have"] is False  # jamais automatique : on informe seulement
        assert i["substitutes"] == ["Margarine"]

    def test_works_both_ways(self, member):
        butter, margarine = food("Beurre"), food("Margarine")
        member.put_json(f"/foods/{butter.id}/substitutes", {"food_ids": [margarine.id]})
        assert member.get_json(f"/foods/{margarine.id}/overview").json()["substitutes"] == [{"id": butter.id, "name": "Beurre"}]

    def test_not_shown_when_not_at_home(self, member):
        butter, margarine = food("Beurre"), food("Margarine")
        member.put_json(f"/foods/{butter.id}/substitutes", {"food_ids": [margarine.id]})
        assert member.get_json(f"/recipes/{recipe(butter).id}").json()["ingredients"][0]["substitutes"] == []

    def test_refuses_itself(self, member):
        butter = food("Beurre")
        assert member.put_json(f"/foods/{butter.id}/substitutes", {"food_ids": [butter.id]}).status_code == 422


class TestInheritedAisles:
    def test_a_food_without_a_brand_goes_to_the_aisle_of_its_products(self, member):
        butter = food("Beurre")
        store = make_store(name="Nord")
        aisle = Aisle.objects.create(store=store, name="Frais", position=3)
        ProductAisle.objects.create(store=store, product=product("A", f=butter), aisle=aisle)
        lst = ShoppingList.objects.create(household=home(), name="L", store=store)
        ListItem.objects.create(list=lst, food=butter, label="Beurre")
        assert member.get_json(f"/lists/{lst.id}").json()["items"][0]["aisle"] == "Frais"

    def test_a_new_product_inherits_it_too(self, member):
        butter = food("Beurre")
        store = make_store(name="Nord")
        aisle = Aisle.objects.create(store=store, name="Frais", position=3)
        ProductAisle.objects.create(store=store, product=product("A", f=butter), aisle=aisle)
        lst = ShoppingList.objects.create(household=home(), name="L", store=store)
        ListItem.objects.create(list=lst, product=product("Nouveau", f=butter), label="Nouveau")
        assert member.get_json(f"/lists/{lst.id}").json()["items"][0]["aisle"] == "Frais"

    def test_its_own_aisle_wins(self, member):
        butter = food("Beurre")
        store = make_store(name="Nord")
        a, b = Aisle.objects.create(store=store, name="Frais", position=1), Aisle.objects.create(store=store, name="Bio", position=2)
        ProductAisle.objects.create(store=store, product=product("A", f=butter), aisle=a)
        mine = product("B", f=butter)
        ProductAisle.objects.create(store=store, product=mine, aisle=b)
        lst = ShoppingList.objects.create(household=home(), name="L", store=store)
        ListItem.objects.create(list=lst, product=mine, label="B")
        assert member.get_json(f"/lists/{lst.id}").json()["items"][0]["aisle"] == "Bio"


class TestReceiptByFood:
    IMAGE = b"\x89PNG\r\n\x1a\n fake"

    def upload(self, member, lst, monkeypatch, text):
        monkeypatch.setattr("apps.receipts.api.read_image", lambda data: text)
        r = member.post(f"/api/lists/{lst.id}/receipts", {"image": SimpleUploadedFile("t.png", self.IMAGE, content_type="image/png")})
        return r.json()

    def test_a_learned_label_finds_the_line_without_a_brand(self, member, monkeypatch):
        butter = food("Beurre")
        p = product("Président 250", f=butter)
        ReceiptAlias.objects.create(household=home(), text="pres dx", product=p)
        lst = ShoppingList.objects.create(household=home(), name="L")
        item = ListItem.objects.create(list=lst, food=butter, label="Beurre")
        line = self.upload(member, lst, monkeypatch, "PRES DX 2,35\nTOTAL 2,35")["lines"][0]
        assert line["list_item_id"] == item.id and line["state"] == "to_check" and line["product"]["id"] == p.id

    def test_confirming_replaces_the_food_and_fills_the_stock(self, member, monkeypatch):
        butter = food("Beurre")
        p = product("Président", f=butter)
        ReceiptAlias.objects.create(household=home(), text="pres dx", product=p)
        lst = ShoppingList.objects.create(household=home(), name="L")
        ListItem.objects.create(list=lst, food=butter, label="Beurre")
        b = self.upload(member, lst, monkeypatch, "PRES DX 2,35\nTOTAL 2,35")
        member.put_json(f"/receipts/{b['id']}/lines/{b['lines'][0]['id']}", {"decision": "accepted"})
        assert member.post_json(f"/receipts/{b['id']}/confirm").json()["moved"] == 1
        assert StockItem.objects.get().product == p and lst.items.count() == 0

    def test_a_food_with_one_bought_product_is_recognised_by_its_name(self, member, monkeypatch):
        butter = food("Beurre doux")
        p = product("Beurre doux Président", f=butter)
        lst = ShoppingList.objects.create(household=home(), name="L")
        ListItem.objects.create(list=lst, food=butter, label="Beurre doux")
        line = self.upload(member, lst, monkeypatch, "BEURRE DOUX 2,35\nTOTAL 2,35")["lines"][0]
        assert line["product"]["id"] == p.id

    def test_the_size_on_the_receipt_picks_the_right_product(self, member, monkeypatch):
        butter = food("Beurre")
        product("Grand", "1", "kg", f=butter)
        small = product("Petit", "250", f=butter)
        lst = ShoppingList.objects.create(household=home(), name="L")
        ListItem.objects.create(list=lst, food=butter, label="Beurre")
        line = self.upload(member, lst, monkeypatch, "BEURRE 250G 2,35\nTOTAL 2,35")["lines"][0]
        assert line["product"]["id"] == small.id


