from datetime import date, timedelta
from decimal import Decimal

import pytest

from apps.catalog.models import PriceReading, Product
from apps.catalog.tests.test_lookup_service import CODE, Fake, data
from apps.stores.models import Store

pytestmark = pytest.mark.django_db


def product(**over):
    base = {"name": "Semi-skimmed milk", "brand": "Marque Verte", "quantity": Decimal("1"), "unit": "L", "barcode": None}
    base.update(over)
    return Product.objects.create(**base)


def price(p, s, value, on):
    return PriceReading.objects.create(product=p, store=s, price=Decimal(value), observed_on=on)


@pytest.fixture
def stores():
    return Store.objects.create(name="Marché du Centre"), Store.objects.create(name="Supermarché Nord")


# ───────── Accès ─────────
@pytest.mark.parametrize(
    "method,path",
    [("get", "/products"), ("get", "/products/1"), ("get", "/products/lookup"), ("post", "/products"), ("delete", "/products/1")],
)
def test_all_routes_require_authentication(anon, method, path):
    assert anon.call(method, path).status_code == 401


# ───────── Recherche par code-barres ─────────
class TestLookup:
    def patch(self, monkeypatch, *sources):
        monkeypatch.setattr("apps.catalog.services.get_providers", lambda: list(sources))

    def test_returns_the_product_and_saves_it(self, member, monkeypatch):
        self.patch(monkeypatch, Fake("openfoodfacts", data("openfoodfacts")))
        r = member.get_json("/products/lookup", barcode=CODE)
        assert r.status_code == 200
        b = r.json()
        assert (b["barcode"], b["name"], b["brand"], b["quantity"], b["unit"]) == (CODE, "Hazelnut spread", "Nutella", 400.0, "g")
        assert (b["nutri_score"], b["allergens"], b["source"], b["kcal"]) == ("E", ["Milk", "Nuts"], "openfoodfacts", 539.0)
        assert b["prices_by_store"] == [] and Product.objects.count() == 1

    def test_not_found(self, member, monkeypatch):
        self.patch(monkeypatch, Fake("a", None))
        r = member.get_json("/products/lookup", barcode=CODE)
        assert r.status_code == 404 and r.json()["detail"] == "Product not found."

    def test_sources_unavailable(self, member, monkeypatch):
        self.patch(monkeypatch, Fake("a", error=True))
        r = member.get_json("/products/lookup", barcode=CODE)
        assert r.status_code == 503 and r.json()["detail"] == "Product sources are unreachable right now."

    def test_invalid_barcode(self, member, monkeypatch):
        self.patch(monkeypatch, Fake("a", data()))
        r = member.get_json("/products/lookup", barcode="3017620422004")
        assert r.status_code == 422 and "invalid" in r.json()["detail"]

    def test_barcode_is_required(self, member):
        assert member.get_json("/products/lookup").status_code == 422


# ───────── Recherche textuelle ─────────
class TestSearch:
    @pytest.fixture(autouse=True)
    def _products(self):
        product(name="Semi-skimmed milk", brand="Marque Verte", nutri_score="B", barcode="3250390000012")
        product(name="Spaghetti n°5", brand="Barilla", quantity=Decimal("500"), unit="g", nutri_score="A", barcode="8076800195057")
        product(name="Milk chocolate bar", brand="Milka", quantity=Decimal("100"), unit="g", nutri_score="E")

    def names(self, r):
        return [i["name"] for i in r.json()["items"]]

    def test_matches_name_brand_and_barcode_case_insensitively(self, member):
        assert self.names(member.get_json("/products", q="MILK")) == ["Milk chocolate bar", "Semi-skimmed milk"]
        assert self.names(member.get_json("/products", q="barilla")) == ["Spaghetti n°5"]
        assert self.names(member.get_json("/products", q="8076800")) == ["Spaghetti n°5"]
        assert self.names(member.get_json("/products", q="zzz")) == []

    def test_lists_everything_without_query_ordered_by_name(self, member):
        r = member.get_json("/products")
        assert r.json()["total"] == 3 and self.names(r) == ["Milk chocolate bar", "Semi-skimmed milk", "Spaghetti n°5"]

    def test_filters_by_nutriscore(self, member):
        assert self.names(member.get_json("/products", nutri="A,B")) == ["Semi-skimmed milk", "Spaghetti n°5"]

    def test_paginates(self, member):
        r = member.get_json("/products", limit=2, offset=1)
        assert r.json()["total"] == 3 and self.names(r) == ["Semi-skimmed milk", "Spaghetti n°5"]

    def test_rejects_absurd_page_size(self, member):
        assert member.get_json("/products", limit=1000).status_code == 422


# ───────── Création / correction / suppression ─────────
class TestWrite:
    def test_create_minimal_manual_product(self, member, member_user):
        r = member.post_json("/products", {"name": " Gala apples ", "quantity": 1, "unit": "kg"})
        assert r.status_code == 201
        b = r.json()
        assert b["name"] == "Gala apples" and b["source"] == "manual" and b["confidence"] == 1.0 and b["barcode"] is None
        assert Product.objects.get().created_by == member_user

    def test_create_with_nutrition_and_barcode(self, member):
        r = member.post_json(
            "/products",
            {
                "name": "Tea",
                "brand": "Lipton",
                "quantity": 25,
                "unit": "pc",
                "barcode": "5000000000007",
                "kcal": 1,
                "nutri_score": "A",
                "allergens": ["Soy"],
            },
        )
        assert r.status_code == 201 and r.json()["nutri_score"] == "A" and r.json()["allergens"] == ["Soy"]

    @pytest.mark.parametrize(
        "payload",
        [
            {"name": "  ", "quantity": 1, "unit": "kg"},
            {"name": "X", "quantity": 0, "unit": "kg"},
            {"name": "X", "quantity": -3, "unit": "kg"},
            {"name": "X", "quantity": 1, "unit": "oz"},
            {"name": "X", "quantity": 1, "unit": "kg", "nutri_score": "Z"},
            {"name": "X", "quantity": 1, "unit": "kg", "barcode": "12ab"},
            {"name": "X", "quantity": 1, "unit": "kg", "kcal": -5},
            {"name": "X" * 201, "quantity": 1, "unit": "kg"},
        ],
    )
    def test_create_validation(self, member, payload):
        assert member.post_json("/products", payload).status_code == 422
        assert Product.objects.count() == 0

    def test_duplicate_barcode_is_a_conflict(self, member):
        product(barcode="5000000000007")
        r = member.post_json("/products", {"name": "Other", "quantity": 1, "unit": "pc", "barcode": "5000000000007"})
        assert r.status_code == 409 and Product.objects.count() == 1

    def test_update_marks_the_product_as_verified(self, member):
        p = product(source="openfoodfacts", confidence=0.6, quantity=Decimal("1"), unit="pc")
        r = member.put_json(f"/products/{p.id}", {"name": "Semi-skimmed milk", "brand": "Marque Verte", "quantity": 1, "unit": "L"})
        assert r.status_code == 200
        p.refresh_from_db()
        assert (p.unit, p.confidence, p.source) == ("L", 1.0, "openfoodfacts")  # la provenance reste visible

    def test_update_to_an_existing_barcode_is_a_conflict(self, member):
        product(barcode="5000000000007")
        other = product(name="Other", barcode="5449000000996")
        r = member.put_json(f"/products/{other.id}", {"name": "Other", "quantity": 1, "unit": "L", "barcode": "5000000000007"})
        assert r.status_code == 409

    def test_update_keeping_the_same_barcode_is_fine(self, member):
        p = product(barcode="5000000000007")
        assert (
            member.put_json(f"/products/{p.id}", {"name": "Renamed", "quantity": 1, "unit": "L", "barcode": "5000000000007"}).status_code
            == 200
        )

    def test_update_and_get_unknown_product(self, member):
        assert member.put_json("/products/999", {"name": "X", "quantity": 1, "unit": "L"}).status_code == 404
        assert member.get_json("/products/999").status_code == 404

    def test_only_admin_can_delete_and_prices_go_with_it(self, member, admin, stores):
        p = product()
        price(p, stores[0], "1.10", date(2026, 10, 1))
        assert member.delete_json(f"/products/{p.id}").status_code == 403
        assert admin.delete_json(f"/products/{p.id}").status_code == 204
        assert Product.objects.count() == 0 and PriceReading.objects.count() == 0


# ───────── Prix : saisie, historique, tendance ─────────
class TestPrices:
    def test_add_a_price(self, member, member_user, stores):
        p = product()
        r = member.post_json(f"/products/{p.id}/prices", {"store_id": stores[0].id, "price": 1.15, "observed_on": "2026-10-30"})
        assert r.status_code == 201
        b = r.json()
        assert (b["price"], b["store_id"], b["observed_on"], b["unit_price"], b["unit_label"]) == (
            1.15,
            stores[0].id,
            "2026-10-30",
            1.15,
            "/L",
        )
        assert PriceReading.objects.get().created_by == member_user and PriceReading.objects.get().source == "manual"

    def test_observed_on_defaults_to_today(self, member, stores):
        p = product()
        r = member.post_json(f"/products/{p.id}/prices", {"store_id": stores[0].id, "price": 2})
        assert r.json()["observed_on"] == date.today().isoformat()

    @pytest.mark.parametrize("bad", [0, -1, 1.999, 100000])
    def test_rejects_invalid_prices(self, member, stores, bad):
        p = product()
        assert member.post_json(f"/products/{p.id}/prices", {"store_id": stores[0].id, "price": bad}).status_code == 422
        assert PriceReading.objects.count() == 0

    def test_rejects_future_dates_and_unknown_store_or_product(self, member, stores):
        p = product()
        tomorrow = (date.today() + timedelta(days=1)).isoformat()
        assert (
            member.post_json(f"/products/{p.id}/prices", {"store_id": stores[0].id, "price": 1, "observed_on": tomorrow}).status_code == 422
        )
        assert member.post_json(f"/products/{p.id}/prices", {"store_id": 9999, "price": 1}).status_code == 404
        assert member.post_json("/products/9999/prices", {"store_id": stores[0].id, "price": 1}).status_code == 404

    def test_history_is_chronological_and_filterable_by_store(self, member, stores):
        p = product()
        price(p, stores[0], "1.10", date(2026, 9, 1))
        price(p, stores[0], "1.05", date(2026, 7, 1))
        price(p, stores[1], "1.02", date(2026, 8, 1))
        r = member.get_json(f"/products/{p.id}/prices")
        assert [x["observed_on"] for x in r.json()] == ["2026-07-01", "2026-08-01", "2026-09-01"]
        only = member.get_json(f"/products/{p.id}/prices", store_id=stores[1].id)
        assert [x["price"] for x in only.json()] == [1.02]

    def test_unit_price_in_history_uses_the_package_size(self, member, stores):
        p = product(quantity=Decimal("500"), unit="g")
        price(p, stores[0], "1.49", date(2026, 10, 1))
        r = member.get_json(f"/products/{p.id}/prices").json()[0]
        assert (r["unit_price"], r["unit_label"]) == (2.98, "/kg")

    def test_history_tells_who_may_delete_each_reading(self, member, admin, member_user, stores):
        p = product()
        mine = PriceReading.objects.create(
            product=p, store=stores[0], price=Decimal("1"), observed_on=date(2026, 10, 1), created_by=member_user
        )
        theirs = price(p, stores[0], "2", date(2026, 10, 2))
        by_member = {x["id"]: x["can_delete"] for x in member.get_json(f"/products/{p.id}/prices").json()}
        assert by_member == {mine.id: True, theirs.id: False}
        assert all(x["can_delete"] for x in admin.get_json(f"/products/{p.id}/prices").json())

    def test_delete_own_reading_or_any_as_admin(self, member, admin, member_user, stores):
        p = product()
        mine = PriceReading.objects.create(
            product=p, store=stores[0], price=Decimal("1"), observed_on=date(2026, 10, 1), created_by=member_user
        )
        theirs = price(p, stores[0], "2", date(2026, 10, 2))
        assert member.delete_json(f"/products/{p.id}/prices/{theirs.id}").status_code == 403
        assert member.delete_json(f"/products/{p.id}/prices/{mine.id}").status_code == 204
        assert admin.delete_json(f"/products/{p.id}/prices/{theirs.id}").status_code == 204
        assert member.delete_json(f"/products/{p.id}/prices/{theirs.id}").status_code == 404


class TestPricesByStore:
    def test_latest_price_trend_unit_price_and_cheapest(self, member, stores):
        p = product(quantity=Decimal("1"), unit="L")
        price(p, stores[0], "1.05", date(2026, 9, 1))
        price(p, stores[0], "1.15", date(2026, 10, 30))  # +9,5 %
        price(p, stores[1], "1.09", date(2026, 10, 28))  # un seul relevé
        b = member.get_json(f"/products/{p.id}").json()
        by = {x["store_id"]: x for x in b["prices_by_store"]}
        centre, nord = by[stores[0].id], by[stores[1].id]
        assert (centre["price"], centre["trend_dir"], centre["trend_pct"], centre["observed_on"]) == (1.15, "up", 9.5, "2026-10-30")
        assert (nord["price"], nord["trend_dir"], nord["trend_pct"]) == (1.09, "flat", 0.0)
        assert (centre["unit_price"], centre["unit_label"], centre["store_name"]) == (1.15, "/L", "Marché du Centre")
        assert b["cheapest_store_id"] == stores[1].id

    def test_down_and_flat_thresholds(self, member, stores):
        p = product()
        price(p, stores[0], "1.50", date(2026, 9, 1))
        price(p, stores[0], "1.40", date(2026, 10, 1))
        price(p, stores[1], "2.000", date(2026, 9, 1))
        price(p, stores[1], "2.005", date(2026, 10, 1))  # +0,25 % : stable
        by = {x["store_id"]: x for x in member.get_json(f"/products/{p.id}").json()["prices_by_store"]}
        assert (by[stores[0].id]["trend_dir"], by[stores[0].id]["trend_pct"]) == ("down", -6.7)
        assert by[stores[1].id]["trend_dir"] == "flat"

    def test_trend_uses_the_two_latest_readings_in_date_order(self, member, stores):
        p = product()
        price(p, stores[0], "1.20", date(2026, 10, 1))  # inséré avant le plus ancien
        price(p, stores[0], "1.00", date(2026, 8, 1))
        price(p, stores[0], "1.10", date(2026, 9, 1))
        x = member.get_json(f"/products/{p.id}").json()["prices_by_store"][0]
        assert (x["price"], x["trend_dir"], x["trend_pct"]) == (1.2, "up", 9.1)

    def test_no_prices_means_no_cheapest(self, member):
        p = product()
        b = member.get_json(f"/products/{p.id}").json()
        assert b["prices_by_store"] == [] and b["cheapest_store_id"] is None
