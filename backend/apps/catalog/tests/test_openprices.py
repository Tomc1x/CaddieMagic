from datetime import date, timedelta
from decimal import Decimal

import httpx
import pytest
from django.core.cache import cache

from apps.catalog import openprices
from apps.catalog.models import Product
from apps.catalog.providers.base import ProviderError

pytestmark = pytest.mark.django_db
TODAY = date.today()


def row(price, days_ago, name="Carrefour Market", city="Lyon", currency="EUR"):
    return {
        "price": price,
        "currency": currency,
        "date": (TODAY - timedelta(days=days_ago)).isoformat(),
        "location": {"osm_name": name, "osm_address_city": city},
    }


def client(handler):
    return openprices.OpenPricesClient(client=httpx.Client(transport=httpx.MockTransport(handler)))


@pytest.fixture(autouse=True)
def _clear():
    cache.clear()


class TestClient:
    def test_maps_recent_euro_prices_and_asks_for_the_right_things(self):
        seen = {}

        def handler(req: httpx.Request):
            seen["url"], seen["ua"] = str(req.url), req.headers["user-agent"]
            return httpx.Response(
                200,
                json={
                    "items": [row(4.45, 3), row(3.65, 20, "Paris Store", "Roubaix"), row(9.9, 200), row(5, 5, currency="USD")],
                    "total": 4,
                },
            )

        out = client(handler).recent_prices("3017620422003", days=90)
        assert "product_code=3017620422003" in seen["url"] and "currency=EUR" in seen["url"] and seen["ua"].startswith("CaddieMagic/")
        assert [(p.price, p.store_name, p.city) for p in out] == [
            (Decimal("4.45"), "Carrefour Market", "Lyon"),
            (Decimal("3.65"), "Paris Store", "Roubaix"),
        ]
        assert out[0].date == TODAY - timedelta(days=3)  # trop vieux (200 j) et autre devise écartés

    def test_tolerates_missing_location(self):
        body = {"items": [{"price": 2.5, "currency": "EUR", "date": TODAY.isoformat(), "location": None}]}
        p = client(lambda r: httpx.Response(200, json=body)).recent_prices("1")[0]
        assert (p.store_name, p.city) == ("", "")

    @pytest.mark.parametrize("status", [429, 500, 503])
    def test_http_errors_are_provider_errors(self, status):
        with pytest.raises(ProviderError):
            client(lambda r: httpx.Response(status)).recent_prices("1")

    def test_network_and_garbage_are_provider_errors(self):
        def boom(req):
            raise httpx.ConnectError("down")

        with pytest.raises(ProviderError):
            client(boom).recent_prices("1")
        with pytest.raises(ProviderError):
            client(lambda r: httpx.Response(200, content=b"<html>")).recent_prices("1")


class Fake:
    def __init__(self, prices=None, error=False):
        self.prices, self.error, self.calls = prices or [], error, 0

    def recent_prices(self, barcode, days=90, limit=30):
        self.calls += 1
        if self.error:
            raise ProviderError("down")
        return self.prices


def ep(price, days=1):
    return openprices.ExternalPrice(price=Decimal(str(price)), date=TODAY - timedelta(days=days), store_name="X", city="Y")


class TestService:
    def test_median_of_recent_prices_is_robust_to_outliers(self):
        c = Fake([ep(3.5), ep(3.6), ep(3.7), ep(12.0)])
        assert openprices.external_median("3017620422003", client=c) == Decimal("3.65")

    def test_none_without_data_or_barcode_and_results_are_cached(self):
        c = Fake([])
        assert openprices.external_median("3017620422003", client=c) is None
        assert openprices.external_median("3017620422003", client=c) is None
        assert c.calls == 1
        assert openprices.external_median(None, client=c) is None and c.calls == 1

    def test_errors_give_none_and_are_not_cached_for_long(self):
        c = Fake(error=True)
        assert openprices.external_median("3017620422003", client=c) is None
        assert openprices.external_median("3017620422003", client=c) is None
        assert c.calls == 2  # on réessaiera : une panne n'est pas une absence de données

    def test_medians_for_several_products_limit_the_number_of_network_calls(self):
        products = [Product.objects.create(name=f"P{i}", barcode=f"30176204220{i:02d}", quantity=1, unit="pc") for i in range(15)]
        c = Fake([ep(2)])
        out = openprices.external_medians(products, client=c, max_fetch=5)
        assert c.calls == 5 and len(out) == 5 and all(v == Decimal("2") for v in out.values())


class TestEstimateUsesExternalPrices:
    def test_order_of_preference(self, member):
        from apps.shopping.models import ListItem, ShoppingList
        from apps.stores.models import Store

        s = Store.objects.create(name="Centre")
        p = Product.objects.create(name="Nutella", barcode="3017620422003", quantity=Decimal("400"), unit="g")
        lst = ShoppingList.objects.create(name="L", store=s)
        ListItem.objects.create(list=lst, product=p, quantity=2)
        ListItem.objects.create(list=lst, label="Sponges", quantity=1)
        from unittest import mock

        with mock.patch("apps.shopping.api.openprices.external_medians", return_value={p.id: Decimal("3.65")}):
            est = member.get_json(f"/lists/{lst.id}").json()["estimate"]
        assert est == {"total": 7.3, "priced": 0, "estimated": 0, "external": 1, "unknown": 1, "count": 2}

    def test_household_prices_win_over_external_ones(self, member):
        from apps.catalog.models import PriceReading
        from apps.shopping.models import ListItem, ShoppingList
        from apps.stores.models import Store

        s = Store.objects.create(name="Centre")
        p = Product.objects.create(name="Nutella", barcode="3017620422003", quantity=Decimal("400"), unit="g")
        PriceReading.objects.create(product=p, store=s, price=Decimal("3.29"), observed_on=TODAY)
        lst = ShoppingList.objects.create(name="L", store=s)
        ListItem.objects.create(list=lst, product=p, quantity=1)
        from unittest import mock

        with mock.patch("apps.shopping.api.openprices.external_medians", return_value={p.id: Decimal("9.99")}) as m:
            est = member.get_json(f"/lists/{lst.id}").json()["estimate"]
        assert est["total"] == 3.29 and est["external"] == 0
        assert m.call_args.args[0] == []  # aucun appel réseau pour un produit déjà chiffré


class TestProductEndpoint:
    def test_lists_recent_prices_seen_elsewhere(self, member, monkeypatch):
        p = Product.objects.create(name="Nutella", barcode="3017620422003", quantity=Decimal("400"), unit="g")
        monkeypatch.setattr("apps.catalog.api.openprices.OpenPricesClient", lambda: Fake([ep(3.5), ep(3.7, 4)]))
        r = member.get_json(f"/products/{p.id}/external-prices")
        assert r.status_code == 200
        body = r.json()
        assert body["median"] == 3.6 and body["count"] == 2 and body["items"][0]["price"] == 3.5 and body["items"][0]["store_name"] == "X"
        assert body["source"] == "Open Prices"

    def test_product_without_barcode_has_nothing(self, member):
        p = Product.objects.create(name="Apples", quantity=Decimal("1"), unit="kg")
        assert member.get_json(f"/products/{p.id}/external-prices").json() == {
            "median": None,
            "count": 0,
            "items": [],
            "source": "Open Prices",
        }

    def test_unreachable_service_is_a_503(self, member, monkeypatch):
        p = Product.objects.create(name="Nutella", barcode="3017620422003", quantity=Decimal("400"), unit="g")
        monkeypatch.setattr("apps.catalog.api.openprices.OpenPricesClient", lambda: Fake(error=True))
        assert member.get_json(f"/products/{p.id}/external-prices").status_code == 503

    def test_requires_authentication_and_known_product(self, anon, member):
        assert anon.get_json("/products/1/external-prices").status_code == 401
        assert member.get_json("/products/9999/external-prices").status_code == 404
