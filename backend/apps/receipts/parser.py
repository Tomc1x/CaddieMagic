"""Transforme le texte d'un ticket de caisse (OCR) en articles, total et date. Volontairement tolérant : tout se corrige ensuite."""

import re
from dataclasses import dataclass, field
from datetime import date
from decimal import Decimal

AMOUNT = r"\d{1,4}[.,]\d{2}"
# Montant en fin de ligne, suivi éventuellement d'une devise ou d'un code TVA (« 3,19 A », « 1,30 1 »).
PRICE_AT_END = re.compile(rf"(?P<sign>-)?\s*(?P<price>{AMOUNT})\s*(?:€|EUR|[A-Za-z]|\d)?\s*$")
QTY_TIMES = re.compile(rf"(?P<qty>\d{{1,3}})\s*[xX*]\s*(?P<unit>{AMOUNT})")
LEADING_QTY = re.compile(r"^\s*(?P<qty>\d{1,3})\s*[xX*]\s+(?=[^\d\s])")
WEIGHT = re.compile(r"\d+[.,]\d{1,3}\s*kg\b.*$", re.IGNORECASE)
DATE = re.compile(r"\b(\d{2})[/.-](\d{2})[/.-](\d{4}|\d{2})\b")

# L'OCR confond souvent chiffres et lettres sur les tickets thermiques (zéro barré lu « Ø » ou « @ », « O,95 », « l,15 »).
# On ne corrige qu'un montant en fin de ligne : les libellés ne sont jamais touchés.
_LOOKALIKE = str.maketrans({"O": "0", "o": "0", "Ø": "0", "ø": "0", "@": "0", "D": "0", "Q": "0", "I": "1", "l": "1", "|": "1"})
_FUZZY_AMOUNT_AT_END = re.compile(
    r"(?<![^\s\d-])(?P<int>[\dOoØø@DQIl|]{1,4})\s?(?P<sep>[.,])\s?(?P<dec>[\dOoØø@DQ]{2})(?P<tail>\s*(?:€|EUR|[A-Za-z]|\d)?\s*)$"
)


def _fix_amount(line: str) -> str:
    m = _FUZZY_AMOUNT_AT_END.search(line)
    if not m or not re.search(r"\d", m["int"] + m["dec"]):
        return line
    amount = f"{m['int'].translate(_LOOKALIKE)}{m['sep']}{m['dec'].translate(_LOOKALIKE)}"
    return line[: m.start()] + amount + m["tail"]


TOTAL_WORDS = re.compile(r"\b(TOTAL|A PAYER|À PAYER|NET A PAYER|MONTANT DU)\b", re.IGNORECASE)
SUBTOTAL_WORDS = re.compile(r"(SOUS[\s-]*TOTAL|S/TOTAL|TOTAL\s+HT|TOTAL\s+TVA|TOTAL\s+REMISE)", re.IGNORECASE)
DISCOUNT_WORDS = re.compile(r"\b(REMISE|REDUCTION|RÉDUCTION|PROMO|COUPON|BON D?\s?ACHAT)\b", re.IGNORECASE)
NOT_ARTICLE = re.compile(
    r"\b(TVA|CB|CARTE|ESPECES|ESPÈCES|RENDU|MONNAIE|CAISSE|TICKET|FIDELITE|FIDÉLITÉ|SOLDE|CAGNOTTE|POINTS)\b", re.IGNORECASE
)


@dataclass
class Line:
    raw: str
    label: str
    quantity: int
    price: Decimal


@dataclass
class Parsed:
    lines: list[Line] = field(default_factory=list)
    total: Decimal | None = None
    purchased_on: date | None = None


def _amount(text: str) -> Decimal:
    return Decimal(text.replace(",", "."))


def _clean(label: str) -> str:
    label = re.sub(r"\s+", " ", label).strip(" .:-_*|")
    return label


def _is_label(text: str) -> bool:
    return len(re.findall(r"[^\W\d_]", text)) >= 2


def _find_date(text: str) -> date | None:
    for d, m, y in DATE.findall(text):
        year = int(y) + 2000 if len(y) == 2 else int(y)
        try:
            return date(year, int(m), int(d))
        except ValueError:
            continue
    return None


def _merge(lines: list[Line]) -> list[Line]:
    """Les caisses impriment souvent une ligne par article scanné : mêmes libellé et prix unitaire = une seule ligne."""
    merged: list[Line] = []
    for line in lines:
        same = next((m for m in merged if m.label == line.label and m.price / m.quantity == line.price / line.quantity), None)
        if same:
            same.quantity += line.quantity
            same.price += line.price
        else:
            merged.append(line)
    return merged


def parse(text: str) -> Parsed:
    result = Parsed(purchased_on=_find_date(text))
    lines: list[Line] = []
    pending_label = ""  # libellé sans prix : la quantité et le montant sont sur la ligne suivante

    for raw in text.splitlines():
        stripped = _fix_amount(raw.strip())
        if not stripped:
            continue
        priced = PRICE_AT_END.search(stripped)

        if SUBTOTAL_WORDS.search(stripped):
            continue
        if TOTAL_WORDS.search(stripped):
            if priced:
                result.total = _amount(priced["price"])
                break  # après le total : paiement, TVA, publicités
            continue

        if not priced:
            if _is_label(stripped) and not NOT_ARTICLE.search(stripped) and not DATE.search(stripped):
                pending_label = _clean(stripped)
            continue

        price = _amount(priced["price"])
        head = stripped[: priced.start()]

        if priced["sign"] or DISCOUNT_WORDS.search(stripped):
            if lines:
                lines[-1].price = max(lines[-1].price - price, Decimal("0"))
            continue
        if NOT_ARTICLE.search(stripped) or DATE.search(stripped):
            continue

        quantity = 1
        times = QTY_TIMES.search(head)
        if times:
            quantity = int(times["qty"]) or 1
            head = head[: times.start()]
        else:
            leading = LEADING_QTY.search(head)
            if leading:
                quantity = int(leading["qty"]) or 1
                head = head[leading.end() :]
        head = WEIGHT.sub("", head)

        label = _clean(head) if _is_label(head) else pending_label
        pending_label = ""
        if label:
            lines.append(Line(raw=stripped, label=label, quantity=quantity, price=price))

    result.lines = _merge(lines)
    return result
