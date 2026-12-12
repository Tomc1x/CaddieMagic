"""Magasins d'alimentation autour d'une position, d'après OpenStreetMap — gratuit et sans clé.

D'abord l'API Overpass (une seule requête, tous les types de commerce) ; si elle est saturée, ce qui arrive souvent,
Nominatim (une recherche par type, à une requête par seconde comme le demande sa charte d'usage).
La position est arrondie à ~1 km avant d'être envoyée : assez pour un rayon de 10 km, sans transmettre l'adresse
exacte de l'utilisateur. Réponses gardées en cache un jour. Si tout échoue, on renvoie simplement une liste vide.
"""

import logging
import time
from dataclasses import dataclass
from math import cos, radians

import httpx
from django.conf import settings
from django.core.cache import cache

from apps.catalog.providers.base import USER_AGENT

logger = logging.getLogger(__name__)
CACHE_SECONDS = 24 * 3600
FAILURE_CACHE_SECONDS = 5 * 60  # ne pas réinterroger en boucle des serveurs en panne
TIMEOUT_SECONDS = 8.0
NOMINATIM_KINDS = ("supermarket", "convenience", "marketplace", "greengrocer", "butcher")
SHOPS = "supermarket|convenience|greengrocer|butcher|bakery|organic|wholesale|frozen_food|deli|seafood|cheese"
MAX_PLACES = 80


@dataclass
class Place:
    osm_id: str  # « node/123 », « way/456 »…
    name: str
    address: str
    latitude: float
    longitude: float
    opening_hours: str


def _query(lat: float, lng: float, radius_m: int) -> str:
    around = f"(around:{radius_m},{lat},{lng})"
    return (
        "[out:json][timeout:10];("
        f'nwr["shop"~"^({SHOPS})$"]["name"]{around};'
        f'nwr["amenity"="marketplace"]["name"]{around};'
        f");out center tags {MAX_PLACES};"
    )


def _address(tags: dict) -> str:
    street = " ".join(p for p in (tags.get("addr:housenumber", ""), tags.get("addr:street", "")) if p)
    city = " ".join(p for p in (tags.get("addr:postcode", ""), tags.get("addr:city", "")) if p)
    return ", ".join(p for p in (street, city) if p)[:255]


def _place(el: dict) -> Place | None:
    tags = el.get("tags") or {}
    name = (tags.get("name") or "").strip()
    lat = el.get("lat", (el.get("center") or {}).get("lat"))
    lng = el.get("lon", (el.get("center") or {}).get("lon"))
    if not name or lat is None or lng is None or el.get("type") not in ("node", "way", "relation"):
        return None
    return Place(
        osm_id=f"{el['type']}/{el['id']}",
        name=name[:120],
        address=_address(tags),
        latitude=round(float(lat), 6),
        longitude=round(float(lng), 6),
        opening_hours=(tags.get("opening_hours") or "")[:120],
    )


def _overpass(http: httpx.Client, lat: float, lng: float, radius_m: int) -> list[Place]:
    res = http.post(settings.OVERPASS_URL, data={"data": _query(lat, lng, radius_m)}, headers={"User-Agent": USER_AGENT})
    res.raise_for_status()
    return [p for p in (_place(el) for el in res.json().get("elements") or []) if p]


def _nominatim_place(row: dict) -> Place | None:
    a = row.get("address") or {}
    name = (row.get("name") or "").strip()
    if not name or row.get("osm_type") not in ("node", "way", "relation"):
        return None
    street = " ".join(p for p in (a.get("house_number", ""), a.get("road", "")) if p)
    town = a.get("city") or a.get("town") or a.get("village") or a.get("municipality") or ""
    city = " ".join(p for p in (a.get("postcode", ""), town) if p)
    return Place(
        osm_id=f"{row['osm_type']}/{row['osm_id']}",
        name=name[:120],
        address=", ".join(p for p in (street, city) if p)[:255],
        latitude=round(float(row["lat"]), 6),
        longitude=round(float(row["lon"]), 6),
        opening_hours=((row.get("extratags") or {}).get("opening_hours") or "")[:120],
    )


def _nominatim(http: httpx.Client, lat: float, lng: float, radius_km: float, pause: float) -> list[Place]:
    dlat = radius_km / 111
    dlng = dlat / max(0.05, abs(cos(radians(lat))))
    box = f"{lng - dlng:.4f},{lat + dlat:.4f},{lng + dlng:.4f},{lat - dlat:.4f}"
    found: dict[str, Place] = {}
    for i, kind in enumerate(NOMINATIM_KINDS):
        if i:
            time.sleep(pause)
        params = {"q": f"[{kind}]", "format": "jsonv2", "viewbox": box, "bounded": 1, "limit": 40, "addressdetails": 1, "extratags": 1}
        res = http.get(settings.NOMINATIM_URL, params=params, headers={"User-Agent": USER_AGENT})
        res.raise_for_status()
        for p in (_nominatim_place(row) for row in res.json()):
            if p:
                found.setdefault(p.osm_id, p)
    return list(found.values())


def places_near(lat: float, lng: float, radius_km: float, client: httpx.Client | None = None, pause: float = 1.1) -> list[Place]:
    lat, lng, radius_m = round(lat, 2), round(lng, 2), int(radius_km * 1000)
    key = f"osm:shops:{lat}:{lng}:{radius_m}"
    cached = cache.get(key)
    if cached is not None:
        return cached
    http = client or httpx.Client(timeout=TIMEOUT_SECONDS)
    for name, source in (
        ("overpass", lambda: _overpass(http, lat, lng, radius_m)),
        ("nominatim", lambda: _nominatim(http, lat, lng, radius_km, pause)),
    ):
        try:
            places = source()
        except (httpx.HTTPError, ValueError, KeyError) as e:
            logger.warning("%s: %s", name, e)
            continue
        cache.set(key, places, CACHE_SECONDS)
        return places
    cache.set(key, [], FAILURE_CACHE_SECONDS)
    return []
