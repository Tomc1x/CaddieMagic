"""L'interface compilée est servie par Django : toute route inconnue de l'API renvoie index.html."""

import pytest
from django.test import Client


@pytest.fixture
def dist(tmp_path, settings):
    (tmp_path / "index.html").write_text("<!doctype html><title>CaddieMagic</title>", encoding="utf-8")
    settings.FRONTEND_DIST = tmp_path
    return tmp_path


@pytest.mark.django_db
@pytest.mark.parametrize("path", ["/", "/lists/12", "/settings/household?x=1"])
def test_routes_of_the_interface_return_index(dist, path):
    r = Client().get(path)
    assert r.status_code == 200 and b"CaddieMagic" in b"".join(r.streaming_content)
    assert "no-cache" in r["Cache-Control"] or "max-age=0" in r["Cache-Control"]


@pytest.mark.django_db
def test_api_routes_are_not_swallowed(dist):
    assert Client().get("/api/health").json() == {"status": "ok"}
    assert Client().get("/api/does-not-exist").status_code == 404


@pytest.mark.django_db
def test_without_a_build_the_interface_is_a_404(tmp_path, settings):
    settings.FRONTEND_DIST = tmp_path
    assert Client().get("/lists").status_code == 404
