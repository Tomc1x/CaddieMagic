from decimal import Decimal

import httpx
import pytest

from apps.catalog.providers.base import ProviderError
from apps.catalog.providers.openfacts import OpenFactsProvider
from apps.catalog.providers.upcitemdb import UpcItemDbProvider


def client(handler) -> httpx.Client:
    return httpx.Client(transport=httpx.MockTransport(handler))


OFF_MILK = {
    "status": 1,
    "product": {
        "product_name": "Lait demi-écrémé",
        "brands": "Marque Verte, Autre",
        "quantity": "1 L",
        "nutriscore_grade": "b",
        "allergens_tags": ["en:milk"],
        "image_front_url": "https://images.example/milk.jpg",
        "completeness": 0.8,
        "nutriments": {"energy-kcal_100g": 46, "fat_100g": 1.6, "sugars_100g": 4.8, "proteins_100g": 3.2, "salt_100g": 0.1},
    },
}


class TestOpenFacts:
    def provider(self, handler, host="world.openfoodfacts.org", name="openfoodfacts"):
        return OpenFactsProvider(name=name, host=host, client=client(handler))

    def test_maps_a_complete_product(self):
        seen = {}

        def handler(req: httpx.Request):
            seen["url"], seen["ua"] = str(req.url), req.headers["user-agent"]
            return httpx.Response(200, json=OFF_MILK)

        d = self.provider(handler).lookup("3250390000012")
        assert "world.openfoodfacts.org/api/v2/product/3250390000012" in seen["url"]
        assert seen["ua"].startswith("CaddieMagic/")  # identifie l'application, demandé par Open Food Facts
        assert (d.barcode, d.name, d.brand) == ("3250390000012", "Lait demi-écrémé", "Marque Verte")
        assert (d.quantity, d.unit) == (Decimal("1"), "L")
        assert (d.kcal, d.fat, d.sugars) == (Decimal("46"), Decimal("1.6"), Decimal("4.8"))
        assert (d.protein, d.salt) == (Decimal("3.2"), Decimal("0.1"))
        assert d.nutri_score == "B" and d.allergens == ["Milk"] and d.image_url == "https://images.example/milk.jpg"
        assert d.source == "openfoodfacts" and 0.8 <= d.confidence <= 0.99

    def test_source_name_follows_the_instance(self):
        provider = self.provider(lambda r: httpx.Response(200, json=OFF_MILK), host="world.openproductsfacts.org", name="openproductsfacts")
        d = provider.lookup("1")
        assert d.source == "openproductsfacts"

    def test_unknown_product_is_none(self):
        assert self.provider(lambda r: httpx.Response(200, json={"status": 0, "status_verbose": "product not found"})).lookup("1") is None
        assert self.provider(lambda r: httpx.Response(404, json={})).lookup("1") is None

    def test_product_without_name_is_not_usable(self):
        body = {"status": 1, "product": {"quantity": "1 L"}}
        assert self.provider(lambda r: httpx.Response(200, json=body)).lookup("1") is None

    def test_missing_quantity_falls_back_with_lower_confidence(self):
        body = {"status": 1, "product": {"product_name": "Mystery jar", "completeness": 0.9}}
        d = self.provider(lambda r: httpx.Response(200, json=body)).lookup("1")
        assert (d.quantity, d.unit) == (Decimal("1"), "pc")
        assert d.confidence <= 0.6  # la quantité est à vérifier par l'utilisateur

    def test_uses_numeric_product_quantity_when_text_is_missing(self):
        body = {"status": 1, "product": {"product_name": "Rice", "product_quantity": "500", "product_quantity_unit": "g"}}
        d = self.provider(lambda r: httpx.Response(200, json=body)).lookup("1")
        assert (d.quantity, d.unit) == (Decimal("500"), "g")

    def test_invalid_nutriscore_and_missing_nutriments_are_tolerated(self):
        body = {"status": 1, "product": {"product_name": "Tea", "quantity": "20 g", "nutriscore_grade": "unknown", "nutriments": {}}}
        d = self.provider(lambda r: httpx.Response(200, json=body)).lookup("1")
        assert d.nutri_score == "" and d.kcal is None and d.allergens == []

    @pytest.mark.parametrize("status", [429, 500, 502, 503])
    def test_server_errors_are_provider_errors(self, status):
        with pytest.raises(ProviderError):
            self.provider(lambda r: httpx.Response(status)).lookup("1")

    def test_network_failures_and_garbage_are_provider_errors(self):
        def boom(req):
            raise httpx.ConnectError("no route")

        with pytest.raises(ProviderError):
            self.provider(boom).lookup("1")
        with pytest.raises(ProviderError):
            self.provider(lambda r: httpx.Response(200, content=b"<html>oops</html>")).lookup("1")

    def test_timeout_is_a_provider_error(self):
        def slow(req):
            raise httpx.ReadTimeout("slow")

        with pytest.raises(ProviderError):
            self.provider(slow).lookup("1")


class TestUpcItemDb:
    def provider(self, handler):
        return UpcItemDbProvider(client=client(handler))

    def test_maps_an_item(self):
        body = {
            "code": "OK",
            "items": [{"title": "Milk chocolate bar", "brand": "Milka", "size": "100 g", "images": ["https://img.example/a.jpg"]}],
        }
        d = self.provider(lambda r: httpx.Response(200, json=body)).lookup("7622210449283")
        assert (d.name, d.brand, d.quantity, d.unit) == ("Milk chocolate bar", "Milka", Decimal("100"), "g")
        assert d.source == "upcitemdb" and d.image_url == "https://img.example/a.jpg" and d.kcal is None
        assert d.confidence <= 0.7

    def test_no_items_or_invalid_code_is_none(self):
        assert self.provider(lambda r: httpx.Response(200, json={"code": "OK", "items": []})).lookup("1") is None
        assert self.provider(lambda r: httpx.Response(400, json={"code": "INVALID_UPC"})).lookup("1") is None

    def test_rate_limit_is_a_provider_error(self):
        with pytest.raises(ProviderError):
            self.provider(lambda r: httpx.Response(429, json={"code": "EXCEED_LIMIT"})).lookup("1")
