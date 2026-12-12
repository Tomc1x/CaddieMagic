from datetime import date
from decimal import Decimal

import pytest
from django.db import IntegrityError, transaction

from apps.catalog.models import PriceReading, Product
from apps.stores.models import Store

pytestmark = pytest.mark.django_db


def make_product(**over):
    data = {"name": "Semi-skimmed milk", "brand": "Marque Verte", "quantity": Decimal("1"), "unit": "L"}
    data.update(over)
    return Product.objects.create(**data)


def test_barcode_is_unique_but_optional():
    make_product(barcode="3250390000012")
    with pytest.raises(IntegrityError), transaction.atomic():
        make_product(barcode="3250390000012")
    # plusieurs produits sans code-barres (saisie manuelle) sont autorisés
    make_product(name="Apples", barcode=None)
    make_product(name="Pears", barcode=None)
    assert Product.objects.filter(barcode__isnull=True).count() == 2


def test_quantity_must_be_positive():
    with pytest.raises(IntegrityError), transaction.atomic():
        make_product(quantity=Decimal("0"))


def test_price_must_be_positive():
    p, s = make_product(), Store.objects.create(name="Marché")
    with pytest.raises(IntegrityError), transaction.atomic():
        PriceReading.objects.create(product=p, store=s, price=Decimal("0"), observed_on=date(2026, 11, 1))


def test_defaults_for_manual_product():
    p = make_product()
    assert p.source == "manual" and p.confidence == 1.0 and p.allergens == [] and p.nutri_score == ""


def test_unit_price_property_uses_package_quantity():
    p = make_product(quantity=Decimal("500"), unit="g")
    assert p.unit_price(Decimal("1.49")) == (Decimal("2.98"), "/kg")


def test_prices_are_ordered_by_date_and_deleted_with_product():
    p, s = make_product(), Store.objects.create(name="Marché")
    PriceReading.objects.create(product=p, store=s, price=Decimal("1.10"), observed_on=date(2026, 9, 1))
    PriceReading.objects.create(product=p, store=s, price=Decimal("1.05"), observed_on=date(2026, 7, 1))
    assert [r.price for r in p.prices.all()] == [Decimal("1.05"), Decimal("1.10")]
    p.delete()
    assert PriceReading.objects.count() == 0


def test_store_defaults():
    s = Store.objects.create(name="Bio & Co", address="5 rue Garibaldi, Lyon")
    assert s.favorite is False and s.latitude is None and s.longitude is None
