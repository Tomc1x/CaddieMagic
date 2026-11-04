from decimal import Decimal

import httpx
import pytest
from django.core.cache import cache

from apps.catalog.models import Product
from apps.catalog.providers.base import ProductData, ProviderError
from apps.catalog.providers.openfacts import OpenFactsProvider
from apps.catalog.services import SourcesUnavailable, search_online

pytestmark = pytest.mark.django_db

SEARCH_BODY = {
    "count": 4,
    "products": [
        {
            "code": "3017620422003",
            "product_name": "Nutella",
            "brands": "Ferrero, Nutella",
            "quantity": "400 g",
            "nutriscore_grade": "e",
            "image_front_small_url": "https://img/n.jpg",
        },
        {"code": "3017620425035", "product_name": "Nutella B-ready", "brands": "Ferrero", "quantity": "6 x 22 g"},
        {"code": "", "product_name": "No code"},
        {"code": "12345678", "product_name": "   "},
    ],
}


def provider(handler):
    return OpenFactsProvider(
        name="openfoodfacts", host="world.openfoodfacts.org", client=httpx.Client(transport=httpx.MockTransport(handler))
    )


class TestProviderSearch:
    def test_flags_results_whose_quantity_is_unknown(self):
        body = {
            "products": [
                {"code": "3017620422003", "product_name": "Nutella"},
                {"code": "3017620425035", "product_name": "Big", "quantity": "1 kg"},
            ]
        }
        a, b = provider(lambda r: httpx.Response(200, json=body)).search("nutella")
        assert a.quantity_known is False and b.quantity_known is True

    def test_maps_results_and_skips_unusable_ones(self):
        seen = {}

        def handler(req: httpx.Request):
            seen["url"] = str(req.url)
            return httpx.Response(200, json=SEARCH_BODY)

        out = provider(handler).search("nutella", limit=5)
        assert (
            "/cgi/search.pl" in seen["url"]
            and "search_terms=nutella" in seen["url"]
            and "page_size=5" in seen["url"]
            and "json=1" in seen["url"]
        )
        assert [d.barcode for d in out] == ["3017620422003", "3017620425035"]
        first = out[0]
        assert (first.name, first.brand, first.quantity, first.unit, first.nutri_score) == ("Nutella", "Ferrero", Decimal("400"), "g", "E")
        assert first.image_url == "https://img/n.jpg" and first.source == "openfoodfacts"
        assert (out[1].quantity, out[1].unit) == (Decimal("132"), "g")  # lot : 6 × 22 g

    @pytest.mark.parametrize("status", [429, 500, 503])
    def test_http_errors_are_provider_errors(self, status):
        with pytest.raises(ProviderError):
            provider(lambda r: httpx.Response(status)).search("x")

    def test_network_and_garbage_are_provider_errors(self):
        def boom(req):
            raise httpx.ConnectError("down")

        with pytest.raises(ProviderError):
            provider(boom).search("x")
        with pytest.raises(ProviderError):
            provider(lambda r: httpx.Response(200, content=b"<html>")).search("x")

    def test_empty_result_is_an_empty_list(self):
        assert provider(lambda r: httpx.Response(200, json={"products": []})).search("zzz") == []


class FakeSearch:
    name = "fake"

    def __init__(self, results=None, error=False):
        self.results, self.error, self.calls = results or [], error, 0

    def search(self, query, limit=10):
        self.calls += 1
        if self.error:
            raise ProviderError("down")
        return self.results


def data(code="3017620422003", **over):
    base = {"barcode": code, "name": "Nutella", "source": "fake", "brand": "Ferrero", "quantity": Decimal("400"), "unit": "g"}
    base.update(over)
    return ProductData(**base)


class TestService:
    def test_unknown_quantity_is_reported_as_none_not_as_a_made_up_value(self):
        out = search_online("nutella", providers=[FakeSearch([data(quantity_known=False)])])
        assert out[0]["quantity"] is None and out[0]["unit"] is None

    def test_returns_candidates_and_flags_products_the_household_already_has(self):
        local = Product.objects.create(barcode="3017620422003", name="Nutella", quantity=Decimal("400"), unit="g")
        out = search_online("nutella", providers=[FakeSearch([data(), data("5449000000996", name="Coca")])])
        assert [(c["barcode"], c["known"], c["product_id"]) for c in out] == [
            ("3017620422003", True, local.id),
            ("5449000000996", False, None),
        ]
        assert out[0]["name"] == "Nutella" and out[0]["unit"] == "g" and out[0]["quantity"] == 400.0

    def test_short_queries_are_refused_without_a_call(self):
        s = FakeSearch([data()])
        for q in ("", " ", "a"):
            with pytest.raises(ValueError):
                search_online(q, providers=[s])
        assert s.calls == 0

    def test_results_are_cached_per_query(self):
        s = FakeSearch([data()])
        search_online("Nutella", providers=[s])
        search_online("  nutella ", providers=[s])  # même requête, casse et espaces ignorés
        assert s.calls == 1

    def test_failures_are_not_cached_and_surface_as_unavailable(self):
        s = FakeSearch(error=True)
        for _ in range(2):
            with pytest.raises(SourcesUnavailable):
                search_online("nutella", providers=[s])
        assert s.calls == 2

    def test_sources_without_search_are_skipped(self):
        class NoSearch:
            name = "nosearch"

        s = FakeSearch([data()])
        assert len(search_online("nutella", providers=[NoSearch(), s])) == 1
        with pytest.raises(SourcesUnavailable):
            search_online("another query", providers=[NoSearch()])  # autre requête : pas de cache

    def test_falls_through_to_the_next_source_on_error(self):
        bad, good = FakeSearch(error=True), FakeSearch([data()])
        assert len(search_online("nutella", providers=[bad, good])) == 1

    def setup_method(self):
        cache.clear()


class TestApi:
    def patch(self, monkeypatch, *sources):
        monkeypatch.setattr("apps.catalog.services.get_providers", lambda: list(sources))

    def test_requires_authentication(self, anon):
        assert anon.get_json("/products/search-online", q="nutella").status_code == 401

    def test_returns_candidates(self, member, monkeypatch):
        self.patch(monkeypatch, FakeSearch([data()]))
        r = member.get_json("/products/search-online", q="nutella")
        assert r.status_code == 200
        item = r.json()["items"][0]
        assert (item["barcode"], item["name"], item["brand"], item["quantity"], item["unit"], item["known"]) == (
            "3017620422003",
            "Nutella",
            "Ferrero",
            400.0,
            "g",
            False,
        )

    def test_short_query_is_a_validation_error(self, member, monkeypatch):
        self.patch(monkeypatch, FakeSearch([data()]))
        assert member.get_json("/products/search-online", q="a").status_code == 422
        assert member.get_json("/products/search-online").status_code == 422

    def test_unreachable_sources_give_503(self, member, monkeypatch):
        self.patch(monkeypatch, FakeSearch(error=True))
        r = member.get_json("/products/search-online", q="nutella")
        assert r.status_code == 503 and r.json()["detail"] == "Product sources are unreachable right now."

    def test_route_is_not_shadowed_by_product_detail(self, member, monkeypatch):
        self.patch(monkeypatch, FakeSearch([]))
        assert member.get_json("/products/search-online", q="zzz").json() == {"items": []}
