from datetime import date, timedelta
from typing import Literal

from django.db import transaction
from ninja import Field, Query, Router, Schema, Status
from ninja.errors import HttpError

from apps.foods.api import FoodRef, ref
from apps.foods.models import Food, FoodSetting
from apps.foods.services import avoided_ids
from apps.shopping.models import ShoppingList
from apps.shopping.needs import add_need

from . import menus
from .models import MealSlot, Recipe, RecipeVote, visible_recipes
from .services import Need, week_needs

router = Router(tags=["menus"])
ALTERNATIVES = 6
CARDS = 10


# ───────── Schémas ─────────
class Card(Schema):
    id: int
    name: str
    image_url: str
    protein: str
    area: str
    category: str


class CardQuery(Schema):
    limit: int = Field(CARDS, gt=0, le=30)


class VoteIn(Schema):
    value: Literal[-1, 0, 1]


class TagScore(Schema):
    tag: str
    score: float


class Taste(Schema):
    votes: int
    tags: list[TagScore]
    avoided: list[FoodRef]


class AvoidIn(Schema):
    avoid: bool


class ProposeIn(Schema):
    period: Literal["week", "month"] = "week"
    start: date | None = None
    people: int | None = Field(None, gt=0, le=30)
    mode: Literal["balanced", "cheapest"] = "balanced"
    budget: float | None = Field(None, gt=0, lt=100000)
    seed: int = 0


class SlotOut(Schema):
    day: str
    meal: str
    recipe_id: int
    name: str
    image_url: str
    protein: str
    cost: float
    kcal: int | None


class WeekBalance(Schema):
    fish: int
    legume: int
    red_meat: int
    missing: list[str]
    ok: bool


class Proposal(Schema):
    start: str
    people: int
    slots: list[SlotOut]
    total_cost: float
    priced_share: float
    budget: float | None
    over_budget: bool
    balance: list[WeekBalance]
    kcal_per_day: int | None
    kcal_target: int


class AlternativesIn(Schema):
    recipe_id: int
    taken: list[int] = []
    people: int = Field(2, gt=0, le=30)
    mode: Literal["balanced", "cheapest"] = "balanced"


class PlannedSlot(Schema):
    day: date
    meal: Literal["morning", "noon", "evening"]
    recipe_id: int


class ApplyIn(Schema):
    start: date
    period: Literal["week", "month"]
    people: int = Field(gt=0, le=30)
    name: str = Field(min_length=1, max_length=100)
    slots: list[PlannedSlot]


class ListRef(Schema):
    id: int
    name: str


class Applied(Schema):
    lists: list[ListRef]
    meals: int


# ───────── Goûts ─────────
@router.get("/taste/cards", response=list[Card])
def cards(request, params: Query[CardQuery]):
    """Des plats pas encore notés, en alternant les protéines pour cerner les goûts vite."""
    voted = RecipeVote.objects.filter(user=request.user).values_list("recipe_id", flat=True)
    rows = list(visible_recipes(request.household).filter(meal_type="main").exclude(id__in=voted).order_by("?")[:200])
    groups: dict[str, list[Recipe]] = {}
    for r in rows:
        groups.setdefault(r.protein, []).append(r)
    mixed: list[Recipe] = []
    while groups and len(mixed) < params.limit:
        for protein in list(groups):
            mixed.append(groups[protein].pop())
            if not groups[protein]:
                del groups[protein]
    return [
        Card(id=r.id, name=r.label, image_url=r.image_url, protein=r.protein, area=r.area, category=r.category)
        for r in mixed[: params.limit]
    ]


@router.post("/recipes/{recipe_id}/vote", response={204: None})
def vote(request, recipe_id: int, data: VoteIn):
    recipe = visible_recipes(request.household).filter(id=recipe_id).first()
    if recipe is None:
        raise HttpError(404, "Recipe not found.")
    if data.value == 0:
        RecipeVote.objects.filter(recipe=recipe, user=request.user).delete()
    else:
        RecipeVote.objects.update_or_create(recipe=recipe, user=request.user, defaults={"value": data.value})
    return Status(204, None)


@router.get("/taste", response=Taste)
def taste(request):
    scores, _ = menus.profile(request.household)
    tags = [TagScore(tag=t, score=round(s, 2)) for t, s in scores.items() if not t.startswith("food:")]
    return Taste(
        votes=RecipeVote.objects.filter(user__household=request.household).count(),
        tags=sorted(tags, key=lambda t: -t.score),
        avoided=[ref(f) for f in Food.objects.filter(id__in=avoided_ids(request.household))],
    )


@router.put("/foods/{food_id}/avoid", response=FoodRef)
def avoid(request, food_id: int, data: AvoidIn):
    food = Food.objects.filter(id=food_id).first()
    if food is None:
        raise HttpError(404, "Food not found.")
    setting, _ = FoodSetting.objects.get_or_create(household=request.household, food=food)
    setting.avoid = data.avoid
    setting.save(update_fields=["avoid"])
    return ref(food)


# ───────── Propositions ─────────
def _next_monday() -> date:
    today = date.today()
    return today + timedelta(days=(7 - today.weekday()) % 7 or 7)


def _meals(household) -> list[str]:
    home = menus.habits(household).get("meals_home") or {}
    return [m for m in menus.MEALS if home.get(m, True)]


def _people(household, value: int | None) -> int:
    return value or (household.people_count if household else 2) or 2


def _slot(p: menus.Placed, people: int) -> SlotOut:
    r = p.dish.recipe
    return SlotOut(
        day=p.day.isoformat(),
        meal=p.meal,
        recipe_id=r.id,
        name=r.label,
        image_url=r.image_url,
        protein=r.protein,
        cost=round(p.dish.cost * people, 2),
        kcal=r.kcal,
    )


@router.post("/menus/propose", response=Proposal)
def propose(request, data: ProposeIn):
    options = menus.Options(
        household=request.household,
        start=data.start or _next_monday(),
        days=menus.DAYS[data.period],
        people=_people(request.household, data.people),
        meals=_meals(request.household),
        portions=float((request.household.habits or {}).get("portions") or 1),
        mode=data.mode,
        budget=data.budget,
        seed=data.seed,
    )
    plan, over = menus.propose(options)
    dishes = [s.dish for s in plan.slots]
    known, total = sum(d.priced for d in dishes), sum(d.total for d in dishes)
    return Proposal(
        start=options.start.isoformat(),
        people=options.people,
        slots=[_slot(s, options.people) for s in plan.slots],
        total_cost=round(plan.total, 2),
        priced_share=round(known / total, 2) if total else 0.0,
        budget=data.budget,
        over_budget=over,
        balance=menus.balance(plan, options),
        kcal_per_day=menus.kcal_per_day([d.recipe for d in dishes], options.days),
        kcal_target=menus.habits(request.household).get("kcal_target") or menus.DEFAULT_KCAL,
    )


@router.post("/menus/alternatives", response=list[SlotOut])
def alternatives(request, data: AlternativesIn):
    """D'autres plats pour une case : même protéine d'abord, pour ne pas casser l'équilibre de la semaine."""
    current = visible_recipes(request.household).filter(id=data.recipe_id).first()
    if current is None:
        raise HttpError(404, "Recipe not found.")
    weight = menus.COST_WEIGHTS[data.mode][0]
    home = menus.country(request.household)
    dishes = [d for d in menus.candidates(request.household, home) if d.recipe.id not in {*data.taken, data.recipe_id}]
    dishes.sort(key=lambda d: (d.recipe.protein != current.protein, -d.score(weight, 0)))
    today = date.today()
    return [_slot(menus.Placed(today, "evening", d), data.people) for d in dishes[:ALTERNATIVES]]


def _add(lst: ShoppingList, need: Need, user) -> None:
    add_need(lst, name=need.name, food=need.food, amount=need.missing or need.amount, note=need.note, fallback=need.quantity, user=user)


def _is_pantry(need: Need) -> bool:
    return need.food is not None and not menus.perishable(need.food)


@router.post("/menus/apply", response={201: Applied})
@transaction.atomic
def apply(request, data: ApplyIn):
    """Remplit le planning et crée les listes. Un repas déjà prévu n'est jamais remplacé."""
    recipes = {r.id: r for r in visible_recipes(request.household).filter(id__in={s.recipe_id for s in data.slots})}
    if len(recipes) != len({s.recipe_id for s in data.slots}):
        raise HttpError(404, "Recipe not found.")
    placed = 0
    for s in data.slots:
        _, created = MealSlot.objects.get_or_create(
            household=request.household, day=s.day, meal=s.meal, defaults={"recipe": recipes[s.recipe_id], "people": data.people}
        )
        placed += created
    name = data.name.strip()
    if data.period == "week":
        lst = ShoppingList.objects.create(household=request.household, name=name, created_by=request.user)
        for need in week_needs(request.household, data.start):
            _add(lst, need, request.user)
        return Status(201, Applied(lists=[ListRef(id=lst.id, name=lst.name)], meals=placed))
    base = ShoppingList.objects.create(household=request.household, name=f"{name} — fond", created_by=request.user)
    made = [base]
    for need in week_needs(request.household, data.start, menus.DAYS["month"]):
        if _is_pantry(need):
            _add(base, need, request.user)
    for index in range(4):
        fresh = [n for n in week_needs(request.household, data.start + timedelta(days=7 * index)) if not _is_pantry(n)]
        if fresh:
            lst = ShoppingList.objects.create(
                household=request.household, name=f"{name} — semaine {index + 1}", created_by=request.user
            )
            made.append(lst)
            for need in fresh:
                _add(lst, need, request.user)
    return Status(201, Applied(lists=[ListRef(id=x.id, name=x.name) for x in made], meals=placed))
