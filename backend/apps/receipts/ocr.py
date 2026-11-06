"""Lecture d'une photo de ticket. Tesseract par défaut (local, gratuit) ; toute autre source passe par `OcrProvider`."""

import logging
import subprocess
from typing import Protocol

from django.conf import settings

log = logging.getLogger(__name__)


class OcrUnavailable(Exception):
    """Le moteur de lecture est absent, mal configuré ou en échec."""


class OcrProvider(Protocol):
    def read(self, image: bytes) -> str: ...


class TesseractOcr:
    def read(self, image: bytes) -> str:
        # --psm 6 : un seul bloc de texte, la disposition d'un ticket de caisse.
        cmd = [settings.TESSERACT_CMD, "stdin", "stdout", "-l", settings.TESSERACT_LANG, "--psm", "6"]
        try:
            done = subprocess.run(cmd, input=image, capture_output=True, timeout=settings.OCR_TIMEOUT_SECONDS)
        except (OSError, subprocess.TimeoutExpired) as e:
            log.warning("Tesseract indisponible : %r", e)
            raise OcrUnavailable from e
        if done.returncode != 0:
            log.warning("Tesseract en échec : %s", done.stderr[:300])
            raise OcrUnavailable
        return done.stdout.decode("utf-8", errors="replace")


PROVIDERS: dict[str, type[OcrProvider]] = {"tesseract": TesseractOcr}


def read_image(image: bytes) -> str:
    provider = PROVIDERS.get(settings.OCR_PROVIDER)
    if provider is None:
        log.warning("OCR_PROVIDER inconnu : %s", settings.OCR_PROVIDER)
        raise OcrUnavailable
    return provider().read(image)
