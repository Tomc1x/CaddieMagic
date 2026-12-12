"""Proposer des menus : ce que le foyer aime, équilibré, au moindre coût. Uniquement des règles, aucun LLM nécessaire."""

import random
from collections import Counter
from dataclasses import dataclass, field
from datetime import date, timedelta
from decimal import Decimal

from apps.catalog import pricing
from apps.catalog.models import Product
from apps.foods import measures
from apps.foods.models import Food
from apps.foods.services import avoided_ids
from apps.inventory.models import StockItem
from apps.receipts.matching import normalize

from .models import MealSlot, Recipe, RecipeVote, owned_utensil_ids, visible_recipes

DAYS = {"week": 7, "month": 28}
MEALS = ("noon", "evening")
DEFAULT_COUNTRY = "France"
DEFAULT_KCAL = 2000

# Repères simples par semaine, inspirés du PNNS.
MIN_PER_WEEK = {"fish": 2, "legume": 2}
MAX_RED_MEAT_PER_WEEK = 3

WEIGHT_TASTE = 3.0
WEIGHT_STOCK = 1.5
WEIGHT_WASTE = 3.0
WEIGHT_SHARED = 0.5
SHARED_CAP = 3  # au-delà, partager des ingrédients ne rapporte plus : sinon toute la semaine vire à une seule cuisine
PENALTY_SAME_PROTEIN = 1.0
PENALTY_SAME_AREA = 1.2
PENALTY_REPEAT = 100.0
NOISE = 0.8
COST_WEIGHTS = {"balanced": (0.5, 2.0, 6.0, 20.0), "cheapest": (20.0,)}
SOON_DAYS = 5

PANTRY_WORDS = {
    "riz", "pate", "pates", "farine", "sucre", "sel", "poivre", "huile", "vinaigre", "epice", "lentille", "lentilles", "pois", "semoule",
    "quinoa", "boulgour", "cafe", "the", "miel", "conserve", "moutarde", "levure", "haricots",
    "rice", "pasta", "flour", "sugar", "salt", "oil",
}  # fmt: skip


def habits(household) -> dict:
    return household.habits if household else {}


def country(household) -> str:
    return habits(household).get("country") or DEFAULT_COUNTRY


def acceptable(product: Product, home: str) -> bool:
    """Les plats prêts sont écartés, sauf fabriqués dans le pays du foyer. Origine inconnue = importé."""
    if not product.ready_meal:
        return True
    places = {normalize(x) for x in product.made_in.split(",")}
    return normalize(home) in places


def perishable(food: Food) -> bool:
    """À acheter chaque semaine, sauf les produits de placard reconnus : en cas de doute, on préfère le frais."""
    words = set(normalize(food.name).split())
    return not words & PANTRY_WORDS


def tags_of(recipe: Recipe) -> list[str]:
    tags = [f"protein:{recipe.protein}"]
    if recipe.area:
        tags.append(f"area:{recipe.area}")
    if recipe.category:
        tags.append(f"category:{recipe.category}")
    tags += [f"food:{i.food_id}" for i in recipe.ingredients.all() if i.food_id]
    return tags


def profile(household) -> tuple[dict[str, float], dict[int, int]]:
    """Score de chaque étiquette, tiré des votes des membres du foyer, et vote direct par recette."""
    totals: Counter[str] = Counter()
    counts: Counter[str] = Counter()
    direct: Counter[int] = Counter()
    votes = RecipeVote.objects.filter(user__household=household).select_related("recipe").prefetch_related("recipe__ingredients")
    for vote in votes:
        direct[vote.recipe_id] += vote.value
        for tag in tags_of(vote.recipe):
            totals[tag] += vote.value
            counts[tag] += 1
    return {t: totals[t] / (counts[t] + 1) for t in totals}, dict(direct)


def food_prices(home: str) -> dict[int, tuple[str, Decimal]]:
    """Pour chaque aliment, le prix le plus bas au gramme, au millilitre ou à la pièce parmi les produits acceptables."""
    best: dict[int, tuple[str, Decimal]] = {}
    for product in Product.objects.filter(food__isnull=False, prices__isnull=False).distinct():
        size = measures.size_of(product)
        if size is None or not acceptable(product, home):
            continue
        rows, cheapest = pricing.summarize(product)
        row = next((r for r in rows if r["store_id"] == cheapest), rows[0] if rows else None)
        if row is None:
            continue
        unit = Decimal(str(row["price"])) / size.value
        known = best.get(product.food_id)
        if known is None or (known[0] == size.kind and unit < known[1]):
            best[product.food_id] = (size.kind, unit)
    return best


@dataclass
class Dish:
    recipe: Recipe
    cost: float  # par personne
    priced: int
    total: int
    taste: float
    stock: float
    waste: float
    tags: list[str]
    foods: set[int]

    def score(self, cost_weight: float, shared: int) -> float:
        return (
            self.taste * WEIGHT_TASTE
            + self.stock * WEIGHT_STOCK
            + self.waste * WEIGHT_WASTE
            + shared * WEIGHT_SHARED
            - self.cost * cost_weight
        )


def _dish(recipe: Recipe, prices: dict, scores: dict, direct: dict, at_home: set[int], soon: set[int]) -> Dish:
    cost = Decimal(0)
    priced = total = 0
    used: set[int] = set()
    for i in recipe.ingredients.all():
        if i.food_id is None:
            total += 1
            continue
        used.add(i.food_id)
        if i.food.staple:
            continue
        total += 1
        amount = measures.parse(i.quantity / recipe.servings if i.quantity is not None else None, i.unit)
        price = prices.get(i.food_id)
        if amount and price and price[0] == amount.kind:
            cost += amount.value * price[1]
            priced += 1
    tags = tags_of(recipe)
    known = [scores[t] for t in tags if t in scores]
    taste = sum(known) / len(known) if known else 0.0
    return Dish(
        recipe, float(cost), priced, total, taste + direct.get(recipe.id, 0), len(used & at_home) / max(1, len(used)),
        len(used & soon) / max(1, len(used)), tags, used,
    )  # fmt: skip


def candidates(household, home: str) -> list[Dish]:
    """Les plats admissibles : exclusions strictes d'abord, tout le reste n'est qu'une préférence."""
    scores, direct = profile(household)
    prices = food_prices(home)
    limit = date.today() + timedelta(days=SOON_DAYS)
    at_home: set[int] = set()
    soon: set[int] = set()
    stock = StockItem.objects.filter(household=household, quantity__gt=0, product__food__isnull=False).select_related("product")
    for item in stock:
        at_home.add(item.product.food_id)
        if item.expires_on and item.expires_on <= limit:
            soon.add(item.product.food_id)
    avoided = avoided_ids(household)
    owned = owned_utensil_ids(household)
    out = []
    for recipe in visible_recipes(household).filter(meal_type="main").prefetch_related("ingredients__food", "utensils"):
        if direct.get(recipe.id, 0) < 0:
            continue
        if any(u.id not in owned for u in recipe.utensils.all()):
            continue
        if any(i.food_id in avoided for i in recipe.ingredients.all()):
            continue
        out.append(_dish(recipe, prices, scores, direct, at_home, soon))
    return out


@dataclass
class Options:
    household: object
    start: date
    days: int
    people: int
    meals: list[str]
    mode: str = "balanced"
    portions: float = 1.0  # appétit moyen du foyer (habitudes) : le coût suit ce qu'on cuisine vraiment
    budget: float | None = None
    seed: int = 0


@dataclass
class Placed:
    day: date
    meal: str
    dish: Dish


@dataclass
class Plan:
    slots: list[Placed] = field(default_factory=list)
    total: float = 0.0


def _required(week: Counter, left: int, available: dict[str, int]) -> str | None:
    """La protéine à placer maintenant pour tenir les repères avant la fin de la semaine."""
    missing = {p: n - week[p] for p, n in MIN_PER_WEEK.items() if week[p] < n and available.get(p)}
    return max(missing, key=missing.get) if missing and sum(missing.values()) >= left else None


def _fill(options: Options, dishes: list[Dish], taken: set[tuple[date, str]], cost_weight: float) -> Plan:
    rng = random.Random(options.seed)
    noise = {d.recipe.id: rng.random() * NOISE for d in dishes}
    available = Counter(d.recipe.protein for d in dishes)
    used: Counter[int] = Counter()
    food_uses: Counter[int] = Counter()
    areas: Counter[str] = Counter()
    plan = Plan()
    previous = None
    week = Counter()
    per_week = len(options.meals) * 7
    placed_this_week = 0
    for offset in range(options.days):
        day = options.start + timedelta(days=offset)
        if offset % 7 == 0:
            week, placed_this_week = Counter(), 0
        for meal in options.meals:
            if (day, meal) in taken:
                placed_this_week += 1
                continue
            required = _required(week, per_week - placed_this_week, available)

            def rank(d: Dish, last: str | None = previous) -> float:
                shared = min(SHARED_CAP, sum(1 for f in d.foods if food_uses[f]))
                value = d.score(cost_weight, shared) + noise[d.recipe.id] - used[d.recipe.id] * PENALTY_REPEAT
                value -= areas[d.recipe.area] * PENALTY_SAME_AREA if d.recipe.area else 0
                if d.recipe.protein == last:
                    value -= PENALTY_SAME_PROTEIN
                return value

            pool = [d for d in dishes if week["red_meat"] < MAX_RED_MEAT_PER_WEEK or d.recipe.protein != "red_meat"] or dishes
            focused = [d for d in pool if d.recipe.protein == required] if required else pool
            dish = max(focused or pool, key=rank)
            plan.slots.append(Placed(day, meal, dish))
            plan.total += dish.cost * options.people * options.portions
            used[dish.recipe.id] += 1
            food_uses.update(dish.foods)
            areas[dish.recipe.area] += 1
            week[dish.recipe.protein] += 1
            placed_this_week += 1
            previous = dish.recipe.protein
    return plan


def propose(options: Options) -> tuple[Plan, bool]:
    """Sans budget, le premier passage suffit. Avec budget, le coût pèse de plus en plus lourd jusqu'à tenir la somme."""
    dishes = candidates(options.household, country(options.household))
    end = options.start + timedelta(days=options.days)
    slots = MealSlot.objects.filter(household=options.household, day__gte=options.start, day__lt=end)
    taken = set(slots.values_list("day", "meal"))
    if not dishes:
        return Plan(), False
    weights = COST_WEIGHTS[options.mode]
    plan = _fill(options, dishes, taken, weights[0])
    if options.budget is None:
        return plan, False
    for weight in (*weights[1:], 60.0):
        if plan.total <= options.budget:
            break
        cheaper = _fill(options, dishes, taken, weight)
        plan = cheaper if cheaper.total < plan.total else plan
    return plan, plan.total > options.budget


def balance(plan: Plan, options: Options) -> list[dict]:
    weeks = []
    for index in range(options.days // 7):
        first = options.start + timedelta(days=index * 7)
        count = Counter(s.dish.recipe.protein for s in plan.slots if first <= s.day < first + timedelta(days=7))
        missing = [p for p, n in MIN_PER_WEEK.items() if count[p] < n]
        too_much = count["red_meat"] > MAX_RED_MEAT_PER_WEEK
        weeks.append(
            {
                "fish": count["fish"],
                "legume": count["legume"],
                "red_meat": count["red_meat"],
                "missing": missing,
                "ok": not missing and not too_much,
            }
        )
    return weeks


def kcal_per_day(recipes: list[Recipe], days: int) -> int | None:
    known = [r.kcal for r in recipes if r.kcal]
    return round(sum(known) / days) if known and days else None
