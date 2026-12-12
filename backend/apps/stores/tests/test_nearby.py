import httpx
import pytest
from django.core.cache import cache

from apps.core.testing import make_store
from apps.stores import osm
from apps.stores.models import HouseholdStore, Store

pytestmark = pytest.mark.django_db
HOME = {"lat": 16.2411, "lng": -61.5331}  # Pointe-à-Pitre


@pytest.fixture(autouse=True)
def _clear():
    cache.clear()


def place(osm_id, name, lat, lng, **kw):
    return osm.Place(
        osm_id=osm_id, name=name, address=kw.get("address", ""), latitude=lat, longitude=lng, opening_hours=kw.get("hours", "")
    )


@pytest.fixture
def overpass(monkeypatch):
    found: list[osm.Place] = []
    monkeypatch.setattr(osm, "places_near", lambda lat, lng, radius_km: list(found))
    return found


class TestOverpassClient:
    def test_maps_nodes_and_ways_and_rounds_the_position_sent(self):
        seen = {}

        def handler(req: httpx.Request):
            seen["body"] = req.content.decode()
            seen["ua"] = req.headers["user-agent"]
            return httpx.Response(
                200,
                json={
                    "elements": [
                        {
                            "type": "node",
                            "id": 1,
                            "lat": 16.25,
                            "lon": -61.58,
                            "tags": {
                                "name": "Carrefour Destreland",
                                "shop": "supermarket",
                                "addr:street": "Rue de Destreland",
                                "addr:postcode": "97122",
                                "addr:city": "Baie-Mahault",
                                "opening_hours": "Mo-Sa 08:00-20:30",
                            },
                        },
                        {"type": "way", "id": 2, "center": {"lat": 16.24, "lon": -61.53}, "tags": {"name": "Marché Saint-Antoine"}},
                        {"type": "node", "id": 3, "lat": 16.2, "lon": -61.5, "tags": {"shop": "convenience"}},  # sans nom : ignoré
                    ]
                },
            )

        places = osm.places_near(16.24113, -61.53312, 10, client=httpx.Client(transport=httpx.MockTransport(handler)))
        assert [p.osm_id for p in places] == ["node/1", "way/2"]
        assert places[0].address == "Rue de Destreland, 97122 Baie-Mahault" and places[0].opening_hours == "Mo-Sa 08:00-20:30"
        assert places[1].latitude == 16.24
        assert "16.24" in seen["body"] and "16.24113" not in seen["body"]  # position arrondie à ~1 km
        assert "CaddieMagic" in seen["ua"]

    def test_answers_are_cached_and_failures_give_nothing(self):
        calls = []

        def ok(req):
            calls.append(1)
            return httpx.Response(200, json={"elements": [{"type": "node", "id": 9, "lat": 1, "lon": 1, "tags": {"name": "Épicerie"}}]})

        client = httpx.Client(transport=httpx.MockTransport(ok))
        assert len(osm.places_near(1, 1, 10, client=client)) == 1
        assert len(osm.places_near(1, 1, 10, client=client)) == 1
        assert calls == [1]
        broken = httpx.Client(transport=httpx.MockTransport(lambda req: httpx.Response(504)))
        assert osm.places_near(2, 2, 10, client=broken) == []


def test_falls_back_on_nominatim_when_overpass_is_busy():
    asked = []

    def handler(req: httpx.Request):
        if req.method == "POST":
            return httpx.Response(504)
        asked.append(req.url.params["q"])
        if req.url.params["q"] != "[supermarket]":
            return httpx.Response(200, json=[])
        return httpx.Response(
            200,
            json=[
                {
                    "osm_type": "way",
                    "osm_id": 5,
                    "lat": "16.2401",
                    "lon": "-61.5302",
                    "name": "Super U",
                    "address": {"house_number": "2", "road": "Rue Frébault", "postcode": "97110", "city": "Pointe-à-Pitre"},
                    "extratags": {"opening_hours": "Mo-Sa 07:30-20:00"},
                },
                {"osm_type": "node", "osm_id": 6, "lat": "16.2", "lon": "-61.5", "name": ""},
            ],
        )

    places = osm.places_near(16.2411, -61.5331, 10, client=httpx.Client(transport=httpx.MockTransport(handler)), pause=0)
    assert [(p.osm_id, p.name, p.address, p.opening_hours) for p in places] == [
        ("way/5", "Super U", "2 Rue Frébault, 97110 Pointe-à-Pitre", "Mo-Sa 07:30-20:00")
    ]
    assert asked[0] == "[supermarket]" and "[marketplace]" in asked


class TestNearby:
    def test_known_stores_within_the_radius_then_osm_places_sorted_by_distance(self, member, overpass):
        known = Store.objects.create(name="Leader Price Abymes", latitude=16.27, longitude=-61.50)  # ~4,8 km
        Store.objects.create(name="Super U Lyon", latitude=45.76, longitude=4.83)  # bien trop loin
        make_store(name="Déjà suivi", latitude=16.2412, longitude=-61.5332)
        overpass += [
            place("node/1", "Carrefour Destreland", 16.25, -61.58, address="Baie-Mahault", hours="Mo-Sa 08:00-20:30"),
            place("way/2", "Marché Saint-Antoine", 16.2405, -61.5340),
            place("node/3", "Hors rayon", 16.5, -61.0),
        ]
        r = member.get_json("/stores/nearby", **HOME)
        assert r.status_code == 200
        rows = r.json()
        assert [s["name"] for s in rows] == ["Marché Saint-Antoine", "Leader Price Abymes", "Carrefour Destreland"]
        assert rows[1]["id"] == known.id and rows[0]["id"] is None and rows[0]["osm_id"] == "way/2"
        assert rows[2]["opening_hours"] == "Mo-Sa 08:00-20:30" and rows[2]["distance_km"] > 4

    def test_an_osm_place_already_in_the_shared_base_is_not_proposed_twice(self, member, overpass):
        Store.objects.create(name="Carrefour Destreland", latitude=16.25, longitude=-61.58, osm_id="node/1")
        Store.objects.create(name="Marché Saint-Antoine", latitude=16.2406, longitude=-61.5341)  # saisi à la main au même endroit
        overpass += [place("node/1", "Carrefour Destreland", 16.25, -61.58), place("way/2", "marché saint-antoine", 16.2405, -61.5340)]
        rows = member.get_json("/stores/nearby", **HOME).json()
        assert sorted(s["name"] for s in rows) == ["Carrefour Destreland", "Marché Saint-Antoine"]
        assert all(s["id"] is not None for s in rows)

    def test_position_is_required_and_checked(self, member, overpass):
        assert member.get_json("/stores/nearby").status_code == 422
        assert member.get_json("/stores/nearby", lat=200, lng=0).status_code == 422

    def test_needs_a_household(self, anon):
        assert anon.get_json("/stores/nearby", **HOME).status_code == 401


class TestAddFromOsm:
    def test_creates_the_store_with_its_osm_id(self, member, household):
        r = member.post_json(
            "/stores", {"name": "Marché Saint-Antoine", "address": "", "latitude": 16.2405, "longitude": -61.534, "osm_id": "way/2"}
        )
        assert r.status_code == 201 and r.json()["osm_id"] == "way/2"
        assert Store.objects.get(osm_id="way/2").aisles.exists()

    def test_a_place_added_by_another_household_is_followed_not_duplicated(self, member, household):
        existing = Store.objects.create(name="Carrefour Destreland", latitude=16.25, longitude=-61.58, osm_id="node/1")
        r = member.post_json("/stores", {"name": "Carrefour Destreland", "latitude": 16.25, "longitude": -61.58, "osm_id": "node/1"})
        assert r.status_code == 201 and r.json()["id"] == existing.id
        assert Store.objects.filter(osm_id="node/1").count() == 1
        assert HouseholdStore.objects.filter(household=household, store=existing).exists()

    def test_rejects_a_malformed_osm_id(self, member):
        assert member.post_json("/stores", {"name": "X", "osm_id": "javascript:1"}).status_code == 422


def test_directory_with_a_position_keeps_only_nearby_stores(member):
    Store.objects.create(name="Proche", latitude=16.25, longitude=-61.58)
    Store.objects.create(name="Lointain", latitude=45.76, longitude=4.83)
    Store.objects.create(name="Sans position")
    rows = member.get_json("/stores/directory", **HOME).json()
    assert [s["name"] for s in rows] == ["Proche"]
    assert {s["name"] for s in member.get_json("/stores/directory").json()} == {"Proche", "Lointain", "Sans position"}
