from decimal import Decimal
from types import SimpleNamespace

import pytest

from apps.receipts.matching import LIST_THRESHOLD, normalize, pair_lines, similarity, size_fits


def test_normalize_drops_accents_case_and_sizes():
    assert normalize("LAIT 1/2 ÉCR 1L") == "lait ecr"
    assert normalize("Coca-Cola 33cl x6") == "coca cola"


@pytest.mark.parametrize(
    "label, name",
    [
        ("NUTELLA 400G", "Nutella"),
        ("LAIT 1/2 ECR 1L", "Lait demi-écrémé"),
        ("COCA COLA 33CL", "Coca-Cola Original"),
        ("EPONGES X3", "Éponges"),
        ("NUTEL 400G", "Nutella"),
        ("YAOURT NATUREL", "Yaourt nature"),
    ],
)
def test_receipt_abbreviations_match_the_product(label, name):
    assert similarity(label, name) >= LIST_THRESHOLD


@pytest.mark.parametrize(
    "label, name",
    [("SNICKERS 50G", "Nutella"), ("LAIT DE COCO", "Lait demi-écrémé"), ("PAIN", "Pain d'épices aux figues et au miel"), ("", "Nutella")],
)
def test_different_products_do_not_match(label, name):
    assert similarity(label, name) < LIST_THRESHOLD


def test_the_brand_helps():
    assert similarity("MARQUE VERTE LAIT", "Lait", "Marque Verte") > similarity("MARQUE VERTE LAIT", "Lait")


def test_pairs_each_line_with_its_best_candidate_once():
    pairs = pair_lines(["NUTELLA 400G", "COCA COLA", "NUTELLA 1KG"], [(10, "Nutella", ""), (20, "Coca-Cola", "")])
    assert pairs[1] == 20
    assert sum(1 for v in pairs.values() if v == 10) == 1  # un même article ne sert qu'une fois


@pytest.mark.parametrize(
    "label, quantity, unit, fits",
    [
        ("NUTELLA 400G", "400", "g", True),
        ("NUTELLA 400G", "1", "kg", False),
        ("NUTELLA 1KG", "1000", "g", True),
        ("COCA 33CL", "330", "ml", True),
        ("EAU 1,5L", "1.5", "L", True),
        ("EAU 1,5L", "0.5", "L", False),
        ("NUTELLA", "1", "kg", True),  # pas de taille sur le ticket : on ne peut pas trancher
        ("OEUFS X6", "6", "pc", True),  # une pièce ne se compare pas à un poids
        ("LAIT 1L", "500", "g", False),  # volume et poids : ce n'est pas le même produit
    ],
)
def test_the_size_on_the_receipt_must_fit_the_product(label, quantity, unit, fits):
    assert size_fits(label, SimpleNamespace(quantity=Decimal(quantity), unit=unit)) is fits


def test_no_product_means_no_size_to_compare():
    assert size_fits("BEURRE 250G", None) is True


def test_pairs_can_refuse_a_candidate():
    assert pair_lines(["NUTELLA 400G"], [(10, "Nutella", "")], fits=lambda label, cid: False) == {}


def test_pairs_nothing_when_nothing_is_close():
    assert pair_lines(["SNICKERS"], [(10, "Nutella", "")]) == {}
