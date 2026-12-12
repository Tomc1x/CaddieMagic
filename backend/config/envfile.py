"""Lecture d'un fichier `.env`, sans dépendance. Une variable déjà définie dans l'environnement garde la priorité."""

import os
from pathlib import Path


def parse(text: str) -> dict[str, str]:
    values = {}
    for line in text.splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key, value = key.strip().removeprefix("export ").strip(), value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in "\"'":
            value = value[1:-1]
        values[key] = value
    return values


def load(path: Path) -> None:
    if path.is_file():
        for key, value in parse(path.read_text(encoding="utf-8")).items():
            os.environ.setdefault(key, value)
