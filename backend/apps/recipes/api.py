from datetime import date, timedelta
from decimal import Decimal
from typing import Literal

from django.db import transaction
from ninja import Field, Query, Router, Schema, Status
from ninja.errors import HttpError

from apps.accounts.models import Household
from apps.catalog.models import Product
from apps.inventory.models import Reason, StockMovement
from apps.shopping.models import ListItem, ShoppingList

from . import providers
from .models import Meal, MealSlot, Recipe, RecipeIngredient, Utensil
from .services import Availability, availability, load_stock

router = Router(tags=["recipes"])
QUICK_MINUTES = 20
COOKABLE_SHARE = 0.5  # au moins la moitié des ingrédients à la maison
LEFTOVER_DAYS = 3
REPEAT_WEEKS = 3
WEEKDAYS = {"Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"}
MealName = Literal["morning", "noon", "evening"]


# ───────── Schémas ─────────
class IngredientIn(Schema):
    name: str = Field(min_length=1, max_length=120)
    quantity: float | None = Field(None, gt=0, lt=100000)
    unit: str = Field("", max_length=20)
    product_id: int | None = None


class RecipeIn(Schema):
    name: str = Field(min_length=1, max_length=200)
    servings: int = Field(4, gt=0, le=100)
    minutes: int | None = Field(None, ge=0, le=6000)
    kcal: int | None = Field(None, ge=0, le=20000)
    steps: list[str] = []
    ingredients: list[IngredientIn] = Field(min_length=1)
    utensils: list[str] = []
    image_url: str = Field("", max_length=500)


class IngredientOut(Schema):
    name: str
    quantity: float | None
    unit: str
    product_id: int | None
    have: bool


class UtensilRef(Schema):
    name: str
    owned: bool


class RecipeSummary(Schema):
    id: int
    name: str
    servings: int
    minutes: int | None
    kcal: int | None
    image_url: str
    source: str
    have: int
    total: int
    missing_utensils: list[str]


class RecipeOut(RecipeSummary):
    people: int
    steps: list[str]
    ingredients: list[IngredientOut]
    utensils: list[UtensilRef]


class RecipeFilters(Schema):
    q: str = ""
    cookable: bool = False
    quick: bool = False


class PeopleQuery(Schema):
    people: int | None = Field(None, gt=0, le=100)


class OnlineQuery(Schema):
    q: str = Field(min_length=1, max_length=100)


class OnlineRecipe(Schema):
    source: str
    external_id: str
    name: str
    image_url: str
    imported_id: int | None


class ImportIn(Schema):
    source: str
    external_id: str


class ToListIn(Schema):
    list_id: int
    people: int | None = Field(None, gt=0, le=100)


class ToListOut(Schema):
    added: int
    list_name: str


class CookIn(Schema):
    people: int | None = Field(None, gt=0, le=100)


class CookOut(Schema):
    used: int
    not_found: list[str]


class UtensilOut(Schema):
    id: int
    name: str
    owned: bool


class UtensilIn(Schema):
    name: str = Field(min_length=1, max_length=80)


class UtensilPatch(Schema):
    owned: bool


class SlotIn(Schema):
    recipe_id: int | None = None
    label: str = Field("", max_length=200)
    people: int = Field(gt=0, le=100)
    leftovers: int = Field(0, ge=0, le=100)
    from_leftovers: bool = False
    repeat: bool = False


class SlotOut(Schema):
    day: str
    meal: str
    recipe_id: int | None
    name: str
    image_url: str
    people: int
    leftovers: int
    from_leftovers: bool


class WeekQuery(Schema):
    start: date | None = None


class WeekOut(Schema):
    start: str
    days: list[str]
    slots: list[SlotOut]


class LeftoverQuery(Schema):
    day: date


class Leftover(Schema):
    day: str
    meal: str
    recipe_id: int
    name: str
    portions: int


class GenerateIn(Schema):
    start: date
    list_id: int | None = None
    name: str = Field("", max_length=120)


class GenerateOut(Schema):
    list_id: int
    name: str
    added: int


class HabitsIO(Schema):
    meals_home: dict[MealName, bool]
    shopping_days: list[str]
    portions: float = Field(gt=0, le=10)


# ───────── Aides ─────────
def _get(recipe_id: int) -> Recipe:
    r = Recipe.objects.prefetch_related("ingredients", "utensils").filter(id=recipe_id).first()
    if r is None:
        raise HttpError(404, "Recipe not found.")
    return r


def _ratio(r: Recipe, people: int | None) -> Decimal:
    return Decimal(people or r.servings) / Decimal(r.servings)


def _checks(r: Recipe, ratio: Decimal, stock) -> list[tuple[RecipeIngredient, Availability]]:
    return [(i, availability(i, ratio, stock)) for i in r.ingredients.all()]


def _summary_fields(r: Recipe, checks) -> dict:
    return {
        "id": r.id,
        "name": r.name,
        "servings": r.servings,
        "minutes": r.minutes,
        "kcal": r.kcal,
        "image_url": r.image_url,
        "source": r.source,
        "have": sum(1 for _, a in checks if a.have),
        "total": len(checks),
        "missing_utensils": [u.name for u in r.utensils.all() if not u.owned],
    }


def _detail(r: Recipe, people: int | None = None) -> RecipeOut:
    ratio = _ratio(r, people)
    checks = _checks(r, ratio, load_stock())
    return RecipeOut(
        **_summary_fields(r, checks),
        people=people or r.servings,
        steps=r.steps,
        ingredients=[
            IngredientOut(
                name=i.name,
                quantity=float((i.quantity * ratio).quantize(Decimal("0.01"))) if i.quantity is not None else None,
                unit=i.unit,
                product_id=i.product_id,
                have=a.have,
            )
            for i, a in checks
        ],
        utensils=[UtensilRef(name=u.name, owned=u.owned) for u in r.utensils.all()],
    )


def _save(r: Recipe, data: RecipeIn) -> None:
    name = data.name.strip()
    if not name:
        raise HttpError(422, "A name is required.")
    r.name, r.servings, r.minutes, r.kcal, r.image_url = name, data.servings, data.minutes, data.kcal, data.image_url
    r.steps = [s.strip() for s in data.steps if s.strip()]
    r.save()
    r.ingredients.all().delete()
    for i in data.ingredients:
        RecipeIngredient.objects.create(
            recipe=r,
            name=i.name.strip(),
            quantity=Decimal(str(i.quantity)) if i.quantity is not None else None,
            unit=i.unit.strip(),
            product_id=i.product_id if i.product_id and Product.objects.filter(id=i.product_id).exists() else None,
        )
    r.utensils.set([_utensil(n) for n in data.utensils if n.strip()])


def _utensil(name: str) -> Utensil:
    name = name.strip()
    return Utensil.objects.filter(name__iexact=name).first() or Utensil.objects.create(name=name)


def _add_to_list(lst: ShoppingList, name: str, product_id: int | None, quantity: Decimal, user) -> bool:
    """Ajoute un article ; un produit déjà présent voit sa quantité augmenter, un texte libre déjà présent n'est pas répété."""
    if product_id:
        item = lst.items.filter(product_id=product_id).first()
        if item:
            item.quantity += quantity
            item.save(update_fields=["quantity"])
        else:
            ListItem.objects.create(list=lst, product_id=product_id, label=name, quantity=quantity, added_by=user)
        return True
    if lst.items.filter(label__iexact=name).exists():
        return False
    ListItem.objects.create(list=lst, label=name, quantity=quantity, added_by=user)
    return True


def _pieces(ingredient: RecipeIngredient, ratio: Decimal) -> Decimal:
    """Combien mettre sur la liste : des pièces quand la recette en compte, sinon un conditionnement."""
    return (
        (ingredient.quantity * ratio).quantize(Decimal("0.001"))
        if ingredient.quantity is not None and not ingredient.unit
        else Decimal("1")
    )


def _list_or_404(list_id: int) -> ShoppingList:
    lst = ShoppingList.objects.filter(id=list_id).first()
    if lst is None:
        raise HttpError(404, "List not found.")
    return lst


# ───────── Recettes ─────────
@router.get("/recipes", response=list[RecipeSummary])
def list_recipes(request, params: Query[RecipeFilters]):
    stock = load_stock()
    rows = Recipe.objects.prefetch_related("ingredients", "utensils")
    if params.q.strip():
        rows = rows.filter(name__icontains=params.q.strip())
    if params.quick:
        rows = rows.filter(minutes__lte=QUICK_MINUTES)
    out = [RecipeSummary(**_summary_fields(r, _checks(r, Decimal(1), stock))) for r in rows]
    if params.cookable:
        out = [r for r in out if not r.missing_utensils and r.total and r.have / r.total >= COOKABLE_SHARE]
    return sorted(out, key=lambda r: (-(r.have / r.total if r.total else 0), r.name))


@router.post("/recipes", response={201: RecipeOut})
@transaction.atomic
def create_recipe(request, data: RecipeIn):
    r = Recipe()
    _save(r, data)
    return Status(201, _detail(_get(r.id)))


@router.get("/recipes/online", response=list[OnlineRecipe])
def online(request, params: Query[OnlineQuery]):
    found: list[OnlineRecipe] = []
    for provider in providers.active():
        try:
            results = provider.search(params.q.strip())
        except providers.RecipeProviderError as e:
            providers.log.warning("%s", e)
            continue
        known = dict(Recipe.objects.filter(source=provider.name).values_list("external_id", "id"))
        found += [
            OnlineRecipe(
                source=provider.name, external_id=d.external_id, name=d.name, image_url=d.image_url, imported_id=known.get(d.external_id)
            )
            for d in results
        ]
    return found


@router.post("/recipes/import", response={201: RecipeOut})
@transaction.atomic
def import_recipe(request, data: ImportIn):
    existing = Recipe.objects.filter(source=data.source, external_id=data.external_id).first()
    if existing:
        return Status(201, _detail(_get(existing.id)))
    provider = providers.by_name(data.source)
    if provider is None:
        raise HttpError(404, "Recipe not found.")
    try:
        d = provider.get(data.external_id)
    except providers.RecipeProviderError as e:
        raise HttpError(503, "This recipe source is unreachable. Try again later.") from e
    if d is None:
        raise HttpError(404, "Recipe not found.")
    r = Recipe.objects.create(
        name=d.name[:200],
        servings=d.servings,
        minutes=d.minutes,
        steps=d.steps,
        image_url=d.image_url[:500],
        source=data.source,
        external_id=d.external_id,
    )
    for i in d.ingredients:
        RecipeIngredient.objects.create(recipe=r, name=i.name[:120], quantity=i.quantity, unit=i.unit[:20])
    return Status(201, _detail(_get(r.id)))


@router.get("/recipes/{recipe_id}", response=RecipeOut)
def recipe_detail(request, recipe_id: int, params: Query[PeopleQuery]):
    return _detail(_get(recipe_id), params.people)


@router.put("/recipes/{recipe_id}", response=RecipeOut)
@transaction.atomic
def update_recipe(request, recipe_id: int, data: RecipeIn):
    r = _get(recipe_id)
    _save(r, data)
    return _detail(_get(r.id))


@router.delete("/recipes/{recipe_id}", response={204: None})
def delete_recipe(request, recipe_id: int):
    _get(recipe_id).delete()
    return Status(204, None)


@router.post("/recipes/{recipe_id}/to-list", response=ToListOut)
@transaction.atomic
def to_list(request, recipe_id: int, data: ToListIn):
    r = _get(recipe_id)
    lst = _list_or_404(data.list_id)
    ratio = _ratio(r, data.people)
    added = sum(
        _add_to_list(lst, i.name, i.product_id, _pieces(i, ratio), request.user) for i, a in _checks(r, ratio, load_stock()) if not a.have
    )
    lst.save(update_fields=["updated_at"])
    return ToListOut(added=added, list_name=lst.name)


@router.post("/recipes/{recipe_id}/cook", response=CookOut)
@transaction.atomic
def cook(request, recipe_id: int, data: CookIn):
    """« J'ai cuisiné » : retire du stock ce qui a servi. Ce qui ne se mesure pas compte pour un conditionnement."""
    r = _get(recipe_id)
    ratio = _ratio(r, data.people)
    used = 0
    not_found = []
    stock = load_stock()
    for ingredient, a in _checks(r, ratio, stock):
        if not a.items:
            not_found.append(ingredient.name)
            continue
        remaining = a.packs_needed if a.packs_needed is not None else Decimal("1")
        for item in a.items:
            taken = min(remaining, item.quantity)
            if taken > 0:
                item.quantity -= taken
                item.save()
                StockMovement.objects.create(item=item, delta=-taken, reason=Reason.USED, created_by=request.user)
                remaining -= taken
        used += 1
    return CookOut(used=used, not_found=not_found)


# ───────── Ustensiles ─────────
@router.get("/utensils", response=list[UtensilOut])
def utensils(request):
    return [UtensilOut(id=u.id, name=u.name, owned=u.owned) for u in Utensil.objects.all()]


@router.post("/utensils", response={201: UtensilOut})
def add_utensil(request, data: UtensilIn):
    name = data.name.strip()
    if not name:
        raise HttpError(422, "A name is required.")
    if Utensil.objects.filter(name__iexact=name).exists():
        raise HttpError(409, "This utensil already exists.")
    u = Utensil.objects.create(name=name, owned=True)
    return Status(201, UtensilOut(id=u.id, name=u.name, owned=u.owned))


def _get_utensil(utensil_id: int) -> Utensil:
    u = Utensil.objects.filter(id=utensil_id).first()
    if u is None:
        raise HttpError(404, "Utensil not found.")
    return u


@router.put("/utensils/{utensil_id}", response=UtensilOut)
def update_utensil(request, utensil_id: int, data: UtensilPatch):
    u = _get_utensil(utensil_id)
    u.owned = data.owned
    u.save()
    return UtensilOut(id=u.id, name=u.name, owned=u.owned)


@router.delete("/utensils/{utensil_id}", response={204: None})
def delete_utensil(request, utensil_id: int):
    _get_utensil(utensil_id).delete()
    return Status(204, None)


# ───────── Planning ─────────
def _slot_out(s: MealSlot) -> SlotOut:
    return SlotOut(
        day=s.day.isoformat(),
        meal=s.meal,
        recipe_id=s.recipe_id,
        name=s.name,
        image_url=s.recipe.image_url if s.recipe_id else "",
        people=s.people,
        leftovers=s.leftovers,
        from_leftovers=s.from_leftovers,
    )


def _week(start: date) -> list[MealSlot]:
    return list(MealSlot.objects.select_related("recipe").filter(day__gte=start, day__lt=start + timedelta(days=7)))


@router.get("/planner", response=WeekOut)
def planner(request, params: Query[WeekQuery]):
    today = date.today()
    start = params.start or today - timedelta(days=today.weekday())
    return WeekOut(
        start=start.isoformat(),
        days=[(start + timedelta(days=i)).isoformat() for i in range(7)],
        slots=[_slot_out(s) for s in _week(start)],
    )


@router.get("/planner/leftovers", response=list[Leftover])
def leftovers(request, params: Query[LeftoverQuery]):
    """Portions cuisinées en plus ces derniers jours, moins les repas qui les ont déjà utilisées."""
    since = params.day - timedelta(days=LEFTOVER_DAYS)
    made = MealSlot.objects.select_related("recipe").filter(day__gte=since, day__lte=params.day, leftovers__gt=0, recipe__isnull=False)
    out = []
    for s in made:
        eaten = MealSlot.objects.filter(recipe=s.recipe, from_leftovers=True, day__gte=s.day).values_list("people", flat=True)
        portions = s.leftovers - sum(eaten)
        if portions > 0:
            out.append(Leftover(day=s.day.isoformat(), meal=s.meal, recipe_id=s.recipe_id, name=s.name, portions=portions))
    return out


class GenerateTotal:
    def __init__(self, name: str, product_id: int | None):
        self.name, self.product_id, self.quantity = name, product_id, Decimal("0")


@router.post("/planner/shopping-list", response={201: GenerateOut})
@transaction.atomic
def generate(request, data: GenerateIn):
    """Ce qu'il manque pour cuisiner la semaine : les repas déjà prévus avec des restes ne coûtent rien."""
    lst = (
        _list_or_404(data.list_id)
        if data.list_id
        else ShoppingList.objects.create(name=data.name.strip() or "Meal plan", created_by=request.user)
    )
    stock = load_stock()
    needs: dict[str, GenerateTotal] = {}
    for slot in _week(data.start):
        if not slot.recipe_id or slot.from_leftovers:
            continue
        r = _get(slot.recipe_id)
        ratio = _ratio(r, slot.people + slot.leftovers)
        for ingredient, a in _checks(r, ratio, stock):
            if not a.have:
                key = f"p{ingredient.product_id}" if ingredient.product_id else ingredient.name.lower()
                needs.setdefault(key, GenerateTotal(ingredient.name, ingredient.product_id)).quantity += _pieces(ingredient, ratio)
    added = sum(_add_to_list(lst, n.name, n.product_id, n.quantity, request.user) for n in needs.values())
    lst.save(update_fields=["updated_at"])
    return Status(201, GenerateOut(list_id=lst.id, name=lst.name, added=added))


@router.put("/planner/{day}/{meal}", response=SlotOut)
@transaction.atomic
def set_meal(request, day: date, meal: MealName, data: SlotIn):
    label = data.label.strip()
    if not data.recipe_id and not label:
        raise HttpError(422, "Choose a recipe or name the dish.")
    recipe = None
    if data.recipe_id:
        recipe = Recipe.objects.filter(id=data.recipe_id).first()
        if recipe is None:
            raise HttpError(404, "Recipe not found.")
    values = {
        "recipe": recipe,
        "label": "" if recipe else label,
        "people": data.people,
        "leftovers": data.leftovers,
        "from_leftovers": data.from_leftovers,
    }
    slot, _ = MealSlot.objects.update_or_create(day=day, meal=meal, defaults=values)
    if data.repeat:
        for week in range(1, REPEAT_WEEKS + 1):
            MealSlot.objects.get_or_create(day=day + timedelta(weeks=week), meal=meal, defaults=values)
    return _slot_out(slot)


@router.delete("/planner/{day}/{meal}", response={204: None})
def remove_meal(request, day: date, meal: MealName):
    deleted, _ = MealSlot.objects.filter(day=day, meal=meal).delete()
    if not deleted:
        raise HttpError(404, "Meal not found.")
    return Status(204, None)


# ───────── Habitudes ─────────
DEFAULT_HABITS = {"meals_home": {m.value: True for m in Meal}, "shopping_days": [], "portions": 1.0}


@router.get("/habits", response=HabitsIO)
def habits(request):
    h = Household.get_solo()
    return {**DEFAULT_HABITS, **(h.habits if h else {})}


@router.put("/habits", response=HabitsIO)
def set_habits(request, data: HabitsIO):
    if not set(data.shopping_days) <= WEEKDAYS:
        raise HttpError(422, "Unknown day of the week.")
    h = Household.get_solo()
    h.habits = data.model_dump()
    h.save()
    return h.habits
