"""Lots de plusieurs portions, paquets entamés (quantité réelle restante) et vrac sans code-barres."""

from decimal import Decimal

import pytest

from apps.catalog.models import Product
from apps.catalog.units import parse_pack
from apps.core.testing import home
from apps.foods.models import Food
from apps.inventory.models import StockItem, StockMovement

pytestmark = pytest.mark.django_db


def product(name="Sauce tomate", quantity="600", unit="ml", **over):
    return Product.objects.create(name=name, quantity=Decimal(quantity), unit=unit, **over)


def item(p, qty="1"):
    return StockItem.objects.create(household=home(), product=p, quantity=Decimal(qty))


@pytest.mark.parametrize(
    ("text", "expected"),
    [("3 x 200 ml", (Decimal(600), "ml", 3)), ("4×20 cl", (Decimal(800), "ml", 4)), ("1 kg", (Decimal(1), "kg", 1)), ("bof", None)],
)
def test_reads_the_number_of_portions_of_a_pack(text, expected):
    assert parse_pack(text) == expected


class TestProductPortions:
    def test_a_product_keeps_its_portions_and_bulk_flag(self, member):
        r = member.post_json("/products", {"name": "Crème fraîche", "quantity": 80, "unit": "ml", "pack_count": 4})
        assert r.status_code == 201 and r.json()["pack_count"] == 4 and r.json()["bulk"] is False
        pid = r.json()["id"]
        r = member.put_json(f"/products/{pid}", {"name": "Crème fraîche", "quantity": 80, "unit": "ml", "pack_count": 1, "bulk": True})
        assert (r.json()["pack_count"], r.json()["bulk"]) == (1, True)

    def test_rejects_an_impossible_number_of_portions(self, member):
        assert member.post_json("/products", {"name": "X", "quantity": 1, "unit": "pc", "pack_count": 0}).status_code == 422


class TestRealAmount:
    def test_stock_shows_what_is_really_left(self, member):
        item(product(pack_count=3), "0.666667")
        s = member.get_json("/stock").json()[0]
        assert (s["pack_count"], s["base_unit"], s["amount"]) == (3, "ml", 400.0)

    def test_one_portion_out_of_three_is_removed(self, member):
        it = item(product(pack_count=3))
        r = member.post_json(f"/stock/{it.id}/adjust", {"amount": -200})
        assert r.status_code == 200 and r.json()["amount"] == 400.0
        assert StockMovement.objects.get(item=it).delta == Decimal("-0.333333")

    def test_used_grams_of_an_opened_bag_of_flour(self, member):
        it = item(product("Farine", "1", "kg"))
        assert member.post_json(f"/stock/{it.id}/adjust", {"amount": -120}).json()["amount"] == 880.0
        moves = member.get_json(f"/stock/{it.id}/movements").json()
        assert moves[0]["amount"] == -120.0

    def test_set_exactly_what_is_left_and_the_alert_threshold(self, member):
        it = item(product("Farine", "1", "kg"), "2")
        r = member.put_json(f"/stock/{it.id}", {"amount": 1330, "min_amount": 250})
        assert r.status_code == 200
        assert (r.json()["amount"], r.json()["quantity"], r.json()["min_amount"]) == (1330.0, 1.33, 250.0)
        assert StockMovement.objects.get(item=it).delta == Decimal("-0.67")

    def test_the_gram_is_kept_on_a_big_bag(self, member):
        it = item(product("Riz", "5", "kg"))
        assert member.put_json(f"/stock/{it.id}", {"amount": 4999}).json()["amount"] == 4999.0

    def test_add_to_stock_by_amount(self, member):
        p = product("Lait", "1", "L")
        r = member.post_json("/stock", {"product_id": p.id, "amount": 250})
        assert r.status_code == 201 and r.json()["amount"] == 250.0 and r.json()["quantity"] == 0.25


class TestBulk:
    def test_adds_rice_by_weight_without_barcode_and_reuses_the_bulk_product(self, member):
        rice = Food.objects.create(name="Riz basmati", key="riz basmati")
        r = member.post_json("/stock/bulk", {"name": "Riz basmati", "food_id": rice.id, "amount": 750, "unit": "g", "place": "Placard"})
        assert r.status_code == 201
        body = r.json()
        assert (body["name"], body["bulk"], body["base_unit"], body["amount"], body["food_id"]) == (
            "Riz basmati",
            True,
            "g",
            750.0,
            rice.id,
        )
        p = Product.objects.get(id=body["product_id"])
        assert (p.barcode, p.quantity, p.unit) == (None, Decimal(1), "kg")
        r = member.post_json("/stock/bulk", {"name": "riz basmati", "amount": 0.5, "unit": "kg", "place": "Placard"})
        assert r.json()["product_id"] == p.id and r.json()["amount"] == 1250.0
        assert Product.objects.filter(bulk=True).count() == 1

    def test_tomatoes_by_the_piece(self, member):
        r = member.post_json("/stock/bulk", {"name": "Tomates", "amount": 4, "unit": "pc"})
        assert (r.json()["base_unit"], r.json()["amount"]) == ("pc", 4.0)

    def test_a_name_is_required_and_the_food_must_exist(self, member):
        assert member.post_json("/stock/bulk", {"name": " ", "amount": 1, "unit": "g"}).status_code == 422
        assert member.post_json("/stock/bulk", {"name": "Amandes", "food_id": 999999, "amount": 1, "unit": "g"}).status_code == 404
        assert member.post_json("/stock/bulk", {"name": "Amandes", "amount": 1, "unit": "lb"}).status_code == 422
