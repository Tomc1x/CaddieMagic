"""Vérifie les contrastes WCAG des paires texte/fond de design/tokens.css.

Usage : python design/check-contrast.py
Sortie en code 1 si une paire est sous son seuil.
"""
import math
import re
import sys
from pathlib import Path

CSS = Path(__file__).with_name("tokens.css").read_text(encoding="utf-8")


def parse_blocks(css):
    """Retourne {nom: valeur} pour :root (clair) et :root[data-theme="dark"]."""
    light, dark = {}, {}
    for m in re.finditer(r"(:root\[data-theme=\"dark\"\]|:root)\s*\{(.*?)\n\}", css, re.S):
        target = dark if "dark" in m.group(1) else light
        for name, val in re.findall(r"--([\w-]+):\s*(oklch\([^)]*\))", m.group(2)):
            target[name] = val
    return light, {**light, **dark}


def oklch_to_srgb(val):
    nums = re.findall(r"[\d.]+", val.split("/")[0])
    L, C, h = float(nums[0]) / 100, float(nums[1]), math.radians(float(nums[2]))
    a, b = C * math.cos(h), C * math.sin(h)
    l_ = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
    m_ = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
    s_ = (L - 0.0894841775 * a - 1.2914855480 * b) ** 3
    r = 4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_
    g = -1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_
    bl = -0.0041960863 * l_ - 0.7034186147 * m_ + 1.7076147010 * s_
    return [min(1, max(0, x)) for x in (r, g, bl)]


def luminance(rgb):
    return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]


def ratio(fg, bg):
    l1, l2 = luminance(oklch_to_srgb(fg)), luminance(oklch_to_srgb(bg))
    hi, lo = max(l1, l2), min(l1, l2)
    return (hi + 0.05) / (lo + 0.05)


# (premier plan, arrière-plan, seuil, description)
PAIRS = [
    ("ink", "paper", 7, "texte principal / fond"),
    ("ink", "surface", 7, "texte principal / carte"),
    ("ink", "surface-2", 7, "texte principal / champ"),
    ("ink-2", "paper", 4.5, "texte secondaire / fond"),
    ("ink-2", "surface", 4.5, "texte secondaire / carte"),
    ("ink-2", "surface-2", 4.5, "texte secondaire / champ"),
    ("on-clay", "clay", 4.5, "bouton principal"),
    ("on-clay", "clay-hover", 4.5, "bouton principal (survol)"),
    ("clay", "paper", 4.5, "lien argile / fond"),
    ("clay", "surface", 4.5, "lien argile / carte"),
    ("ink", "clay-soft", 7, "texte / pastille argile"),
    ("sage", "paper", 4.5, "texte sauge / fond"),
    ("sage", "sage-soft", 4.5, "texte sauge / pastille"),
    ("on-saffron", "saffron", 7, "texte / étincelle safran"),
    ("price-up", "surface", 4.5, "hausse de prix / carte"),
    ("price-down", "surface", 4.5, "baisse de prix / carte"),
    ("price-up", "paper", 4.5, "hausse de prix / fond"),
    ("price-down", "paper", 4.5, "baisse de prix / fond"),
    ("focus", "paper", 3, "anneau de focus / fond"),
    ("focus", "surface", 3, "anneau de focus / carte"),
    ("line", "paper", 1.2, "filet (décoratif, non exigé)"),
]


def main():
    light, dark = parse_blocks(CSS)
    failed = 0
    for theme, tokens in (("clair", light), ("sombre", dark)):
        print(f"\n== Thème {theme} ==")
        for fg, bg, minimum, label in PAIRS:
            if fg not in tokens or bg not in tokens:
                continue
            r = ratio(tokens[fg], tokens[bg])
            ok = r >= minimum
            failed += not ok
            print(f"{'OK ' if ok else 'ÉCHEC'}  {r:5.2f}  (min {minimum})  {label}")
    print(f"\n{failed} échec(s)")
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
