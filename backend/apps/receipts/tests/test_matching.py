import pytest

from apps.receipts.matching import LIST_THRESHOLD, normalize, pair_lines, similarity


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


def test_pairs_nothing_when_nothing_is_close():
    assert pair_lines(["SNICKERS"], [(10, "Nutella", "")]) == {}
