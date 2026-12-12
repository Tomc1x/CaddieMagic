"""Photos des produits et des recettes : vraies images seulement, rangées dans MEDIA_ROOT, servies sous /media/."""

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import Client

from apps.catalog.models import Product
from apps.recipes.models import Recipe

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64
JPEG = b"\xff\xd8\xff\xe0" + b"\x00" * 64


@pytest.fixture(autouse=True)
def media_root(tmp_path, settings):
    settings.MEDIA_ROOT = tmp_path
    return tmp_path


def upload(client, path, data, name="photo.png"):
    return client.post(f"/api{path}", {"image": SimpleUploadedFile(name, data)})


@pytest.mark.django_db
class TestProductPhoto:
    def test_upload_replace_and_serve(self, member, media_root):
        p = Product.objects.create(name="Lait", quantity=1, unit="L")
        first = upload(member, f"/products/{p.id}/photo", PNG).json()["image_url"]
        assert first.startswith("/media/products/") and first.endswith(".png")
        served = Client().get(first)
        assert served.status_code == 200 and served["Content-Type"] == "image/png"
        assert b"".join(served.streaming_content).startswith(b"\x89PNG")
        served.close()
        second = upload(member, f"/products/{p.id}/photo", JPEG, "x.jpg").json()["image_url"]
        assert second.endswith(".jpg")
        assert not (media_root / first.removeprefix("/media/")).exists()  # l'ancienne photo est supprimée

    def test_refuses_what_is_not_an_image(self, member):
        p = Product.objects.create(name="Lait", quantity=1, unit="L")
        r = upload(member, f"/products/{p.id}/photo", b"<script>alert(1)</script>", "evil.png")
        assert r.status_code == 422

    def test_refuses_a_huge_photo(self, member, settings):
        settings.MEDIA_MAX_BYTES = 100
        p = Product.objects.create(name="Lait", quantity=1, unit="L")
        assert upload(member, f"/products/{p.id}/photo", PNG + b"\x00" * 200).status_code == 422

    def test_remove_keeps_external_images_untouched(self, member):
        p = Product.objects.create(name="Lait", quantity=1, unit="L", image_url="https://images.openfoodfacts.org/x.jpg")
        assert member.delete_json(f"/products/{p.id}/photo").json()["image_url"] == ""


@pytest.mark.django_db
class TestRecipePhoto:
    def test_only_for_the_household_recipes(self, member, household):
        mine = Recipe.objects.create(household=household, name="Tarte", servings=4)
        shared = Recipe.objects.create(name="Imported", servings=2, source="themealdb", external_id="1")
        assert upload(member, f"/recipes/{mine.id}/photo", PNG).json()["image_url"].startswith("/media/recipes/")
        assert upload(member, f"/recipes/{shared.id}/photo", PNG).status_code == 403


@pytest.mark.django_db
def test_media_never_leaves_its_folder(media_root):
    (media_root.parent / "secret.txt").write_text("nope")
    assert Client().get("/media/../secret.txt").status_code == 404
    assert Client().get("/media/products/missing.png").status_code == 404
