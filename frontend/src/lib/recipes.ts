import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { Unit } from "@/lib/format";

export type RecipeSummary = { id: number; name: string; servings: number; minutes: number | null; kcal: number | null; image_url: string; source: string; have: number; total: number; missing_utensils: string[]; mine?: boolean };
export type Ingredient = { name: string; quantity: number | null; unit: string; product_id: number | null; product_name?: string | null; food?: { id: number; name: string } | null; have: boolean; missing_amount?: number | null; missing_unit?: Unit | null; uncertain?: boolean; staple?: boolean; substitutes?: string[] };
export type MissingIngredient = {
  name: string; food: { id: number; name: string } | null; amount: number | null; unit: Unit | null; note: string; uncertain: boolean;
  products: { id: number; name: string; brand: string; quantity: number; unit: Unit; image_url: string; packs: number; uncertain: boolean; price: number | null; unit_price: number | null; unit_label: string | null }[];
};
export type Recipe = RecipeSummary & { people: number; steps: string[]; ingredients: Ingredient[]; utensils: { name: string; owned: boolean }[] };
export type RecipeInput = { name: string; servings: number; minutes: number | null; kcal: number | null; steps: string[]; ingredients: { name: string; quantity: number | null; unit: string; product_id: number | null; food_id?: number | null }[]; utensils: string[]; image_url: string };
export type OnlineRecipe = { source: string; external_id: string; name: string; image_url: string; imported_id: number | null };
export type Utensil = { id: number; name: string; owned: boolean };
export type MealName = "morning" | "noon" | "evening";
export type Slot = { day: string; meal: MealName; recipe_id: number | null; name: string; image_url: string; people: number; leftovers: number; from_leftovers: boolean };
export type Week = { start: string; days: string[]; slots: Slot[]; kcal_target?: number; kcal_by_day?: Record<string, { kcal: number; unknown: number }> };
export type Leftover = { day: string; meal: MealName; recipe_id: number; name: string; portions: number };
export type Habits = { meals_home: Record<MealName, boolean>; shopping_days: string[]; portions: number; country?: string; kcal_target?: number };

export const recipesKey = ["recipes"] as const;
export const plannerKey = ["planner"] as const;
export const utensilsKey = ["utensils"] as const;
export const habitsKey = ["habits"] as const;

export const useRecipes = (f: { q?: string; cookable?: boolean; quick?: boolean } = {}, enabled = true) =>
  useQuery({
    enabled,
    queryKey: [...recipesKey, "list", f.q ?? "", !!f.cookable, !!f.quick],
    queryFn: () => api<RecipeSummary[]>("GET", "/recipes", undefined, { q: f.q ?? "", cookable: String(!!f.cookable), quick: String(!!f.quick) }),
    placeholderData: keepPreviousData,
  });
export const useRecipe = (id: string | undefined, people?: number) =>
  useQuery({
    queryKey: [...recipesKey, "item", String(id), people ?? "default"],
    queryFn: () => api<Recipe>("GET", `/recipes/${id}`, undefined, people ? { people: String(people) } : undefined),
    enabled: !!id,
    placeholderData: keepPreviousData,
  });
export const useRecipeMissing = (id: number, people: number) =>
  useQuery({ queryKey: [...recipesKey, "missing", id, people], queryFn: () => api<MissingIngredient[]>("GET", `/recipes/${id}/missing`, undefined, { people: String(people) }), retry: false });
export const useOnlineRecipes = (q: string) =>
  useQuery({ queryKey: [...recipesKey, "online", q], queryFn: () => api<OnlineRecipe[]>("GET", "/recipes/online", undefined, { q }), enabled: q.length >= 2 });
export const useUtensils = () => useQuery({ queryKey: utensilsKey, queryFn: () => api<Utensil[]>("GET", "/utensils") });
export const useWeek = (start: string | undefined) =>
  useQuery({ queryKey: [...plannerKey, "week", start ?? "current"], queryFn: () => api<Week>("GET", "/planner", undefined, start ? { start } : undefined), placeholderData: keepPreviousData });
export const useLeftovers = (day: string) => useQuery({ queryKey: [...plannerKey, "leftovers", day], queryFn: () => api<Leftover[]>("GET", "/planner/leftovers", undefined, { day }) });
export const useHabits = () => useQuery({ queryKey: habitsKey, queryFn: () => api<Habits>("GET", "/habits") });

export const createRecipe = (d: RecipeInput) => api<Recipe>("POST", "/recipes", d);
export const updateRecipe = (id: number | string, d: RecipeInput) => api<Recipe>("PUT", `/recipes/${id}`, d);
export const deleteRecipe = (id: number) => api<void>("DELETE", `/recipes/${id}`);
export const importRecipe = (d: { source: string; external_id: string }) => api<Recipe>("POST", "/recipes/import", d);
export const recipeToList = (id: number, d: { list_id: number; people: number; choices: { name: string; product_id: number | null }[] }) => api<{ added: number; list_name: string }>("POST", `/recipes/${id}/to-list`, d);
export const cookRecipe = (id: number, people: number) => api<{ used: number; not_found: string[] }>("POST", `/recipes/${id}/cook`, { people });
export const addUtensil = (name: string) => api<Utensil>("POST", "/utensils", { name });
export const setUtensil = (id: number, owned: boolean) => api<Utensil>("PUT", `/utensils/${id}`, { owned });
export const deleteUtensil = (id: number) => api<void>("DELETE", `/utensils/${id}`);
export const setMeal = (day: string, meal: string, d: { recipe_id: number | null; label: string; people: number; leftovers: number; from_leftovers: boolean; repeat: boolean }) => api<Slot>("PUT", `/planner/${day}/${meal}`, d);
export const removeMeal = (day: string, meal: string) => api<void>("DELETE", `/planner/${day}/${meal}`);
export const generateList = (d: { start: string; list_id: number | null; name: string }) => api<{ list_id: number; name: string; added: number }>("POST", "/planner/shopping-list", d);
export const saveHabits = (d: Habits) => api<Habits>("PUT", "/habits", d);
