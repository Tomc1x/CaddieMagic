"""Rapprochement entre un libellé de ticket (abrégé, en majuscules) et un nom de produit ou d'article."""

import re
import unicodedata
from difflib import SequenceMatcher

LIST_THRESHOLD = 0.65  # un article de la liste : la confusion reste visible et corrigeable
CATALOG_THRESHOLD = 0.8  # un produit du catalogue : on veut être plus sûr

STOPWORDS = {"de", "du", "des", "la", "le", "les", "au", "aux", "et", "a", "d", "l", "en"}
SIZE = re.compile(r"^(\d+([.,]\d+)?(g|gr|kg|ml|cl|dl|l|pc|pcs)?|x\d+|\d+x)$")


def tokens(text: str) -> list[str]:
    ascii_text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode().lower()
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


def pair_lines(labels: list[str], candidates: list[tuple[int, str, str]], threshold: float = LIST_THRESHOLD) -> dict[int, int]:
    """Associe chaque ligne (index) à son meilleur candidat (id, nom, marque), chaque candidat ne servant qu'une fois."""
    scored = sorted(
        ((similarity(label, name, brand), i, cid) for i, label in enumerate(labels) for cid, name, brand in candidates),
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
