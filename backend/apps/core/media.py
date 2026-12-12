"""Photos envoyées par les foyers (produits, recettes) : vérifiées, renommées, rangées sous MEDIA_ROOT.

Le navigateur réduit déjà la photo avant l'envoi ; ici on vérifie seulement qu'il s'agit bien d'une image
(par ses premiers octets, jamais par le nom ou le type annoncé) et qu'elle n'est pas démesurée.
"""

import logging
import secrets
from pathlib import Path

from django.conf import settings
from django.http import FileResponse, Http404
from ninja.errors import HttpError

_KINDS = (
    (b"\xff\xd8\xff", "jpg"),
    (b"\x89PNG\r\n\x1a\n", "png"),
)
log = logging.getLogger(__name__)
CONTENT_TYPES = {"jpg": "image/jpeg", "png": "image/png", "webp": "image/webp"}


def _extension(data: bytes) -> str | None:
    for signature, ext in _KINDS:
        if data.startswith(signature):
            return ext
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "webp"
    return None


def save_image(upload, folder: str) -> str:
    """Enregistre l'image et renvoie son adresse publique (/media/<dossier>/<nom aléatoire>.<ext>)."""
    data = upload.read(settings.MEDIA_MAX_BYTES + 1)
    if len(data) > settings.MEDIA_MAX_BYTES:
        raise HttpError(422, "This photo is too large.")
    ext = _extension(data)
    if ext is None:
        raise HttpError(422, "Upload a photo (JPEG, PNG or WebP).")
    directory = Path(settings.MEDIA_ROOT) / folder
    directory.mkdir(parents=True, exist_ok=True)
    name = f"{secrets.token_urlsafe(12)}.{ext}"
    (directory / name).write_bytes(data)
    return f"{settings.MEDIA_URL}{folder}/{name}"


def delete_local(url: str) -> None:
    """Supprime l'ancienne photo si elle a été envoyée ici (une image d'Open Food Facts n'est qu'une adresse)."""
    path = _local_path(url)
    if path is None or not path.is_file():
        return
    try:
        path.unlink()
    except OSError as e:  # une photo orpheline ne doit jamais faire échouer l'envoi de la nouvelle
        log.warning("Ancienne photo non supprimée : %r", e)


def _local_path(url: str) -> Path | None:
    if not url or not url.startswith(settings.MEDIA_URL):
        return None
    root = Path(settings.MEDIA_ROOT).resolve()
    path = (root / url[len(settings.MEDIA_URL):]).resolve()
    return path if root in path.parents else None  # jamais en dehors du dossier des médias


def serve(request, path: str):
    """Sert une photo envoyée (petits volumes : pas besoin d'un serveur de fichiers à part)."""
    file = _local_path(f"{settings.MEDIA_URL}{path}")
    if file is None or not file.is_file():
        raise Http404
    response = FileResponse(file.open("rb"), content_type=CONTENT_TYPES.get(file.suffix.lstrip("."), "application/octet-stream"))
    response["Cache-Control"] = "public, max-age=31536000, immutable"  # nom aléatoire : un nouveau fichier à chaque envoi
    response["X-Content-Type-Options"] = "nosniff"
    return response
