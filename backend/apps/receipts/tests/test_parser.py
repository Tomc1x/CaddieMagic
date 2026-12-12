from datetime import date
from decimal import Decimal

from apps.receipts.parser import parse

CARREFOUR = """
CARREFOUR MARKET
12 RUE DE LA REPUBLIQUE
LYON
06/11/2026 18:42 CAISSE 3
NUTELLA 400G            3,19 A
LAIT 1/2 ECR 1L         1,15 A
COCA COLA 33CL
   2 X 0,85             1,70 B
POMMES GALA
   0,534 kg x 3,20 EUR/kg   1,71 A
SNICKERS 50G            0,95 B
REMISE FIDELITE        -0,20
SOUS-TOTAL              8,70
TOTAL                   8,50
CB                      8,50
TVA 5,5%   0,40
MERCI DE VOTRE VISITE
"""


def test_reads_articles_prices_quantities_and_total():
    r = parse(CARREFOUR)
    assert [(x.label, x.quantity, x.price) for x in r.lines] == [
        ("NUTELLA 400G", 1, Decimal("3.19")),
        ("LAIT 1/2 ECR 1L", 1, Decimal("1.15")),
        ("COCA COLA 33CL", 2, Decimal("1.70")),
        ("POMMES GALA", 1, Decimal("1.71")),
        ("SNICKERS 50G", 1, Decimal("0.75")),  # la remise s'applique à la ligne précédente
    ]
    assert r.total == Decimal("8.50")
    assert r.purchased_on == date(2026, 11, 6)


def test_the_payment_and_vat_block_after_the_total_is_ignored():
    labels = [x.label for x in parse(CARREFOUR).lines]
    assert not any("TVA" in x or "CB" in x or "MERCI" in x for x in labels)


def test_keeps_the_raw_line_for_the_review():
    assert parse("NUTELLA 400G   3,19 A\nTOTAL 3,19").lines[0].raw == "NUTELLA 400G   3,19 A"


def test_quantity_on_the_same_line():
    r = parse("YAOURT NATURE 3 x 0,50 1,50\nTOTAL 1,50")
    assert [(x.label, x.quantity, x.price) for x in r.lines] == [("YAOURT NATURE", 3, Decimal("1.50"))]


def test_leading_quantity():
    r = parse("2 x PAIN COMPLET 3,60\nTOTAL 3,60")
    assert [(x.label, x.quantity, x.price) for x in r.lines] == [("PAIN COMPLET", 2, Decimal("3.60"))]


def test_identical_lines_are_merged():
    r = parse("COCA COLA 33CL 0,85\nEAU 1,00\nCOCA COLA 33CL 0,85\nTOTAL 2,70")
    assert [(x.label, x.quantity, x.price) for x in r.lines] == [("COCA COLA 33CL", 2, Decimal("1.70")), ("EAU", 1, Decimal("1.00"))]


def test_accepts_dots_euro_signs_and_vat_digits():
    r = parse("BEURRE 2.45€\nFARINE 1,10 EUR\nSUCRE 1,30 1\nA PAYER 4,85")
    assert [x.price for x in r.lines] == [Decimal("2.45"), Decimal("1.10"), Decimal("1.30")]
    assert r.total == Decimal("4.85")


def test_lines_without_a_real_label_are_dropped():
    assert parse("12 3,50\n*** 2,00\nTOTAL 5,50").lines == []


def test_two_digit_year_and_invalid_dates():
    assert parse("LE 06-11-26\nTOTAL 1,00").purchased_on == date(2026, 11, 6)
    assert parse("99/99/2026\nTOTAL 1,00").purchased_on is None


def test_no_total_still_reads_the_lines():
    r = parse("BEURRE 2,45")
    assert r.total is None and len(r.lines) == 1


def test_empty_or_unreadable_text():
    r = parse("")
    assert r.lines == [] and r.total is None and r.purchased_on is None
    assert parse("~~~ ##\n  \n").lines == []


def test_ocr_lookalikes_in_amounts_are_fixed():
    """Zéro barré lu « Ø », « O » ou « D », un « 1 » lu « l » : seuls les montants en fin de ligne sont corrigés."""
    r = parse("SNICKERS 50G            Ø,95 B\nLAIT 1/2 ECR 1L         l,15 A\nOEUFS BIO X6            2,O9\nTOTAL                   4,19")
    assert [(x.label, x.price) for x in r.lines] == [
        ("SNICKERS 50G", Decimal("0.95")), ("LAIT 1/2 ECR 1L", Decimal("1.15")), ("OEUFS BIO X6", Decimal("2.09")),
    ]
    assert r.total == Decimal("4.19")


def test_the_real_tesseract_output_of_a_slashed_zero():
    """Texte réellement renvoyé par Tesseract (serveur de test) pour un ticket imprimé avec un zéro barré."""
    text = "COCA COLA 33CL\n\n2 X @,85 1,70 B\nSNICKERS 50G @,95 B\nTOTAL 2,65"
    r = parse(text)
    assert [(x.label, x.quantity, x.price) for x in r.lines] == [("COCA COLA 33CL", 2, Decimal("1.70")), ("SNICKERS 50G", 1, Decimal("0.95"))]


def test_labels_are_never_rewritten():
    r = parse("COCA COLA 33CL          1,70 B\nOLIVES 200G             2,10")
    assert [x.label for x in r.lines] == ["COCA COLA 33CL", "OLIVES 200G"]
