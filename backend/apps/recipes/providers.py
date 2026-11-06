"""Sources de recettes en cascade. TheMealDB par défaut : gratuit, sans clé, en anglais. Une source = un adaptateur."""

import logging
import re
from dataclasses import dataclass, field
from decimal import Decimal
from typing import Protocol

import httpx
from django.conf import settings

log = logging.getLogger(__name__)

USER_AGENT = "CaddieMagic/0.1 (self-hosted household app)"
TIMEOUT_SECONDS = 5.0
MEASURE = re.compile(r"^\s*(\d+(?:[.,]\d+)?)\s*(.*?)\s*$")


class RecipeProviderError(Exception):
    """La source est injoignable ou répond mal."""


@dataclass
class IngredientData:
    name: str
    quantity: Decimal | None = None
    unit: str = ""


@dataclass
class RecipeData:
    external_id: str
    name: str
    image_url: str = ""
    category: str = ""
    area: str = ""
    servings: int = 4
    minutes: int | None = None
    steps: list[str] = field(default_factory=list)
    ingredients: list[IngredientData] = field(default_factory=list)


class RecipeProvider(Protocol):
    name: str

    def search(self, query: str) -> list[RecipeData]: ...

    def get(self, external_id: str) -> RecipeData | None: ...


def parse_meal(meal: dict) -> RecipeData:
    ingredients = []
    for i in range(1, 21):
        name = (meal.get(f"strIngredient{i}") or "").strip()
        if not name:
            continue
        found = MEASURE.match(meal.get(f"strMeasure{i}") or "")
        quantity = Decimal(found[1].replace(",", ".")) if found else None
        ingredients.append(IngredientData(name=name, quantity=quantity, unit=found[2][:20] if found else ""))
    steps = [s.strip() for s in re.split(r"[\r\n]+", meal.get("strInstructions") or "") if s.strip()]
    return RecipeData(
        external_id=str(meal["idMeal"]),
        name=meal["strMeal"],
        image_url=meal.get("strMealThumb") or "",
        category=meal.get("strCategory") or "",
        area=meal.get("strArea") or "",
        steps=steps,
        ingredients=ingredients,
    )


class TheMealDb:
    name = "themealdb"
    BASE = "https://www.themealdb.com/api/json/v1/1"

    def __init__(self, client: httpx.Client | None = None):
        self.client = client or httpx.Client(timeout=TIMEOUT_SECONDS)

    def _meals(self, path: str, params: dict) -> list[dict]:
        try:
            res = self.client.get(f"{self.BASE}/{path}", params=params, headers={"User-Agent": USER_AGENT})
            if res.status_code != 200:
                raise RecipeProviderError(f"themealdb: HTTP {res.status_code}")
            return res.json().get("meals") or []
        except (httpx.HTTPError, ValueError) as e:
            raise RecipeProviderError(f"themealdb: {e}") from e

    def search(self, query: str) -> list[RecipeData]:
        return [parse_meal(m) for m in self._meals("search.php", {"s": query})[:20]]

    def catalog_ids(self) -> list[str]:
        ids: list[str] = []
        for row in self._meals_list("categories.php", "categories"):
            for meal in self._meals("filter.php", {"c": row["strCategory"]}):
                ids.append(str(meal["idMeal"]))
        return list(dict.fromkeys(ids))

    def _meals_list(self, path: str, key: str) -> list[dict]:
        try:
            return self.client.get(f"{self.BASE}/{path}", headers={"User-Agent": USER_AGENT}).json().get(key) or []
        except (httpx.HTTPError, ValueError) as e:
            raise RecipeProviderError(f"themealdb: {e}") from e

    def get(self, external_id: str) -> RecipeData | None:
        meals = self._meals("lookup.php", {"i": external_id})
        return parse_meal(meals[0]) if meals else None


PROVIDERS: dict[str, type[RecipeProvider]] = {"themealdb": TheMealDb}


def active() -> list[RecipeProvider]:
    return [PROVIDERS[n]() for n in settings.RECIPE_PROVIDERS if n in PROVIDERS]


def by_name(name: str) -> RecipeProvider | None:
    return next((p for p in active() if p.name == name), None)
