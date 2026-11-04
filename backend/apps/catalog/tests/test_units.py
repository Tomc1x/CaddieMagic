from decimal import Decimal

import pytest

from apps.catalog.units import UnitError, parse_quantity, to_base, unit_price


class TestToBase:
    @pytest.mark.parametrize(
        ("qty", "unit", "expected"),
        [
            ("500", "g", (Decimal("500"), "g")),
            ("1.5", "kg", (Decimal("1500"), "g")),
            ("250", "ml", (Decimal("250"), "ml")),
            ("1", "L", (Decimal("1000"), "ml")),
            ("0.75", "L", (Decimal("750"), "ml")),
            ("6", "pc", (Decimal("6"), "pc")),
        ],
    )
    def test_converts_to_base_unit(self, qty, unit, expected):
        assert to_base(Decimal(qty), unit) == expected

    def test_rejects_unknown_unit_and_non_positive_quantity(self):
        with pytest.raises(UnitError):
            to_base(Decimal("1"), "oz")
        with pytest.raises(UnitError):
            to_base(Decimal("0"), "g")
        with pytest.raises(UnitError):
            to_base(Decimal("-2"), "kg")


class TestUnitPrice:
    """Prix comparable : au kg, au litre ou à la pièce, quel que soit le conditionnement."""

    @pytest.mark.parametrize(
        ("price", "qty", "unit", "value", "label"),
        [
            ("1.15", "1", "L", "1.15", "/L"),
            ("1.49", "500", "g", "2.98", "/kg"),
            ("3.20", "1", "kg", "3.20", "/kg"),
            ("0.89", "250", "ml", "3.56", "/L"),
            ("2.50", "6", "pc", "0.42", "/pc"),
        ],
    )
    def test_unit_price(self, price, qty, unit, value, label):
        v, lbl = unit_price(Decimal(price), Decimal(qty), unit)
        assert (v, lbl) == (Decimal(value), label)

    def test_same_product_two_formats_is_comparable(self):
        small, _ = unit_price(Decimal("0.99"), Decimal("500"), "ml")  # 1.98 €/L
        big, _ = unit_price(Decimal("1.50"), Decimal("1"), "L")  # 1.50 €/L
        assert big < small


class TestParseQuantity:
    """Lecture du texte libre des bases ouvertes (« 1 L », « 500 g », « 33 cl »…). Un lot vaut le total."""

    @pytest.mark.parametrize(
        ("text", "expected"),
        [
            ("1 L", (Decimal("1"), "L")),
            ("1L", (Decimal("1"), "L")),
            ("500 g", (Decimal("500"), "g")),
            ("1,5 kg", (Decimal("1.5"), "kg")),
            ("33 cl", (Decimal("330"), "ml")),
            ("2 dl", (Decimal("200"), "ml")),
            ("750 ml", (Decimal("750"), "ml")),
            ("6 x 1 L", (Decimal("6"), "L")),
            ("4 x 125 g", (Decimal("500"), "g")),
            ("4×125g", (Decimal("500"), "g")),
        ],
    )
    def test_parse(self, text, expected):
        assert parse_quantity(text) == expected

    @pytest.mark.parametrize("text", ["", "   ", "beaucoup", None, "12", "x g"])
    def test_unparseable_returns_none(self, text):
        assert parse_quantity(text) is None
