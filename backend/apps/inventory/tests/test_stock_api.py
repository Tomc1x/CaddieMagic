from datetime import date, timedelta
from decimal import Decimal

import pytest

from apps.catalog.models import Product
from apps.core.testing import home
from apps.inventory.models import StockItem, StockMovement
from apps.shopping.models import ListItem, ShoppingList

pytestmark = pytest.mark.django_db
TODAY = date.today()


def product(name="Semi-skimmed milk", **over):
    base = {"name": name, "brand": "Marque Verte", "quantity": Decimal("1"), "unit": "L"}
    base.update(over)
    return Product.objects.create(**base)


def item(p=None, qty=1, place="Fridge", expires=None, minimum=0):
    return StockItem.objects.create(household=home(), 
        product=p or product(), quantity=Decimal(str(qty)), place=place, expires_on=expires, min_quantity=Decimal(str(minimum))
    )


class TestListing:
    def test_requires_authentication(self, anon):
        assert anon.get_json("/stock").status_code == 401

    def test_lists_items_with_product_info_ordered_by_place_then_name(self, member):
        item(product("Yogurt"), place="Fridge")
        item(product("Pasta", quantity=Decimal("500"), unit="g"), place="Pantry")
        item(product("Butter"), place="Fridge")
        r = member.get_json("/stock").json()
        assert [(x["place"], x["name"]) for x in r] == [("Fridge", "Butter"), ("Fridge", "Yogurt"), ("Pantry", "Pasta")]
        pasta = r[2]
        assert (pasta["unit"], pasta["pack_quantity"], pasta["brand"]) == ("g", 500.0, "Marque Verte")

    def test_includes_the_product_photo(self, member):
        item(product("Yogurt", image_url="https://example.com/y.jpg"))
        assert member.get_json("/stock").json()[0]["image_url"] == "https://example.com/y.jpg"

    def test_flags_expiry_and_low_stock(self, member):
        item(product("Expired"), expires=TODAY - timedelta(days=1))
        item(product("Soon"), expires=TODAY + timedelta(days=2))
        item(product("Later"), expires=TODAY + timedelta(days=30))
        item(product("Low"), qty=1, minimum=2)
        item(product("Fine"), qty=5, minimum=2)
        item(product("NoThreshold"), qty=0, minimum=0)
        by = {x["name"]: x for x in member.get_json("/stock").json()}
        assert (by["Expired"]["expired"], by["Expired"]["expiring_soon"]) == (True, False)
        assert (by["Soon"]["expired"], by["Soon"]["expiring_soon"]) == (False, True)
        assert (by["Later"]["expired"], by["Later"]["expiring_soon"]) == (False, False)
        assert by["Low"]["low"] is True and by["Fine"]["low"] is False and by["NoThreshold"]["low"] is False

    def test_filters(self, member):
        item(product("Expired"), expires=TODAY - timedelta(days=1))
        item(product("Soon"), expires=TODAY + timedelta(days=2))
        item(product("Low"), minimum=3)
        item(product("Fine"), qty=9)
        names = lambda **p: sorted(x["name"] for x in member.get_json("/stock", **p).json())  # noqa: E731
        assert names(filter="soon") == ["Expired", "Soon"]  # « bientôt périmés » inclut ce qui l'est déjà
        assert names(filter="low") == ["Low"]
        assert names() == ["Expired", "Fine", "Low", "Soon"]
        assert member.get_json("/stock", filter="nope").status_code == 422

    def test_summary_counts_for_the_dashboard(self, member):
        item(product("Expired"), expires=TODAY - timedelta(days=1))
        item(product("Soon"), expires=TODAY + timedelta(days=2))
        item(product("Low"), minimum=3)
        assert member.get_json("/stock/summary").json() == {"total": 3, "expired": 1, "expiring_soon": 1, "low": 1}


class TestCreate:
    def test_adds_a_product_to_the_stock_and_records_a_movement(self, member, member_user):
        p = product()
        r = member.post_json(
            "/stock", {"product_id": p.id, "quantity": 2, "place": " Fridge ", "expires_on": (TODAY + timedelta(days=5)).isoformat()}
        )
        assert r.status_code == 201
        b = r.json()
        assert (b["quantity"], b["place"], b["name"]) == (2.0, "Fridge", "Semi-skimmed milk")
        m = StockMovement.objects.get()
        assert (m.delta, m.reason, m.created_by) == (Decimal("2"), "added", member_user)

    def test_adding_the_same_product_in_the_same_place_merges_and_keeps_the_earliest_expiry(self, member):
        p = product()
        soon, later = TODAY + timedelta(days=2), TODAY + timedelta(days=9)
        member.post_json("/stock", {"product_id": p.id, "quantity": 1, "place": "Fridge", "expires_on": later.isoformat()})
        r = member.post_json("/stock", {"product_id": p.id, "quantity": 2, "place": "Fridge", "expires_on": soon.isoformat()})
        assert r.status_code == 201 and r.json()["quantity"] == 3.0 and r.json()["expires_on"] == soon.isoformat()
        assert StockItem.objects.count() == 1 and StockMovement.objects.count() == 2
        member.post_json("/stock", {"product_id": p.id, "quantity": 1, "place": "Pantry"})  # autre emplacement : autre ligne
        assert StockItem.objects.count() == 2

    @pytest.mark.parametrize(
        "payload",
        [
            {"product_id": 1, "quantity": 0},
            {"product_id": 1, "quantity": -1},
            {"product_id": 1, "quantity": 100000},
            {"quantity": 1},
            {"product_id": 1, "place": "x" * 61},
        ],
    )
    def test_validation(self, member, payload):
        product()
        assert member.post_json("/stock", payload).status_code == 422

    def test_unknown_product(self, member):
        assert member.post_json("/stock", {"product_id": 9999}).status_code == 404


class TestUpdate:
    def test_edit_fields_and_unset_expiry(self, member):
        it = item(expires=TODAY + timedelta(days=3))
        r = member.put_json(f"/stock/{it.id}", {"place": "Pantry", "min_quantity": 2, "expires_on": None})
        assert r.status_code == 200
        it.refresh_from_db()
        assert (it.place, it.min_quantity, it.expires_on) == ("Pantry", Decimal("2"), None)

    def test_untouched_fields_stay(self, member):
        it = item(qty=4, place="Fridge")
        member.put_json(f"/stock/{it.id}", {"min_quantity": 1})
        it.refresh_from_db()
        assert (it.quantity, it.place) == (Decimal("4"), "Fridge")

    def test_setting_the_quantity_records_the_difference(self, member):
        it = item(qty=4)
        member.put_json(f"/stock/{it.id}", {"quantity": 1})
        m = StockMovement.objects.get()
        assert (m.delta, m.reason) == (Decimal("-3"), "adjust")

    def test_changing_the_place_into_an_existing_line_is_a_conflict(self, member):
        p = product()
        item(p, place="Fridge")
        other = item(p, place="Pantry")
        assert member.put_json(f"/stock/{other.id}", {"place": "Fridge"}).status_code == 409

    def test_not_found(self, member):
        assert member.put_json("/stock/9999", {"quantity": 1}).status_code == 404


class TestAdjust:
    def test_use_one_and_add_one(self, member):
        it = item(qty=3)
        assert member.post_json(f"/stock/{it.id}/adjust", {"delta": -1}).json()["quantity"] == 2.0
        assert member.post_json(f"/stock/{it.id}/adjust", {"delta": 1}).json()["quantity"] == 3.0
        assert [(m.delta, m.reason) for m in StockMovement.objects.order_by("id")] == [(Decimal("-1"), "used"), (Decimal("1"), "added")]

    def test_never_goes_below_zero_and_records_what_was_really_used(self, member):
        it = item(qty=1)
        assert member.post_json(f"/stock/{it.id}/adjust", {"delta": -5}).json()["quantity"] == 0.0
        assert StockMovement.objects.get().delta == Decimal("-1")
        assert member.post_json(f"/stock/{it.id}/adjust", {"delta": -1}).status_code == 200  # déjà à zéro : sans effet
        assert StockMovement.objects.count() == 1

    @pytest.mark.parametrize("delta", [0, 1000, -1000])
    def test_invalid_delta(self, member, delta):
        it = item()
        assert member.post_json(f"/stock/{it.id}/adjust", {"delta": delta}).status_code == 422


class TestDeleteAndHistory:
    def test_delete(self, member):
        it = item()
        assert member.delete_json(f"/stock/{it.id}").status_code == 204
        assert StockItem.objects.count() == 0 and member.delete_json(f"/stock/{it.id}").status_code == 404

    def test_history_is_newest_first_and_survives_deletion_of_nothing(self, member):
        it = item(qty=3)
        member.post_json(f"/stock/{it.id}/adjust", {"delta": -1})
        member.post_json(f"/stock/{it.id}/adjust", {"delta": 2})
        r = member.get_json(f"/stock/{it.id}/movements").json()
        assert [(m["delta"], m["reason"]) for m in r] == [(2.0, "added"), (-1.0, "used")]
        assert member.get_json("/stock/9999/movements").status_code == 404


class TestFromShoppingList:
    def setup_list(self):
        lst = ShoppingList.objects.create(household=home(), name="Saturday shop")
        milk, pasta = product(), product("Pasta", quantity=Decimal("500"), unit="g")
        ListItem.objects.create(list=lst, product=milk, label=milk.name, quantity=Decimal("2"), checked=True)
        ListItem.objects.create(list=lst, product=pasta, label=pasta.name, quantity=Decimal("1"), checked=False)
        ListItem.objects.create(list=lst, label="Sponges", quantity=Decimal("1"), checked=True)
        return lst, milk, pasta

    def test_moves_checked_products_to_the_stock_and_removes_them_from_the_list(self, member):
        lst, milk, pasta = self.setup_list()
        r = member.post_json(f"/lists/{lst.id}/checked-to-stock")
        assert r.status_code == 200 and r.json() == {"moved": 1, "kept_free_items": 1}
        assert StockItem.objects.get().product == milk and StockItem.objects.get().quantity == Decimal("2")
        assert StockMovement.objects.get().reason == "from_list"
        # le produit coché a quitté la liste ; le non coché et l'article libre coché restent
        assert sorted(lst.items.values_list("label", flat=True)) == ["Pasta", "Sponges"]

    def test_adds_to_existing_stock_instead_of_duplicating(self, member):
        lst, milk, _ = self.setup_list()
        item(milk, qty=1, place="")
        member.post_json(f"/lists/{lst.id}/checked-to-stock")
        assert StockItem.objects.count() == 1 and StockItem.objects.get().quantity == Decimal("3")

    def test_nothing_checked_is_a_noop(self, member):
        lst = ShoppingList.objects.create(household=home(), name="Empty")
        assert member.post_json(f"/lists/{lst.id}/checked-to-stock").json() == {"moved": 0, "kept_free_items": 0}

    def test_unknown_list(self, member):
        assert member.post_json("/lists/9999/checked-to-stock").status_code == 404


class TestDetail:
    def test_reads_one_item(self, member):
        it = item(qty=2, place="Fridge", minimum=1)
        r = member.get_json(f"/stock/{it.id}")
        assert r.status_code == 200 and r.json()["quantity"] == 2.0 and r.json()["name"] == "Semi-skimmed milk"

    def test_not_found(self, member):
        assert member.get_json("/stock/9999").status_code == 404

    def test_summary_route_is_not_shadowed_by_the_detail_route(self, member):
        assert member.get_json("/stock/summary").json()["total"] == 0


class TestLastPaid:
    """« Prix payé » : le dernier ticket validé du foyer où figure ce produit."""

    def _receipt(self, product, price, qty, day, household, status="confirmed", store=None):
        from decimal import Decimal

        from apps.receipts.models import Receipt, ReceiptLine

        r = Receipt.objects.create(household=household, purchased_on=day, status=status, store=store)
        ReceiptLine.objects.create(receipt=r, label=product.name, quantity=Decimal(qty), price=Decimal(price), product=product, decision="accepted")
        return r

    def test_shows_the_latest_confirmed_purchase(self, member, household):
        from datetime import date

        from apps.core.testing import make_store

        p = product()
        it = member.post_json("/stock", {"product_id": p.id}).json()
        self._receipt(p, "3.00", "2", date(2026, 11, 1), household)
        latest = self._receipt(p, "1.80", "1", date(2026, 12, 1), household, store=make_store(name="Nord"))
        self._receipt(p, "9.99", "1", date(2026, 12, 5), household, status="draft")
        paid = member.get_json(f"/stock/{it['id']}").json()["last_paid"]
        assert paid == {"unit_price": 1.8, "purchased_on": "2026-12-01", "store_name": "Nord", "receipt_id": latest.id}

    def test_none_without_receipt_or_from_another_household(self, member, household):
        from datetime import date

        from apps.accounts.models import Household

        p = product()
        it = member.post_json("/stock", {"product_id": p.id}).json()
        self._receipt(p, "2.00", "1", date(2026, 12, 1), Household.objects.create(name="Voisins"))
        assert member.get_json(f"/stock/{it['id']}").json()["last_paid"] is None
