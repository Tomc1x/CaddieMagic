from ninja import Field, Router, Schema, Status
from ninja.errors import HttpError

from apps.core.auth import require_admin

from .geo import distance_km
from .models import Store

router = Router(tags=["stores"])


class StoreIn(Schema):
    name: str = Field(max_length=120)
    address: str = Field("", max_length=255)
    latitude: float | None = Field(None, ge=-90, le=90)
    longitude: float | None = Field(None, ge=-180, le=180)
    opening_hours: str = Field("", max_length=120)
    favorite: bool = False


class StoreOut(Schema):
    id: int
    name: str
    address: str
    latitude: float | None
    longitude: float | None
    opening_hours: str
    favorite: bool
    distance_km: float | None = None


def _clean(data: StoreIn) -> dict:
    name = data.name.strip()
    if not name:
        raise HttpError(422, "A name is required.")
    if (data.latitude is None) != (data.longitude is None):
        raise HttpError(422, "Latitude and longitude go together.")
    return {
        "name": name,
        "address": data.address.strip(),
        "latitude": data.latitude,
        "longitude": data.longitude,
        "opening_hours": data.opening_hours.strip(),
        "favorite": data.favorite,
    }


def _out(s: Store, distance: float | None = None) -> StoreOut:
    return StoreOut(
        id=s.id,
        name=s.name,
        address=s.address,
        latitude=float(s.latitude) if s.latitude is not None else None,
        longitude=float(s.longitude) if s.longitude is not None else None,
        opening_hours=s.opening_hours,
        favorite=s.favorite,
        distance_km=distance,
    )


@router.get("/stores", response=list[StoreOut])
def list_stores(request, lat: float | None = None, lng: float | None = None):
    """Magasins du foyer. Avec `lat`/`lng` (position de l'utilisateur) : distance et tri du plus proche au plus loin."""
    if (lat is None) != (lng is None):
        raise HttpError(422, "Latitude and longitude go together.")
    if lat is not None and not (-90 <= lat <= 90 and -180 <= lng <= 180):
        raise HttpError(422, "Invalid position.")
    out = []
    for s in Store.objects.all():
        d = None
        if lat is not None and s.latitude is not None:
            d = round(distance_km(lat, lng, float(s.latitude), float(s.longitude)), 2)
        out.append(_out(s, d))
    if lat is not None:
        out.sort(key=lambda s: (s.distance_km is None, s.distance_km or 0, s.name))
    return out


@router.post("/stores", response={201: StoreOut})
def create_store(request, data: StoreIn):
    return Status(201, _out(Store.objects.create(**_clean(data))))


@router.put("/stores/{store_id}", response=StoreOut)
def update_store(request, store_id: int, data: StoreIn):
    s = Store.objects.filter(id=store_id).first()
    if s is None:
        raise HttpError(404, "Store not found.")
    for k, v in _clean(data).items():
        setattr(s, k, v)
    s.save()
    return _out(s)


@router.delete("/stores/{store_id}", response={204: None})
def delete_store(request, store_id: int):
    require_admin(request)  # supprimer un magasin efface son historique de prix
    deleted, _ = Store.objects.filter(id=store_id).delete()
    if not deleted:
        raise HttpError(404, "Store not found.")
    return Status(204, None)
