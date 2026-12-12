from datetime import date
from decimal import Decimal

import pytest

from apps.catalog.models import PriceReading, Product
from apps.stores.models import Aisle, ProductAisle, Store

pytestmark = pytest.mark.django_db


@pytest.fixture
def store():
    return Store.objects.create(name="Marché du Centre")


def aisle(store, name, position):
    return Aisle.objects.create(store=store, name=name, position=position)


def milk():
    return Product.objects.create(name="Semi-skimmed milk", brand="Marque Verte", quantity=Decimal("1"), unit="L")


class TestDefaults:
    def test_a_new_store_gets_default_aisles_in_the_creators_language(self, member, member_user):
        r = member.post_json("/stores", {"name": "Bio & Co"})
        sid = r.json()["id"]
        names = [a["name"] for a in member.get_json(f"/stores/{sid}/aisles").json()]
        assert names[:3] == ["Fruit & veg", "Bakery", "Dairy"] and len(names) == 8
        member_user.language = "fr"
        member_user.save()
        sid = member.post_json("/stores", {"name": "Épicerie"}).json()["id"]
        assert [a["name"] for a in member.get_json(f"/stores/{sid}/aisles").json()][:3] == ["Fruits et légumes", "Boulangerie", "Crèmerie"]

    def test_defaults_can_be_skipped(self, member):
        sid = member.post_json("/stores", {"name": "Épicerie", "default_aisles": False}).json()["id"]
        assert member.get_json(f"/stores/{sid}/aisles").json() == []


class TestCrud:
    def test_list_is_ordered_by_position_with_product_counts(self, member, store):
        dairy, veg = aisle(store, "Dairy", 2), aisle(store, "Veg", 1)
        ProductAisle.objects.create(store=store, product=milk(), aisle=dairy)
        r = member.get_json(f"/stores/{store.id}/aisles").json()
        assert [(a["name"], a["product_count"]) for a in r] == [("Veg", 0), ("Dairy", 1)] and veg.id == r[0]["id"]

    def test_requires_authentication(self, anon, store):
        assert anon.get_json(f"/stores/{store.id}/aisles").status_code == 401

    def test_create_appends_at_the_end(self, member, store):
        aisle(store, "Veg", 1)
        r = member.post_json(f"/stores/{store.id}/aisles", {"name": "  Bakery "})
        assert r.status_code == 201 and r.json()["name"] == "Bakery" and r.json()["position"] == 2

    @pytest.mark.parametrize("payload", [{"name": "  "}, {"name": "x" * 61}])
    def test_create_validation(self, member, store, payload):
        assert member.post_json(f"/stores/{store.id}/aisles", payload).status_code == 422

    def test_duplicate_names_are_refused_ignoring_case(self, member, store):
        aisle(store, "Dairy", 1)
        assert member.post_json(f"/stores/{store.id}/aisles", {"name": "dairy"}).status_code == 409

    def test_same_name_is_fine_in_another_store(self, member, store):
        other = Store.objects.create(name="Nord")
        aisle(store, "Dairy", 1)
        assert member.post_json(f"/stores/{other.id}/aisles", {"name": "Dairy"}).status_code == 201

    def test_unknown_store_is_not_found(self, member):
        assert member.get_json("/stores/999/aisles").status_code == 404
        assert member.post_json("/stores/999/aisles", {"name": "X"}).status_code == 404

    def test_rename(self, member, store):
        a, b = aisle(store, "Dairy", 1), aisle(store, "Veg", 2)
        assert member.put_json(f"/aisles/{a.id}", {"name": "Crèmerie"}).json()["name"] == "Crèmerie"
        assert member.put_json(f"/aisles/{a.id}", {"name": "veg"}).status_code == 409
        assert member.put_json(f"/aisles/{a.id}", {"name": "CRÈMERIE"}).status_code == 200  # changer la casse de son propre nom
        assert member.put_json("/aisles/999", {"name": "X"}).status_code == 404
        assert Aisle.objects.get(id=b.id).name == "Veg"

    def test_delete_unassigns_products_but_keeps_them(self, member, store):
        a = aisle(store, "Dairy", 1)
        p = milk()
        ProductAisle.objects.create(store=store, product=p, aisle=a)
        assert member.delete_json(f"/aisles/{a.id}").status_code == 204
        assert Aisle.objects.count() == 0 and ProductAisle.objects.count() == 0 and Product.objects.filter(pk=p.pk).exists()
        assert member.delete_json(f"/aisles/{a.id}").status_code == 404

    def test_deleting_a_store_removes_its_aisles(self, admin, store):
        aisle(store, "Dairy", 1)
        assert admin.delete_json(f"/stores/{store.id}").status_code == 204
        assert Aisle.objects.count() == 0


class TestOrder:
    def test_reorders_the_aisles(self, member, store):
        a, b, c = aisle(store, "A", 1), aisle(store, "B", 2), aisle(store, "C", 3)
        r = member.put_json(f"/stores/{store.id}/aisles/order", {"ids": [c.id, a.id, b.id]})
        assert r.status_code == 200 and [x["name"] for x in r.json()] == ["C", "A", "B"]
        assert [x["position"] for x in r.json()] == [1, 2, 3]
        assert [x["name"] for x in member.get_json(f"/stores/{store.id}/aisles").json()] == ["C", "A", "B"]

    @pytest.mark.parametrize("bad", ["missing", "extra", "duplicate", "foreign"])
    def test_order_must_list_exactly_the_stores_aisles(self, member, store, bad):
        a, b = aisle(store, "A", 1), aisle(store, "B", 2)
        foreign = aisle(Store.objects.create(name="Nord"), "Z", 1)
        ids = {"missing": [a.id], "extra": [a.id, b.id, 9999], "duplicate": [a.id, a.id], "foreign": [a.id, foreign.id]}[bad]
        assert member.put_json(f"/stores/{store.id}/aisles/order", {"ids": ids}).status_code == 422
        assert [x["name"] for x in member.get_json(f"/stores/{store.id}/aisles").json()] == ["A", "B"]


class TestProducts:
    def test_assign_and_unassign_a_product(self, member, store):
        a, p = aisle(store, "Dairy", 1), milk()
        r = member.put_json(f"/stores/{store.id}/products/{p.id}/aisle", {"aisle_id": a.id})
        assert r.status_code == 200 and r.json() == {"product_id": p.id, "aisle_id": a.id}
        assert ProductAisle.objects.get().aisle == a
        other = aisle(store, "Pantry", 2)
        member.put_json(f"/stores/{store.id}/products/{p.id}/aisle", {"aisle_id": other.id})
        assert ProductAisle.objects.count() == 1 and ProductAisle.objects.get().aisle == other  # remplace
        assert member.put_json(f"/stores/{store.id}/products/{p.id}/aisle", {"aisle_id": None}).json()["aisle_id"] is None
        assert ProductAisle.objects.count() == 0

    def test_rejects_an_aisle_from_another_store_and_unknown_ids(self, member, store):
        p = milk()
        foreign = aisle(Store.objects.create(name="Nord"), "Z", 1)
        assert member.put_json(f"/stores/{store.id}/products/{p.id}/aisle", {"aisle_id": foreign.id}).status_code == 422
        assert member.put_json(f"/stores/{store.id}/products/9999/aisle", {"aisle_id": None}).status_code == 404
        assert member.put_json(f"/stores/999/products/{p.id}/aisle", {"aisle_id": None}).status_code == 404

    def test_tracked_products_are_those_with_a_price_or_an_aisle_here(self, member, store):
        a = aisle(store, "Dairy", 1)
        priced, placed, ignored = (
            milk(),
            Product.objects.create(name="Eggs", quantity=Decimal("6"), unit="pc"),
            Product.objects.create(name="Other", quantity=Decimal("1"), unit="kg"),
        )
        PriceReading.objects.create(product=priced, store=store, price=Decimal("1.05"), observed_on=date(2026, 9, 1))
        PriceReading.objects.create(product=priced, store=store, price=Decimal("1.15"), observed_on=date(2026, 10, 30))
        ProductAisle.objects.create(store=store, product=placed, aisle=a)
        PriceReading.objects.create(
            product=ignored, store=Store.objects.create(name="Nord"), price=Decimal("2"), observed_on=date(2026, 10, 1)
        )
        r = member.get_json(f"/stores/{store.id}/products").json()
        by_name = {x["name"]: x for x in r}
        assert set(by_name) == {"Semi-skimmed milk", "Eggs"}
        assert (
            by_name["Semi-skimmed milk"]["price"],
            by_name["Semi-skimmed milk"]["observed_on"],
            by_name["Semi-skimmed milk"]["aisle_id"],
        ) == (1.15, "2026-10-30", None)
        assert (by_name["Eggs"]["price"], by_name["Eggs"]["aisle_id"]) == (None, a.id)
