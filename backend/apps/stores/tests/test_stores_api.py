import pytest

from apps.stores.models import Store

pytestmark = pytest.mark.django_db


def test_requires_authentication(anon):
    assert anon.get_json("/stores").status_code == 401
    assert anon.post_json("/stores", {"name": "X"}).status_code == 401


def test_list_is_ordered_and_includes_favorite(member):
    Store.objects.create(name="Supermarché Nord", address="Av. des Frères Lumière, Lyon")
    Store.objects.create(name="Bio & Co", favorite=True)
    r = member.get_json("/stores")
    assert r.status_code == 200
    assert [s["name"] for s in r.json()] == ["Bio & Co", "Supermarché Nord"]
    assert r.json()[0]["favorite"] is True and r.json()[0]["distance_km"] is None


def test_any_member_can_create_a_store_with_coordinates(member):
    r = member.post_json(
        "/stores", {"name": " Marché du Centre ", "address": "12 place de la Mairie, Lyon", "latitude": 45.7640, "longitude": 4.8357}
    )
    assert r.status_code == 201
    body = r.json()
    assert body["name"] == "Marché du Centre" and body["latitude"] == 45.764 and body["longitude"] == 4.8357


def test_create_by_hand_without_coordinates(member):
    r = member.post_json("/stores", {"name": "Épicerie", "address": "3 rue X"})
    assert r.status_code == 201 and r.json()["latitude"] is None


@pytest.mark.parametrize(
    "payload",
    [
        {"name": "  "},
        {"name": "X", "latitude": 95, "longitude": 4},
        {"name": "X", "latitude": 45, "longitude": 190},
        {"name": "X", "latitude": 45},  # une seule coordonnée : incohérent
    ],
)
def test_create_validation(member, payload):
    assert member.post_json("/stores", payload).status_code == 422
    assert Store.objects.count() == 0


def test_update_store(member):
    s = Store.objects.create(name="Old")
    r = member.put_json(f"/stores/{s.id}", {"name": "New", "address": "1 rue Y", "favorite": True, "opening_hours": "08:00–19:30"})
    assert r.status_code == 200
    s.refresh_from_db()
    assert (s.name, s.address, s.favorite, s.opening_hours) == ("New", "1 rue Y", True, "08:00–19:30")
    assert member.put_json("/stores/9999", {"name": "Z"}).status_code == 404


def test_only_admin_can_delete(member, admin):
    s = Store.objects.create(name="Gone")
    assert member.delete_json(f"/stores/{s.id}").status_code == 403
    assert Store.objects.count() == 1
    assert admin.delete_json(f"/stores/{s.id}").status_code == 204
    assert admin.delete_json(f"/stores/{s.id}").status_code == 404


def test_distance_is_computed_from_a_position(member):
    Store.objects.create(name="Lyon centre", latitude=45.7640, longitude=4.8357)
    Store.objects.create(name="Paris", latitude=48.8566, longitude=2.3522)
    Store.objects.create(name="Sans coordonnées")
    r = member.get_json("/stores", lat=45.7578, lng=4.8320)  # Lyon Bellecour
    by_name = {s["name"]: s["distance_km"] for s in r.json()}
    assert 0.5 < by_name["Lyon centre"] < 1.0
    assert 390 < by_name["Paris"] < 400
    assert by_name["Sans coordonnées"] is None
    # tri : les plus proches d'abord, ceux sans distance à la fin
    assert [s["name"] for s in r.json()] == ["Lyon centre", "Paris", "Sans coordonnées"]


def test_invalid_position_is_rejected(member):
    assert member.get_json("/stores", lat=200, lng=4).status_code == 422
    assert member.get_json("/stores", lat=45).status_code == 422
