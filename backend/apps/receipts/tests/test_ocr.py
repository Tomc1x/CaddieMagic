import subprocess

import pytest

from apps.receipts import ocr


def test_tesseract_reads_the_image_from_stdin(monkeypatch, settings):
    settings.TESSERACT_CMD = "tess"
    settings.TESSERACT_LANG = "fra+eng"
    seen = {}

    def run(cmd, **kw):
        seen.update(cmd=cmd, input=kw["input"], timeout=kw["timeout"])
        return subprocess.CompletedProcess(cmd, 0, stdout=b"NUTELLA 3,19\n", stderr=b"")

    monkeypatch.setattr(ocr.subprocess, "run", run)
    assert ocr.read_image(b"png") == "NUTELLA 3,19\n"
    assert seen["cmd"][:2] == ["tess", "stdin"] and "fra+eng" in seen["cmd"] and seen["input"] == b"png" and seen["timeout"] > 0


@pytest.mark.parametrize("error", [FileNotFoundError(), subprocess.TimeoutExpired("t", 1), PermissionError()])
def test_missing_or_stuck_engine_is_reported(monkeypatch, error):
    def run(*a, **k):
        raise error

    monkeypatch.setattr(ocr.subprocess, "run", run)
    with pytest.raises(ocr.OcrUnavailable):
        ocr.read_image(b"png")


def test_engine_failure_is_reported(monkeypatch):
    monkeypatch.setattr(ocr.subprocess, "run", lambda cmd, **k: subprocess.CompletedProcess(cmd, 1, stdout=b"", stderr=b"boom"))
    with pytest.raises(ocr.OcrUnavailable):
        ocr.read_image(b"png")


def test_unknown_provider_is_a_clear_configuration_error(settings):
    settings.OCR_PROVIDER = "nope"
    with pytest.raises(ocr.OcrUnavailable):
        ocr.read_image(b"png")


def test_a_provider_can_be_plugged_in(settings):
    class Fake:
        def read(self, image: bytes) -> str:
            return "from fake"

    ocr.PROVIDERS["fake"] = Fake
    settings.OCR_PROVIDER = "fake"
    try:
        assert ocr.read_image(b"x") == "from fake"
    finally:
        del ocr.PROVIDERS["fake"]
