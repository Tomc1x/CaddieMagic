import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { Unit } from "@/lib/format";

export type FoodRef = { id: number; name: string };
export type FoodRow = FoodRef & { staple: boolean; product_count: number };
export type FoodDetail = FoodRow & { aliases: string[]; taxonomy_id: string | null };
export type Guess = { food: FoodRef | null; certain: boolean; candidates: FoodRef[] };
export type FoodProduct = { id: number; name: string; brand: string; quantity: number; unit: Unit; image_url: string; bought: boolean; last_bought: string | null; price: number | null; unit_price: number | null; unit_label: string | null; store_name: string | null };
export type Overview = FoodDetail & { total_amount: number; total_unit: Unit; min_amount: number | null; min_unit: Unit | null; low: boolean; parent: FoodRef | null; products: FoodProduct[]; cheapest_product_id: number | null; substitutes: FoodRef[] };
export type FoodLevel = { food_id: number; name: string; total_amount: number; total_unit: Unit; product_count: number; min_amount: number | null; low: boolean };
export type ListNeed = { list_id: number; list_name: string; item_id: number; item_name: string; needed_amount: number | null; needed_unit: Unit | null; packs: number; leftover_amount: number | null; leftover_unit: Unit | null; uncertain: boolean };

export const foodsKey = ["foods"] as const;
export const overviewKey = (id: string | number) => [...foodsKey, "overview", String(id)] as const;

export const useFoods = (q = "", enabled = true) => useQuery({ queryKey: [...foodsKey, "list", q], queryFn: () => api<FoodRow[]>("GET", "/foods", undefined, { q }), enabled });
export const useFoodGuess = (text: string, enabled: boolean) => useQuery({ queryKey: [...foodsKey, "guess", text], queryFn: () => api<Guess>("GET", "/foods/guess", undefined, { text }), enabled, retry: false });
export const useOverview = (id: string | undefined) => useQuery({ queryKey: overviewKey(id ?? ""), queryFn: () => api<Overview>("GET", `/foods/${id}/overview`), enabled: !!id });
export const useStockFoods = (enabled: boolean) => useQuery({ queryKey: [...foodsKey, "stock"], queryFn: () => api<FoodLevel[]>("GET", "/stock/foods"), enabled });
export const useListNeeds = (productId: number) => useQuery({ queryKey: ["product", String(productId), "list-needs"], queryFn: () => api<ListNeed[]>("GET", `/products/${productId}/list-needs`), retry: false });

export const createFood = (name: string) => api<FoodDetail>("POST", "/foods", { name });
export const updateFood = (id: number, d: { name: string; aliases: string[]; staple: boolean }) => api<FoodDetail>("PUT", `/foods/${id}`, d);
export const setMinimum = (id: number, d: { amount: number | null; unit: string }) => api<FoodDetail>("PUT", `/foods/${id}/minimum`, d);
export const setSubstitutes = (id: number, food_ids: number[]) => api<FoodDetail>("PUT", `/foods/${id}/substitutes`, { food_ids });
export const mergeFood = (id: number, into_id: number) => api<FoodDetail>("POST", `/foods/${id}/merge`, { into_id });
export const mergeProduct = (id: number, into_id: number) => api<void>("POST", `/products/${id}/merge`, { into_id });
export const setProductFood = (id: number, food_id: number) => api<{ food: FoodRef; food_certain: boolean }>("PUT", `/products/${id}/food`, { food_id });
export const replaceItem = (listId: number, itemId: number, d: { product_id: number; quantity: number }) => api("POST", `/lists/${listId}/items/${itemId}/replace`, d);
