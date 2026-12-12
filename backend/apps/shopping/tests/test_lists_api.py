from datetime import date
from decimal import Decimal

import pytest

from apps.catalog.models import PriceReading, Product
from apps.core.testing import home, make_store
from apps.shopping.models import ListItem, ShoppingList

pytestmark = pytest.mark.django_db


def product(name="Semi-skimmed milk", **over):
    base = {"name": name, "quantity": Decimal("1"), "unit": "L"}
    base.update(over)
    return Product.objects.create(**base)


def price(p, s, value, on="2026-10-30"):
    return PriceReading.objects.create(product=p, store=s, price=Decimal(value), observed_on=date.fromisoformat(on))


@pytest.fixture
def shop(household):
    return ShoppingList.objects.create(household=home(), name="Saturday shop")


class TestLists:
    def test_requires_authentication(self, anon, shop):
        assert anon.get_json("/lists").status_code == 401
        assert anon.get_json(f"/lists/{shop.id}").status_code == 401

    def test_create_and_list_with_counters(self, member, member_user):
        r = member.post_json("/lists", {"name": "  Barbecue "})
        assert r.status_code == 201 and r.json()["name"] == "Barbecue" and r.json()["archived"] is False
        assert ShoppingList.objects.get().created_by == member_user
        lst = ShoppingList.objects.get()
        ListItem.objects.create(list=lst, label="Buns", quantity=1, checked=True)
        ListItem.objects.create(list=lst, label="Beer", quantity=1)
        row = member.get_json("/lists").json()[0]
        assert (row["item_count"], row["checked_count"]) == (2, 1)

    @pytest.mark.parametrize("payload", [{"name": "  "}, {"name": "x" * 121}])
    def test_create_validation(self, member, payload):
        assert member.post_json("/lists", payload).status_code == 422

    def test_archived_lists_are_separate(self, member, shop):
        ShoppingList.objects.create(household=home(), name="Old", archived=True)
        assert [x["name"] for x in member.get_json("/lists").json()] == ["Saturday shop"]
        assert [x["name"] for x in member.get_json("/lists", archived="true").json()] == ["Old"]

    def test_update_rename_store_archive(self, member, shop):
        s = make_store(name="Nord")
        r = member.put_json(f"/lists/{shop.id}", {"name": "Week 45", "store_id": s.id, "archived": True})
        assert r.status_code == 200
        shop.refresh_from_db()
        assert (shop.name, shop.store_id, shop.archived) == ("Week 45", s.id, True)
        assert member.put_json(f"/lists/{shop.id}", {"name": "X", "store_id": 9999}).status_code == 404
        assert member.put_json("/lists/9999", {"name": "X"}).status_code == 404

    def test_duplicate_copies_items_unchecked(self, member, shop):
        p = product()
        ListItem.objects.create(list=shop, product=p, quantity=2, checked=True)
        ListItem.objects.create(list=shop, label="Sponges", quantity=1)
        r = member.post_json(f"/lists/{shop.id}/duplicate")
        assert r.status_code == 201
        copy = ShoppingList.objects.get(id=r.json()["id"])
        assert copy.name == "Saturday shop (copy)" and copy.items.count() == 2 and not copy.items.filter(checked=True).exists()
        assert shop.items.filter(checked=True).count() == 1

    def test_delete_removes_items(self, member, shop):
        ListItem.objects.create(list=shop, label="X", quantity=1)
        assert member.delete_json(f"/lists/{shop.id}").status_code == 204
        assert ListItem.objects.count() == 0 and member.delete_json(f"/lists/{shop.id}").status_code == 404


class TestItems:
    def test_add_a_product_and_a_free_item(self, member, shop):
        p = product()
        r = member.post_json(f"/lists/{shop.id}/items", {"product_id": p.id, "quantity": 2})
        assert (
            r.status_code == 201
            and r.json()["name"] == "Semi-skimmed milk"
            and r.json()["quantity"] == 2.0
            and r.json()["product_id"] == p.id
        )
        r = member.post_json(f"/lists/{shop.id}/items", {"label": "  Dish sponges "})
        assert (
            r.status_code == 201 and r.json()["name"] == "Dish sponges" and r.json()["product_id"] is None and r.json()["quantity"] == 1.0
        )

    def test_items_carry_the_product_photo(self, member, shop):
        p = product("Yogurt", image_url="https://example.com/y.jpg")
        member.post_json(f"/lists/{shop.id}/items", {"product_id": p.id})
        member.post_json(f"/lists/{shop.id}/items", {"label": "Sponges"})
        by = {i["name"]: i for i in member.get_json(f"/lists/{shop.id}").json()["items"]}
        assert by["Yogurt"]["image_url"] == "https://example.com/y.jpg"
        assert by["Sponges"]["image_url"] == ""

    def test_adding_the_same_product_again_increases_the_quantity(self, member, shop):
        p = product()
        member.post_json(f"/lists/{shop.id}/items", {"product_id": p.id, "quantity": 1})
        r = member.post_json(f"/lists/{shop.id}/items", {"product_id": p.id, "quantity": 2})
        assert r.status_code == 201 and r.json()["quantity"] == 3.0 and shop.items.count() == 1

    @pytest.mark.parametrize(
        "payload",
        [{}, {"label": "  "}, {"label": "X", "quantity": 0}, {"label": "X", "quantity": 1000}, {"product_id": 1, "label": "both"}],
    )
    def test_validation(self, member, shop, payload):
        assert member.post_json(f"/lists/{shop.id}/items", payload).status_code == 422

    def test_unknown_product_or_list(self, member, shop):
        assert member.post_json(f"/lists/{shop.id}/items", {"product_id": 9999}).status_code == 404
        assert member.post_json("/lists/9999/items", {"label": "X"}).status_code == 404

    def test_check_uncheck_and_change_quantity(self, member, shop, member_user):
        item = ListItem.objects.create(list=shop, label="Buns", quantity=1)
        r = member.put_json(f"/lists/{shop.id}/items/{item.id}", {"checked": True})
        assert r.status_code == 200 and r.json()["checked"] is True
        r = member.put_json(f"/lists/{shop.id}/items/{item.id}", {"quantity": 12})
        assert r.json()["quantity"] == 12.0 and r.json()["checked"] is True  # un champ absent n'est pas modifié
        assert member.put_json(f"/lists/{shop.id}/items/{item.id}", {"quantity": 0}).status_code == 422
        assert member.put_json(f"/lists/{shop.id}/items/9999", {"checked": True}).status_code == 404

    def test_item_of_another_list_is_not_reachable(self, member, shop):
        other = ShoppingList.objects.create(household=home(), name="Other")
        item = ListItem.objects.create(list=other, label="X", quantity=1)
        assert member.put_json(f"/lists/{shop.id}/items/{item.id}", {"checked": True}).status_code == 404
        assert member.delete_json(f"/lists/{shop.id}/items/{item.id}").status_code == 404

    def test_delete_item(self, member, shop):
        item = ListItem.objects.create(list=shop, label="X", quantity=1)
        assert member.delete_json(f"/lists/{shop.id}/items/{item.id}").status_code == 204 and shop.items.count() == 0


class TestDetail:
    def test_items_come_with_product_info_and_the_aisle_of_the_chosen_store(self, member, shop):
        from apps.stores.models import Aisle, ProductAisle

        s = make_store(name="Centre")
        dairy = Aisle.objects.create(store=s, name="Dairy", position=2)
        veg = Aisle.objects.create(store=s, name="Veg", position=1)
        milk, apples = product(), product("Apples", quantity=Decimal("1"), unit="kg")
        ProductAisle.objects.create(store=s, product=milk, aisle=dairy)
        ProductAisle.objects.create(store=s, product=apples, aisle=veg)
        ListItem.objects.create(list=shop, product=milk, quantity=2)
        ListItem.objects.create(list=shop, product=apples, quantity=1.2)
        ListItem.objects.create(list=shop, label="Sponges", quantity=1)
        shop.store = s
        shop.save()
        d = member.get_json(f"/lists/{shop.id}").json()
        assert d["store_id"] == s.id
        by = {i["name"]: i for i in d["items"]}
        assert by["Semi-skimmed milk"]["aisle"] == "Dairy" and by["Semi-skimmed milk"]["aisle_position"] == 2
        assert by["Apples"]["aisle"] == "Veg" and by["Apples"]["unit"] == "kg"
        assert by["Sponges"]["aisle"] is None
        # ordre du parcours : Veg, Dairy, puis sans rayon
        assert [i["name"] for i in d["items"]] == ["Apples", "Semi-skimmed milk", "Sponges"]

    def test_estimate_for_the_chosen_store(self, member, shop):
        s = make_store(name="Centre")
        milk = product()
        price(milk, s, "1.10")
        price(milk, s, "1.15", "2026-11-02")
        ListItem.objects.create(list=shop, product=milk, quantity=2)
        ListItem.objects.create(list=shop, label="Sponges", quantity=1)
        shop.store = s
        shop.save()
        est = member.get_json(f"/lists/{shop.id}").json()["estimate"]
        assert est == {"total": 2.3, "priced": 1, "estimated": 0, "external": 0, "unknown": 1, "count": 2}

    def test_each_line_carries_its_total_at_the_chosen_store_when_a_price_is_known(self, member, shop):
        s = make_store(name="Centre")
        milk = product()
        price(milk, s, "1.15")
        ListItem.objects.create(list=shop, product=milk, quantity=2)
        ListItem.objects.create(list=shop, label="Sponges", quantity=1)
        shop.store = s
        shop.save()
        by = {i["name"]: i for i in member.get_json(f"/lists/{shop.id}").json()["items"]}
        assert by["Semi-skimmed milk"]["unit_price_here"] == 1.15 and by["Semi-skimmed milk"]["line_total"] == 2.3
        assert by["Sponges"]["line_total"] is None and by["Sponges"]["unit_price_here"] is None

    def test_no_store_no_estimate(self, member, shop):
        assert member.get_json(f"/lists/{shop.id}").json()["estimate"] is None


class TestStoreComparison:
    def setup_data(self, shop):
        centre, nord, bio = (make_store(name=n) for n in ("Centre", "Nord", "Bio"))
        milk, eggs = product(), product("Eggs", quantity=Decimal("6"), unit="pc")
        price(milk, centre, "1.15")
        price(milk, nord, "1.09")
        price(eggs, centre, "2.50")  # pas d'œufs relevés à Nord ni à Bio
        ListItem.objects.create(list=shop, product=milk, quantity=2)
        ListItem.objects.create(list=shop, product=eggs, quantity=1)
        ListItem.objects.create(list=shop, label="Sponges", quantity=1)
        return centre, nord, bio

    def test_ranks_stores_by_total_cost_estimating_missing_prices(self, member, shop):
        centre, nord, bio = self.setup_data(shop)
        rows = member.get_json(f"/lists/{shop.id}/stores").json()
        by = {r["store_id"]: r for r in rows}
        assert (by[centre.id]["total"], by[centre.id]["priced"], by[centre.id]["estimated"], by[centre.id]["unknown"]) == (4.8, 2, 0, 1)
        # Nord : lait 2×1,09 relevé + œufs estimés à 2,50 (moyenne des autres magasins) = 4,68
        assert (by[nord.id]["total"], by[nord.id]["priced"], by[nord.id]["estimated"]) == (4.68, 1, 1)
        # Bio : rien de relevé → tout estimé d'après la moyenne des autres : lait (1,15+1,09)/2×2 = 2,24 + œufs 2,50
        assert (by[bio.id]["total"], by[bio.id]["priced"], by[bio.id]["estimated"]) == (4.74, 0, 2)
        assert [r["store_id"] for r in rows] == [nord.id, bio.id, centre.id]  # du moins cher au plus cher
        assert rows[0]["savings_vs_most_expensive"] == 0.12

    def test_distance_is_included_when_a_position_is_given(self, member, shop):
        s = make_store(name="Lyon", latitude=Decimal("45.764"), longitude=Decimal("4.8357"))
        ListItem.objects.create(list=shop, label="X", quantity=1)
        r = member.get_json(f"/lists/{shop.id}/stores", lat=45.7578, lng=4.832).json()
        assert 0.5 < r[0]["distance_km"] < 1.0 and r[0]["store_id"] == s.id
        assert member.get_json(f"/lists/{shop.id}/stores").json()[0]["distance_km"] is None
        assert member.get_json(f"/lists/{shop.id}/stores", lat=45).status_code == 422

    def test_empty_list_or_no_store(self, member, shop):
        assert member.get_json(f"/lists/{shop.id}/stores").json() == []
        assert member.get_json("/lists/9999/stores").status_code == 404


class TestUnbrandedLines:
    """Une ligne « Beurre » sans marque est chiffrée d'après le beurre le moins cher relevé dans chaque magasin."""

    @pytest.fixture
    def butter(self, household):
        from apps.foods import services as food_rules

        food = food_rules.create_food("Beurre")
        north, south = make_store(name="Nord"), make_store(name="Sud")
        small = product("Beurre doux 250 g", quantity=Decimal("250"), unit="g", food=food)
        big = product("Beurre 500 g", quantity=Decimal("500"), unit="g", food=food)
        price(small, north, "2.00")  # 8 €/kg
        price(big, north, "3.00")  # 6 €/kg : le moins cher au kilo
        price(small, south, "2.50")  # 10 €/kg
        lst = ShoppingList.objects.create(household=home(), name="Courses")
        return food, north, south, lst

    def test_by_the_kilo_when_the_amount_is_known(self, member, butter):
        food, north, south, lst = butter
        ListItem.objects.create(list=lst, food=food, label="Beurre", quantity=1, needed_amount=Decimal("750"), needed_kind="mass")
        rows = {r["store_name"]: r for r in member.get_json(f"/lists/{lst.id}/stores").json()}
        assert rows["Nord"]["total"] == 4.5 and rows["Nord"]["priced"] == 1  # 750 g × 6 €/kg
        assert rows["Sud"]["total"] == 7.5 and rows["Sud"]["priced"] == 1  # 750 g × 10 €/kg
        assert rows["Nord"]["unknown"] == 0

    def test_by_the_pack_without_an_amount(self, member, butter):
        food, north, south, lst = butter
        ListItem.objects.create(list=lst, food=food, label="Beurre", quantity=2)
        rows = {r["store_name"]: r["total"] for r in member.get_json(f"/lists/{lst.id}/stores").json()}
        assert rows == {"Nord": 4.0, "Sud": 5.0}  # 2 × le conditionnement le moins cher

    def test_estimated_from_other_stores_when_none_here(self, member, butter):
        food, north, south, lst = butter
        make_store(name="Est")
        ListItem.objects.create(list=lst, food=food, label="Beurre", quantity=1)
        east = next(r for r in member.get_json(f"/lists/{lst.id}/stores").json() if r["store_name"] == "Est")
        assert east["estimated"] == 1 and east["total"] == 2.25  # moyenne de 2,00 et 2,50
