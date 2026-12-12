from decimal import Decimal

import pytest
from django.core.cache import cache
from django.core.exceptions import ImproperlyConfigured

from apps.catalog.models import Product
from apps.catalog.providers import get_providers
from apps.catalog.providers.base import ProductData, ProviderError
from apps.catalog.services import InvalidBarcode, NotFound, SourcesUnavailable, is_valid_barcode, lookup_barcode

pytestmark = pytest.mark.django_db

CODE = "3017620422003"  # EAN-13 valide


@pytest.fixture(autouse=True)
def _clear():
    cache.clear()


class Fake:
    """Source simulée : renvoie des données, None, ou lève ProviderError. Compte ses appels."""

    def __init__(self, name, result=None, error=False):
        self.name, self.result, self.error, self.calls = name, result, error, 0

    def lookup(self, barcode):
        self.calls += 1
        if self.error:
            raise ProviderError(f"{self.name} down")
        return self.result


def data(source="a", **over):
    base = {
        "barcode": CODE,
        "name": "Hazelnut spread",
        "source": source,
        "brand": "Nutella",
        "quantity": Decimal("400"),
        "unit": "g",
        "kcal": Decimal("539"),
        "nutri_score": "E",
        "allergens": ["Milk", "Nuts"],
        "confidence": 0.9,
    }
    base.update(over)
    return ProductData(**base)


class TestBarcodeValidation:
    @pytest.mark.parametrize("code", [CODE, "5449000000996", "8076800195057", "96385074", "036000291452"])
    def test_valid_codes(self, code):
        assert is_valid_barcode(code)

    @pytest.mark.parametrize("code", ["", "abc", "123", "30176204220031", "3017620422004", "3017 6204 22003", "301762042200X"])
    def test_invalid_codes(self, code):
        assert not is_valid_barcode(code)

    def test_lookup_rejects_invalid_before_any_call(self):
        p = Fake("a", data())
        with pytest.raises(InvalidBarcode):
            lookup_barcode("3017620422004", providers=[p])
        assert p.calls == 0

    def test_lookup_trims_spaces(self):
        p = Fake("a", data())
        assert lookup_barcode(f" {CODE}\n", providers=[p]).barcode == CODE


class TestCascade:
    def test_first_hit_wins_and_is_saved(self):
        a, b = Fake("a", data("a")), Fake("b", data("b", name="Other"))
        product = lookup_barcode(CODE, providers=[a, b])
        assert (a.calls, b.calls) == (1, 0)
        assert product.pk and product.name == "Hazelnut spread" and product.source == "a" and product.confidence == 0.9
        assert (product.quantity, product.unit, product.kcal, product.nutri_score) == (Decimal("400"), "g", Decimal("539"), "E")
        assert product.allergens == ["Milk", "Nuts"] and Product.objects.count() == 1

    def test_falls_through_none_to_the_next_source(self):
        a, b = Fake("a", None), Fake("b", data("b"))
        assert lookup_barcode(CODE, providers=[a, b]).source == "b"
        assert (a.calls, b.calls) == (1, 1)

    def test_falls_through_errors_to_the_next_source(self):
        a, b = Fake("a", error=True), Fake("b", data("b"))
        assert lookup_barcode(CODE, providers=[a, b]).source == "b"

    def test_local_product_is_returned_without_any_network_call(self):
        existing = Product.objects.create(barcode=CODE, name="My jar", quantity=Decimal("1"), unit="pc")
        a = Fake("a", data())
        assert lookup_barcode(CODE, providers=[a]).pk == existing.pk
        assert a.calls == 0

    def test_second_lookup_uses_the_saved_product(self):
        a = Fake("a", data())
        lookup_barcode(CODE, providers=[a])
        lookup_barcode(CODE, providers=[a])
        assert a.calls == 1 and Product.objects.count() == 1

    def test_created_by_is_recorded(self, django_user_model):
        u = django_user_model.objects.create_user("a@example.com", "x")
        assert lookup_barcode(CODE, providers=[Fake("a", data())], user=u).created_by == u


class TestFailures:
    def test_unknown_everywhere_raises_not_found_and_is_cached(self):
        a, b = Fake("a", None), Fake("b", None)
        with pytest.raises(NotFound):
            lookup_barcode(CODE, providers=[a, b])
        with pytest.raises(NotFound):
            lookup_barcode(CODE, providers=[a, b])
        assert (a.calls, b.calls) == (1, 1)  # le second essai ne rappelle personne

    def test_manual_creation_after_a_miss_is_found(self):
        a = Fake("a", None)
        with pytest.raises(NotFound):
            lookup_barcode(CODE, providers=[a])
        Product.objects.create(barcode=CODE, name="Mine", quantity=Decimal("1"), unit="pc")
        assert lookup_barcode(CODE, providers=[a]).name == "Mine"

    def test_all_sources_down_raises_unavailable_and_is_not_cached(self):
        a, b = Fake("a", error=True), Fake("b", error=True)
        with pytest.raises(SourcesUnavailable):
            lookup_barcode(CODE, providers=[a, b])
        with pytest.raises(SourcesUnavailable):
            lookup_barcode(CODE, providers=[a, b])
        assert (a.calls, b.calls) == (2, 2)

    def test_one_down_and_others_empty_is_unavailable_not_a_definitive_miss(self):
        a, b = Fake("a", error=True), Fake("b", None)
        with pytest.raises(SourcesUnavailable):
            lookup_barcode(CODE, providers=[a, b])
        # la source en panne pourrait connaître le produit : rien n'est mémorisé
        b2 = Fake("b2", data("b2"))
        assert lookup_barcode(CODE, providers=[a, b2]).source == "b2"

    def test_no_provider_configured_is_unavailable(self):
        with pytest.raises(SourcesUnavailable):
            lookup_barcode(CODE, providers=[])


class TestRegistry:
    def test_builds_providers_in_configured_order(self, settings):
        settings.PRODUCT_PROVIDERS = ["upcitemdb", "openfoodfacts"]
        assert [p.name for p in get_providers()] == ["upcitemdb", "openfoodfacts"]

    def test_default_order(self):
        assert [p.name for p in get_providers()] == ["openfoodfacts", "openproductsfacts", "upcitemdb"]

    def test_unknown_provider_name_is_a_configuration_error(self, settings):
        settings.PRODUCT_PROVIDERS = ["openfoodfacts", "nope"]
        with pytest.raises(ImproperlyConfigured):
            get_providers()
