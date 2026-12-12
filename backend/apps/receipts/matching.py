"""Rapprochement entre un libellé de ticket (abrégé, en majuscules) et un nom de produit ou d'article."""

import re
import unicodedata
from collections.abc import Callable
from decimal import Decimal
from difflib import SequenceMatcher

LIST_THRESHOLD = 0.65  # un article de la liste : la confusion reste visible et corrigeable
CATALOG_THRESHOLD = 0.8  # un produit du catalogue : on veut être plus sûr

SIZE_ON_RECEIPT = re.compile(r"(?<![\d.,])(\d+(?:[.,]\d+)?)\s*(KG|GR|G|CL|ML|DL|L)\b", re.IGNORECASE)
TO_BASE = {
    "g": ("mass", 1), "gr": ("mass", 1), "kg": ("mass", 1000),
    "ml": ("volume", 1), "cl": ("volume", 10), "dl": ("volume", 100), "l": ("volume", 1000),
}  # fmt: skip
SIZE_TOLERANCE = Decimal("0.1")  # un ticket arrondit parfois : 10 % d'écart restent le même produit

STOPWORDS = {"de", "du", "des", "la", "le", "les", "au", "aux", "et", "a", "d", "l", "en"}
SIZE = re.compile(r"^(\d+([.,]\d+)?(g|gr|kg|ml|cl|dl|l|pc|pcs)?|x\d+|\d+x)$")


def tokens(text: str) -> list[str]:
    text = text.lower().replace("œ", "oe").replace("æ", "ae")
    ascii_text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode()
    return [w for w in re.findall(r"[a-z0-9]+", ascii_text) if w not in STOPWORDS and not SIZE.match(w)]


def normalize(text: str) -> str:
    return " ".join(tokens(text))


def _same(a: str, b: str) -> bool:
    if a == b:
        return True
    if min(len(a), len(b)) >= 3 and (a.startswith(b) or b.startswith(a)):  # abréviation : « ecr » pour « ecreme »
        return True
    return min(len(a), len(b)) >= 4 and SequenceMatcher(None, a, b).ratio() >= 0.8  # faute de lecture


def _covered(words: list[str], among: list[str]) -> float:
    return sum(any(_same(w, o) for o in among) for w in words) / len(words) if words else 0.0


def similarity(label: str, name: str, brand: str = "") -> float:
    """Moyenne de deux couvertures : ce que le ticket retrouve dans le nom, et ce que le nom retrouve dans le ticket."""
    line, product, branded = tokens(label), tokens(name), tokens(f"{name} {brand}")
    if not line or not product:
        return 0.0
    return (_covered(line, branded) + _covered(product, line)) / 2


def _base_size(value: Decimal, unit: str) -> tuple[str, Decimal] | None:
    kind = TO_BASE.get(unit.lower())
    return (kind[0], value * kind[1]) if kind else None


def size_fits(label: str, product) -> bool:
    """Faux seulement si le ticket et le produit donnent deux tailles différentes : 400 g n'est pas le pot de 1 kg."""
    found = SIZE_ON_RECEIPT.search(label)
    if not found or product is None:
        return True
    printed = _base_size(Decimal(found[1].replace(",", ".")), found[2])
    known = _base_size(product.quantity, product.unit)
    if printed is None or known is None:
        return True
    return printed[0] == known[0] and abs(printed[1] - known[1]) <= known[1] * SIZE_TOLERANCE


def pair_lines(
    labels: list[str],
    candidates: list[tuple[int, str, str]],
    threshold: float = LIST_THRESHOLD,
    fits: Callable[[str, int], bool] = lambda label, cid: True,
) -> dict[int, int]:
    """Associe chaque ligne (index) à son meilleur candidat (id, nom, marque), chaque candidat ne servant qu'une fois."""
    scored = sorted(
        ((similarity(label, name, brand), i, cid) for i, label in enumerate(labels) for cid, name, brand in candidates if fits(label, cid)),
        key=lambda s: s[0],
        reverse=True,
    )
    pairs: dict[int, int] = {}
    used: set[int] = set()
    for score, i, cid in scored:
        if score >= threshold and i not in pairs and cid not in used:
            pairs[i] = cid
            used.add(cid)
    return pairs
