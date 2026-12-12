from datetime import date, timedelta
from decimal import Decimal
from typing import Literal

from django.db import transaction
from django.db.models import Q
from ninja import Field, File, Query, Router, Schema, Status
from ninja.errors import HttpError
from ninja.files import UploadedFile

from apps.catalog import pricing
from apps.catalog.models import Product
from apps.core import media
from apps.foods import measures
from apps.foods import services as foods
from apps.foods.api import FoodRef, ref
from apps.foods.models import Food
from apps.inventory.models import Reason, StockMovement
from apps.shopping.models import ShoppingList
from apps.shopping.needs import add_need

from . import enrich, providers
from .models import Meal, MealSlot, Recipe, RecipeIngredient, Utensil, owned_utensil_ids, visible_recipes
from .services import Availability, _note, availability, fallback_quantity, load_stock, week_needs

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
    food_id: int | None = None  # choisi à la main ; sinon deviné d'après le nom (ou l'aliment du produit)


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
    product_name: str | None = None
    food: FoodRef | None = None
    have: bool
    missing_amount: float | None = None
    missing_unit: str | None = None
    uncertain: bool = False
    staple: bool = False
    substitutes: list[str] = []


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
    mine: bool = False  # recette du foyer (modifiable) ; sinon importée et commune à tous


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


class Choice(Schema):
    name: str
    product_id: int | None = None


class ToListIn(Schema):
    list_id: int
    people: int | None = Field(None, gt=0, le=100)
    choices: list[Choice] = []


class ChoiceProduct(Schema):
    id: int
    name: str
    brand: str
    quantity: float
    unit: str
    image_url: str
    packs: int
    uncertain: bool
    price: float | None
    unit_price: float | None
    unit_label: str | None


class MissingIngredient(Schema):
    name: str
    food: FoodRef | None
    amount: float | None
    unit: str | None
    note: str
    uncertain: bool
    products: list[ChoiceProduct]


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


class DayKcal(Schema):
    kcal: int
    unknown: int  # repas dont on ignore les calories


class WeekOut(Schema):
    start: str
    days: list[str]
    slots: list[SlotOut]
    kcal_target: int
    kcal_by_day: dict[str, DayKcal]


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
    country: str = Field("France", min_length=1, max_length=60)
    kcal_target: int = Field(2000, ge=500, le=10000)


# ───────── Aides ─────────
def _get(request, recipe_id: int) -> Recipe:
    rows = visible_recipes(request.household).prefetch_related("ingredients__food", "ingredients__product", "utensils")
    r = rows.filter(id=recipe_id).first()
    if r is None:
        raise HttpError(404, "Recipe not found.")
    return r


def _own(request, recipe_id: int) -> Recipe:
    """Seules les recettes du foyer se modifient : celles importées en ligne sont communes à tous les foyers."""
    r = _get(request, recipe_id)
    if r.household_id != request.household.id:
        raise HttpError(403, "This recipe is shared by every household and can't be changed.")
    return r


def _ratio(r: Recipe, people: int | None) -> Decimal:
    return Decimal(people or r.servings) / Decimal(r.servings)


def _checks(r: Recipe, ratio: Decimal, stock) -> list[tuple[RecipeIngredient, Availability]]:
    return [(i, availability(i, ratio, stock)) for i in r.ingredients.all()]


def _summary_fields(r: Recipe, checks, owned: set[int]) -> dict:
    return {
        "id": r.id,
        "name": r.label,
        "servings": r.servings,
        "minutes": r.minutes,
        "kcal": r.kcal,
        "image_url": r.image_url,
        "source": r.source,
        "have": sum(1 for _, a in checks if a.have),
        "total": len(checks),
        "missing_utensils": [u.name for u in r.utensils.all() if u.id not in owned],
        "mine": r.household_id is not None,
    }


def _detail(household, r: Recipe, people: int | None = None) -> RecipeOut:
    ratio = _ratio(r, people)
    stock = load_stock(household)
    owned = owned_utensil_ids(household)
    at_home = {i.product.food_id for i in stock if i.quantity > 0}
    checks = _checks(r, ratio, stock)

    def substitutes(ingredient: RecipeIngredient, have: bool) -> list[str]:
        if have or not ingredient.food_id:
            return []
        return [f.label for f in ingredient.food.substitutes.all() if f.id in at_home]

    return RecipeOut(
        **_summary_fields(r, checks, owned),
        people=people or r.servings,
        steps=r.steps_label,
        ingredients=[
            IngredientOut(
                name=i.food.label if i.food_id else i.name,
                quantity=float((i.quantity * ratio).quantize(Decimal("0.01"))) if i.quantity is not None else None,
                unit=i.unit,
                product_id=i.product_id,
                product_name=i.product.name if i.product_id else None,
                food=ref(i.food) if i.food_id else None,
                have=a.have,
                missing_amount=float(a.missing.value) if a.missing else None,
                missing_unit=a.missing.unit if a.missing else None,
                uncertain=a.uncertain,
                staple=a.staple,
                substitutes=substitutes(i, a.have),
            )
            for i, a in checks
        ],
        utensils=[UtensilRef(name=u.name, owned=u.id in owned) for u in r.utensils.all()],
    )


def _save(r: Recipe, data: RecipeIn) -> None:
    name = data.name.strip()
    if not name:
        raise HttpError(422, "A name is required.")
    r.name, r.servings, r.minutes, r.kcal, r.image_url = name, data.servings, data.minutes, data.kcal, data.image_url
    r.steps = [s.strip() for s in data.steps if s.strip()]
    r.protein = enrich.protein_of(r.category, [i.name for i in data.ingredients])
    r.save()
    r.ingredients.all().delete()
    for i in data.ingredients:
        product = Product.objects.filter(id=i.product_id).first() if i.product_id else None
        chosen = Food.objects.filter(id=i.food_id).first() if i.food_id else None
        RecipeIngredient.objects.create(
            recipe=r,
            name=i.name.strip(),
            quantity=Decimal(str(i.quantity)) if i.quantity is not None else None,
            unit=i.unit.strip(),
            product=product,
            food=chosen or (product.food if product and product.food_id else None) or foods.food_for(i.name),
        )
    r.utensils.set([_utensil(n) for n in data.utensils if n.strip()])


def _utensil(name: str) -> Utensil:
    name = name.strip()
    return Utensil.objects.filter(name__iexact=name).first() or Utensil.objects.create(name=name)


def _list_or_404(request, list_id: int) -> ShoppingList:
    lst = ShoppingList.objects.filter(id=list_id, household=request.household).first()
    if lst is None:
        raise HttpError(404, "List not found.")
    return lst


# ───────── Recettes ─────────
@router.get("/recipes", response=list[RecipeSummary])
def list_recipes(request, params: Query[RecipeFilters]):
    stock = load_stock(request.household)
    owned = owned_utensil_ids(request.household)
    rows = visible_recipes(request.household).prefetch_related("ingredients", "utensils")
    if params.q.strip():
        rows = rows.filter(Q(name__icontains=params.q.strip()) | Q(name_fr__icontains=params.q.strip()))
    if params.quick:
        rows = rows.filter(minutes__lte=QUICK_MINUTES)
    out = [RecipeSummary(**_summary_fields(r, _checks(r, Decimal(1), stock), owned)) for r in rows]
    if params.cookable:
        out = [r for r in out if not r.missing_utensils and r.total and r.have / r.total >= COOKABLE_SHARE]
    return sorted(out, key=lambda r: (-(r.have / r.total if r.total else 0), r.name))


@router.post("/recipes", response={201: RecipeOut})
@transaction.atomic
def create_recipe(request, data: RecipeIn):
    r = Recipe(household=request.household)
    _save(r, data)
    return Status(201, _detail(request.household, _get(request, r.id)))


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
        return Status(201, _detail(request.household, _get(request, existing.id)))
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
        RecipeIngredient.objects.create(
            recipe=r, name=i.name[:120], quantity=i.quantity, unit=i.unit[:20], food=foods.food_for(i.name[:120])
        )
    return Status(201, _detail(request.household, _get(request, r.id)))


@router.get("/recipes/{recipe_id}", response=RecipeOut)
def recipe_detail(request, recipe_id: int, params: Query[PeopleQuery]):
    return _detail(request.household, _get(request, recipe_id), params.people)


@router.put("/recipes/{recipe_id}", response=RecipeOut)
@transaction.atomic
def update_recipe(request, recipe_id: int, data: RecipeIn):
    r = _own(request, recipe_id)
    _save(r, data)
    return _detail(request.household, _get(request, r.id))


@router.delete("/recipes/{recipe_id}", response={204: None})
def delete_recipe(request, recipe_id: int):
    r = _own(request, recipe_id)
    media.delete_local(r.image_url)
    r.delete()
    return Status(204, None)


@router.post("/recipes/{recipe_id}/photo", response=RecipeOut)
def upload_recipe_photo(request, recipe_id: int, image: File[UploadedFile]):
    r = _own(request, recipe_id)
    url = media.save_image(image, "recipes")
    media.delete_local(r.image_url)
    r.image_url = url
    r.save(update_fields=["image_url"])
    return _detail(request.household, _get(request, r.id))


@router.delete("/recipes/{recipe_id}/photo", response=RecipeOut)
def remove_recipe_photo(request, recipe_id: int):
    r = _own(request, recipe_id)
    media.delete_local(r.image_url)
    r.image_url = ""
    r.save(update_fields=["image_url"])
    return _detail(request.household, _get(request, r.id))


def _choice_product(product: Product, needed: measures.Amount | None) -> ChoiceProduct:
    rows, cheapest = pricing.summarize(product)
    best = next((r for r in rows if r["store_id"] == cheapest), rows[0] if rows else None)
    packs = measures.packs_for(needed, product)
    return ChoiceProduct(
        id=product.id, name=product.name, brand=product.brand, quantity=float(product.quantity), unit=product.unit,
        image_url=product.image_url, packs=packs.count, uncertain=packs.uncertain, price=best["price"] if best else None,
        unit_price=best["unit_price"] if best else None, unit_label=best["unit_label"] if best else None,
    )  # fmt: skip


@router.get("/recipes/{recipe_id}/missing", response=list[MissingIngredient])
def missing(request, recipe_id: int, params: Query[PeopleQuery]):
    """Ce qu'il manque, avec les produits déjà achetés parmi lesquels choisir."""
    r = _get(request, recipe_id)
    ratio = _ratio(r, params.people)
    out = []
    for ingredient, a in _checks(r, ratio, load_stock(request.household)):
        if a.have:
            continue
        food = ingredient.food
        need = a.missing or a.needed
        out.append(
            MissingIngredient(
                name=ingredient.name, food=ref(food) if food else None, amount=float(need.value) if need else None,
                unit=need.unit if need else None,
                note=_note(ingredient, ratio), uncertain=a.uncertain,
                products=[_choice_product(p, need) for p in foods.bought(request.household, food)] if food else [],
            )
        )  # fmt: skip
    return out


@router.post("/recipes/{recipe_id}/to-list", response=ToListOut)
@transaction.atomic
def to_list(request, recipe_id: int, data: ToListIn):
    r = _get(request, recipe_id)
    lst = _list_or_404(request, data.list_id)
    ratio = _ratio(r, data.people)
    chosen = {c.name: c.product_id for c in data.choices}
    added = 0
    for i, a in _checks(r, ratio, load_stock(request.household)):
        if a.have:
            continue
        product_id = chosen.get(i.name) or i.product_id
        product = Product.objects.filter(id=product_id).first() if product_id else None
        added += add_need(
            lst, name=i.name, food=i.food, product=product, amount=a.missing or a.needed, note=_note(i, ratio),
            fallback=fallback_quantity(i, ratio), user=request.user,
        )  # fmt: skip
    lst.save(update_fields=["updated_at"])
    return ToListOut(added=added, list_name=lst.name)


@router.post("/recipes/{recipe_id}/cook", response=CookOut)
@transaction.atomic
def cook(request, recipe_id: int, data: CookIn):
    """« J'ai cuisiné » : retire du stock ce qui a servi. Ce qui ne se mesure pas compte pour un conditionnement."""
    r = _get(request, recipe_id)
    ratio = _ratio(r, data.people)
    used = 0
    not_found = []
    stock = load_stock(request.household)
    for ingredient, a in _checks(r, ratio, stock):
        if a.staple:
            continue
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
    owned = owned_utensil_ids(request.household)
    return [UtensilOut(id=u.id, name=u.name, owned=u.id in owned) for u in Utensil.objects.all()]


@router.post("/utensils", response={201: UtensilOut})
def add_utensil(request, data: UtensilIn):
    """La liste des ustensiles est commune : un nom déjà connu est simplement coché pour ce foyer."""
    name = data.name.strip()
    if not name:
        raise HttpError(422, "A name is required.")
    u = Utensil.objects.filter(name__iexact=name).first()
    if u is not None and u.owners.filter(id=request.household.id).exists():
        raise HttpError(409, "This utensil already exists.")
    u = u or Utensil.objects.create(name=name)
    u.owners.add(request.household)
    return Status(201, UtensilOut(id=u.id, name=u.name, owned=True))


def _get_utensil(utensil_id: int) -> Utensil:
    u = Utensil.objects.filter(id=utensil_id).first()
    if u is None:
        raise HttpError(404, "Utensil not found.")
    return u


@router.put("/utensils/{utensil_id}", response=UtensilOut)
def update_utensil(request, utensil_id: int, data: UtensilPatch):
    u = _get_utensil(utensil_id)
    if data.owned:
        u.owners.add(request.household)
    else:
        u.owners.remove(request.household)
    return UtensilOut(id=u.id, name=u.name, owned=data.owned)


@router.delete("/utensils/{utensil_id}", response={204: None})
def delete_utensil(request, utensil_id: int):
    """Retire l'ustensile du foyer ; il ne disparaît de la liste commune que si personne ne l'a ni ne l'utilise."""
    u = _get_utensil(utensil_id)
    u.owners.remove(request.household)
    if not u.owners.exists() and not u.recipes.exists():
        u.delete()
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


def _week(household, start: date) -> list[MealSlot]:
    rows = MealSlot.objects.select_related("recipe").filter(household=household, day__gte=start, day__lt=start + timedelta(days=7))
    return list(rows)


@router.get("/planner", response=WeekOut)
def planner(request, params: Query[WeekQuery]):
    today = date.today()
    start = params.start or today - timedelta(days=today.weekday())
    slots = _week(request.household, start)
    by_day: dict[str, DayKcal] = {}
    for slot in slots:
        day = by_day.setdefault(slot.day.isoformat(), DayKcal(kcal=0, unknown=0))
        if slot.recipe_id and slot.recipe.kcal:
            day.kcal += slot.recipe.kcal
        else:
            day.unknown += 1
    return WeekOut(
        start=start.isoformat(),
        days=[(start + timedelta(days=i)).isoformat() for i in range(7)],
        slots=[_slot_out(s) for s in slots],
        kcal_target=(request.household.habits or {}).get("kcal_target") or 2000,
        kcal_by_day=by_day,
    )


@router.get("/planner/leftovers", response=list[Leftover])
def leftovers(request, params: Query[LeftoverQuery]):
    """Portions cuisinées en plus ces derniers jours, moins les repas qui les ont déjà utilisées."""
    since = params.day - timedelta(days=LEFTOVER_DAYS)
    mine = MealSlot.objects.filter(household=request.household)
    made = mine.select_related("recipe").filter(day__gte=since, day__lte=params.day, leftovers__gt=0, recipe__isnull=False)
    out = []
    for s in made:
        eaten = mine.filter(recipe=s.recipe, from_leftovers=True, day__gte=s.day).values_list("people", flat=True)
        portions = s.leftovers - sum(eaten)
        if portions > 0:
            out.append(Leftover(day=s.day.isoformat(), meal=s.meal, recipe_id=s.recipe_id, name=s.name, portions=portions))
    return out


@router.post("/planner/shopping-list", response={201: GenerateOut})
@transaction.atomic
def generate(request, data: GenerateIn):
    """Ce qu'il manque pour cuisiner la semaine : les repas déjà prévus avec des restes ne coûtent rien."""
    lst = (
        _list_or_404(request, data.list_id)
        if data.list_id
        else ShoppingList.objects.create(household=request.household, name=data.name.strip() or "Meal plan", created_by=request.user)
    )
    added = 0
    for n in week_needs(request.household, data.start):
        product = Product.objects.filter(id=n.product_id).first() if n.product_id else None
        amount = n.missing or n.amount
        added += add_need(
            lst, name=n.name, food=n.food, product=product, amount=amount, note=n.note, fallback=n.quantity, user=request.user
        )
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
        recipe = visible_recipes(request.household).filter(id=data.recipe_id).first()
        if recipe is None:
            raise HttpError(404, "Recipe not found.")
    values = {
        "recipe": recipe,
        "label": "" if recipe else label,
        "people": data.people,
        "leftovers": data.leftovers,
        "from_leftovers": data.from_leftovers,
    }
    slot, _ = MealSlot.objects.update_or_create(household=request.household, day=day, meal=meal, defaults=values)
    if data.repeat:
        for week in range(1, REPEAT_WEEKS + 1):
            MealSlot.objects.get_or_create(household=request.household, day=day + timedelta(weeks=week), meal=meal, defaults=values)
    return _slot_out(slot)


@router.delete("/planner/{day}/{meal}", response={204: None})
def remove_meal(request, day: date, meal: MealName):
    deleted, _ = MealSlot.objects.filter(household=request.household, day=day, meal=meal).delete()
    if not deleted:
        raise HttpError(404, "Meal not found.")
    return Status(204, None)


# ───────── Habitudes ─────────
DEFAULT_HABITS = {
    "meals_home": {m.value: True for m in Meal},
    "shopping_days": [],
    "portions": 1.0,
    "country": "France",
    "kcal_target": 2000,
}


@router.get("/habits", response=HabitsIO)
def habits(request):
    return {**DEFAULT_HABITS, **(request.household.habits or {})}


@router.put("/habits", response=HabitsIO)
def set_habits(request, data: HabitsIO):
    if not set(data.shopping_days) <= WEEKDAYS:
        raise HttpError(422, "Unknown day of the week.")
    h = request.household
    h.habits = data.model_dump()
    h.save()
    return h.habits
