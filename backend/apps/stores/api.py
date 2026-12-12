from math import cos, radians

from django.conf import settings
from django.db import IntegrityError
from django.db.models import Count, Max, Q
from ninja import Field, Router, Schema, Status
from ninja.errors import HttpError

from apps.core.auth import require_admin

from . import aisles as aisle_rules
from . import osm
from .geo import distance_km
from .models import Aisle, HouseholdStore, ProductAisle, Store

router = Router(tags=["stores"])


class StoreIn(Schema):
    name: str = Field(max_length=120)
    address: str = Field("", max_length=255)
    latitude: float | None = Field(None, ge=-90, le=90)
    longitude: float | None = Field(None, ge=-180, le=180)
    opening_hours: str = Field("", max_length=120)
    favorite: bool = False
    default_aisles: bool = True  # crée les rayons habituels (modifiables) à la création du magasin
    osm_id: str = Field("", max_length=32, pattern=r"^((node|way|relation)/\d+)?$")  # repris d'OpenStreetMap


class StoreOut(Schema):
    id: int
    name: str
    address: str
    latitude: float | None
    longitude: float | None
    opening_hours: str
    favorite: bool
    distance_km: float | None = None
    osm_id: str = ""


class NearbyOut(Schema):
    """Un magasin proche : déjà connu (`id`) ou trouvé sur OpenStreetMap (`id` vide, créé à l'ajout)."""

    id: int | None
    osm_id: str
    name: str
    address: str
    latitude: float
    longitude: float
    opening_hours: str
    distance_km: float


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
    }


def household_store_ids(household) -> set[int]:
    """Les magasins que suit ce foyer (« mes magasins »)."""
    return set(HouseholdStore.objects.filter(household=household).values_list("store_id", flat=True))


def household_stores(household):
    return Store.objects.filter(household_links__household=household)


def _follow(household, store: Store, favorite: bool | None = None) -> HouseholdStore:
    link, _ = HouseholdStore.objects.get_or_create(household=household, store=store)
    if favorite is not None and link.favorite != favorite:
        link.favorite = favorite
        link.save(update_fields=["favorite"])
    return link


def _favorites(household) -> set[int]:
    return set(HouseholdStore.objects.filter(household=household, favorite=True).values_list("store_id", flat=True))


def _out(s: Store, distance: float | None = None, favorite: bool = False) -> StoreOut:
    return StoreOut(
        id=s.id,
        name=s.name,
        address=s.address,
        latitude=float(s.latitude) if s.latitude is not None else None,
        longitude=float(s.longitude) if s.longitude is not None else None,
        opening_hours=s.opening_hours,
        favorite=favorite,
        distance_km=distance,
        osm_id=s.osm_id,
    )


def _check_position(lat: float | None, lng: float | None) -> None:
    if (lat is None) != (lng is None):
        raise HttpError(422, "Latitude and longitude go together.")
    if lat is not None and not (-90 <= lat <= 90 and -180 <= lng <= 180):
        raise HttpError(422, "Invalid position.")


def _ranked(stores, favorites: set[int], lat: float | None, lng: float | None) -> list[StoreOut]:
    out = []
    for s in stores:
        d = None
        if lat is not None and s.latitude is not None:
            d = round(distance_km(lat, lng, float(s.latitude), float(s.longitude)), 2)
        out.append(_out(s, d, s.id in favorites))
    if lat is not None:
        out.sort(key=lambda s: (s.distance_km is None, s.distance_km or 0, s.name))
    return out


@router.get("/stores", response=list[StoreOut])
def list_stores(request, lat: float | None = None, lng: float | None = None):
    """Magasins du foyer. Avec `lat`/`lng` (position de l'utilisateur) : distance et tri du plus proche au plus loin."""
    _check_position(lat, lng)
    return _ranked(household_stores(request.household), _favorites(request.household), lat, lng)


@router.get("/stores/directory", response=list[StoreOut])
def directory(request, q: str = "", lat: float | None = None, lng: float | None = None):
    """Les magasins connus de tous les foyers que ce foyer ne suit pas encore, pour les ajouter sans les ressaisir."""
    _check_position(lat, lng)
    rows = Store.objects.exclude(id__in=household_store_ids(request.household))
    if q.strip():
        rows = rows.filter(Q(name__icontains=q.strip()) | Q(address__icontains=q.strip()))
    if lat is None:
        return _ranked(rows[:50], set(), lat, lng)
    return _ranked(_within(rows, lat, lng), set(), lat, lng)[:50]


def _within(rows, lat: float, lng: float) -> list[Store]:
    """Les magasins situés dans le rayon de recherche (ceux sans coordonnées sont écartés)."""
    radius = settings.STORES_NEARBY_RADIUS_KM
    # pré-filtre grossier sur un carré (1° de latitude ≈ 111 km), puis distance exacte
    box = radius / 111 + 0.01
    lng_box = box / max(0.05, abs(cos(radians(lat))))
    rows = rows.filter(latitude__range=(lat - box, lat + box), longitude__range=(lng - lng_box, lng + lng_box))
    return [s for s in rows if distance_km(lat, lng, float(s.latitude), float(s.longitude)) <= radius]


SAME_PLACE_KM = 0.15  # un magasin saisi à la main et un lieu OSM du même nom à moins de 150 m : le même magasin


def _same_place(s: Store, p: osm.Place) -> bool:
    close = distance_km(p.latitude, p.longitude, float(s.latitude), float(s.longitude)) <= SAME_PLACE_KM
    return close and s.name.casefold() == p.name.casefold()


@router.get("/stores/nearby", response=list[NearbyOut])
def nearby(request, lat: float, lng: float):
    """Les magasins d'alimentation autour de l'utilisateur que le foyer ne suit pas encore : ceux de la base commune,
    complétés par OpenStreetMap. Du plus proche au plus loin."""
    _check_position(lat, lng)
    mine = household_store_ids(request.household)
    near = _within(Store.objects.all(), lat, lng)
    out = [
        NearbyOut(
            id=s.id,
            osm_id=s.osm_id,
            name=s.name,
            address=s.address,
            latitude=float(s.latitude),
            longitude=float(s.longitude),
            opening_hours=s.opening_hours,
            distance_km=round(distance_km(lat, lng, float(s.latitude), float(s.longitude)), 2),
        )
        for s in near
        if s.id not in mine
    ]
    places = osm.places_near(lat, lng, settings.STORES_NEARBY_RADIUS_KM)
    known = set(Store.objects.filter(osm_id__in=[p.osm_id for p in places]).values_list("osm_id", flat=True))
    for p in places:
        if p.osm_id in known:
            continue  # déjà dans la base : proposé ci-dessus, ou déjà suivi
        if any(_same_place(s, p) for s in near):
            continue
        d = round(distance_km(lat, lng, p.latitude, p.longitude), 2)
        if d <= settings.STORES_NEARBY_RADIUS_KM:
            out.append(NearbyOut(id=None, distance_km=d, **p.__dict__))
    out.sort(key=lambda s: (s.distance_km, s.name))
    return out[:30]


@router.post("/stores", response={201: StoreOut})
def create_store(request, data: StoreIn):
    """Crée un magasin. Repris d'OpenStreetMap et déjà connu d'un autre foyer : on suit simplement celui-là."""
    existing = Store.objects.filter(osm_id=data.osm_id).first() if data.osm_id else None
    if existing:
        link = _follow(request.household, existing, data.favorite)
        return Status(201, _out(existing, favorite=link.favorite))
    store = Store.objects.create(**_clean(data), osm_id=data.osm_id)
    if data.default_aisles:
        aisle_rules.seed_default_aisles(store, request.user.language)
    _follow(request.household, store, data.favorite)
    return Status(201, _out(store, favorite=data.favorite))


@router.post("/stores/{store_id}/follow", response={201: StoreOut})
def follow_store(request, store_id: int):
    """Ajoute un magasin déjà connu à « mes magasins »."""
    store = _store(store_id)
    link = _follow(request.household, store)
    return Status(201, _out(store, favorite=link.favorite))


@router.put("/stores/{store_id}", response=StoreOut)
def update_store(request, store_id: int, data: StoreIn):
    s = _my_store(request, store_id)
    for k, v in _clean(data).items():
        setattr(s, k, v)
    s.save()
    link = _follow(request.household, s, data.favorite)
    return _out(s, favorite=link.favorite)


@router.delete("/stores/{store_id}", response={204: None})
def delete_store(request, store_id: int):
    """Retire le magasin de « mes magasins ». S'il n'est suivi par aucun autre foyer, il disparaît avec ses prix."""
    require_admin(request)
    store = _my_store(request, store_id)
    HouseholdStore.objects.filter(household=request.household, store=store).delete()
    if not store.household_links.exists():
        store.delete()
    return Status(204, None)


# ───────── Rayons ─────────
class AisleIn(Schema):
    name: str = Field(max_length=60)


class AisleOut(Schema):
    id: int
    name: str
    position: int
    product_count: int = 0


class OrderIn(Schema):
    ids: list[int]


class AssignIn(Schema):
    aisle_id: int | None = None


class AssignOut(Schema):
    product_id: int
    aisle_id: int | None


class TrackedProduct(Schema):
    product_id: int
    name: str
    brand: str
    quantity: float
    unit: str
    price: float | None
    observed_on: str | None
    aisle_id: int | None


def _store(store_id: int) -> Store:
    """Un magasin de la base commune (rayons et prix sont partagés entre foyers)."""
    store = Store.objects.filter(id=store_id).first()
    if store is None:
        raise HttpError(404, "Store not found.")
    return store


def _my_store(request, store_id: int) -> Store:
    """Un magasin suivi par le foyer : seuls ceux-là se modifient ou se retirent."""
    store = household_stores(request.household).filter(id=store_id).first()
    if store is None:
        raise HttpError(404, "Store not found.")
    return store


def _aisle_out(a: Aisle, count: int = 0) -> AisleOut:
    return AisleOut(id=a.id, name=a.name, position=a.position, product_count=count)


def _list_aisles(store: Store) -> list[AisleOut]:
    rows = store.aisles.annotate(n=Count("product_links")).order_by("position", "id")
    return [_aisle_out(a, a.n) for a in rows]


def _clean_name(name: str) -> str:
    name = name.strip()
    if not name:
        raise HttpError(422, "A name is required.")
    return name


@router.get("/stores/{store_id}/aisles", response=list[AisleOut])
def list_aisles(request, store_id: int):
    return _list_aisles(_store(store_id))


@router.post("/stores/{store_id}/aisles", response={201: AisleOut})
def create_aisle(request, store_id: int, data: AisleIn):
    store = _store(store_id)
    name = _clean_name(data.name)
    if store.aisles.filter(name__iexact=name).exists():
        raise HttpError(409, "This aisle already exists.")
    position = (store.aisles.aggregate(m=Max("position"))["m"] or 0) + 1
    try:
        return Status(201, _aisle_out(Aisle.objects.create(store=store, name=name, position=position)))
    except IntegrityError as e:
        raise HttpError(409, "This aisle already exists.") from e


@router.put("/stores/{store_id}/aisles/order", response=list[AisleOut])
def order_aisles(request, store_id: int, data: OrderIn):
    store = _store(store_id)
    if not aisle_rules.reorder(store, data.ids):
        raise HttpError(422, "The list must contain every aisle of this store exactly once.")
    return _list_aisles(store)


@router.put("/aisles/{aisle_id}", response=AisleOut)
def rename_aisle(request, aisle_id: int, data: AisleIn):
    a = Aisle.objects.filter(id=aisle_id).first()
    if a is None:
        raise HttpError(404, "Aisle not found.")
    name = _clean_name(data.name)
    if a.store.aisles.filter(name__iexact=name).exclude(id=a.id).exists():
        raise HttpError(409, "This aisle already exists.")
    a.name = name
    a.save(update_fields=["name"])
    return _aisle_out(a, a.product_links.count())


@router.delete("/aisles/{aisle_id}", response={204: None})
def delete_aisle(request, aisle_id: int):
    deleted, _ = Aisle.objects.filter(id=aisle_id).delete()  # les produits restent, simplement sans rayon
    if not deleted:
        raise HttpError(404, "Aisle not found.")
    return Status(204, None)


@router.put("/stores/{store_id}/products/{product_id}/aisle", response=AssignOut)
def assign_aisle(request, store_id: int, product_id: int, data: AssignIn):
    from apps.catalog.models import Product

    store = _store(store_id)
    product = Product.objects.filter(id=product_id).first()
    if product is None:
        raise HttpError(404, "Product not found.")
    if data.aisle_id is None:
        ProductAisle.objects.filter(store=store, product=product).delete()
        return AssignOut(product_id=product.id, aisle_id=None)
    aisle = store.aisles.filter(id=data.aisle_id).first()
    if aisle is None:
        raise HttpError(422, "This aisle does not belong to this store.")
    ProductAisle.objects.update_or_create(store=store, product=product, defaults={"aisle": aisle})
    return AssignOut(product_id=product.id, aisle_id=aisle.id)


@router.get("/stores/{store_id}/products", response=list[TrackedProduct])
def tracked_products(request, store_id: int):
    """Produits suivis dans ce magasin : ceux qui ont un prix relevé ici ou un rayon attribué ici."""
    from apps.catalog.models import PriceReading, Product

    store = _store(store_id)
    aisle_of = dict(store.product_aisles.values_list("product_id", "aisle_id"))
    latest: dict[int, PriceReading] = {}
    for r in PriceReading.objects.filter(store=store).order_by("observed_on", "id"):
        latest[r.product_id] = r
    ids = set(aisle_of) | set(latest)
    out = []
    for p in Product.objects.filter(id__in=ids).order_by("name"):
        r = latest.get(p.id)
        out.append(
            TrackedProduct(
                product_id=p.id, name=p.name, brand=p.brand, quantity=float(p.quantity), unit=p.unit,
                price=float(r.price) if r else None, observed_on=r.observed_on.isoformat() if r else None, aisle_id=aisle_of.get(p.id),
            )
        )  # fmt: skip
    return out
