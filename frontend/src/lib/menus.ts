import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { FoodRef } from "@/lib/foods";

export type Card = { id: number; name: string; image_url: string; protein: string; area: string; category: string };
export type Taste = { votes: number; tags: { tag: string; score: number }[]; avoided: FoodRef[] };
export type MenuSlot = { day: string; meal: "morning" | "noon" | "evening"; recipe_id: number; name: string; image_url: string; protein: string; cost: number; kcal: number | null };
export type WeekBalance = { fish: number; legume: number; red_meat: number; missing: string[]; ok: boolean };
export type Proposal = { start: string; people: number; slots: MenuSlot[]; total_cost: number; priced_share: number; budget: number | null; over_budget: boolean; balance: WeekBalance[]; kcal_per_day: number | null; kcal_target: number };
export type ProposeInput = { period: "week" | "month"; people: number | null; mode: "balanced" | "cheapest"; budget: number | null; seed: number };

export const tasteKey = ["taste"] as const;

export const useTaste = () => useQuery({ queryKey: tasteKey, queryFn: () => api<Taste>("GET", "/taste") });
export const useCards = () => useQuery({ queryKey: [...tasteKey, "cards"], queryFn: () => api<Card[]>("GET", "/taste/cards") });
export const vote = (id: number, value: -1 | 0 | 1) => api<void>("POST", `/recipes/${id}/vote`, { value });
export const setAvoid = (id: number, avoid: boolean) => api("PUT", `/foods/${id}/avoid`, { avoid });
export const proposeMenus = (d: ProposeInput) => api<Proposal>("POST", "/menus/propose", d);
export const alternatives = (d: { recipe_id: number; taken: number[]; people: number; mode: string }) => api<MenuSlot[]>("POST", "/menus/alternatives", d);
export const applyMenus = (d: { start: string; period: string; people: number; name: string; slots: { day: string; meal: string; recipe_id: number }[] }) =>
  api<{ lists: { id: number; name: string }[]; meals: number }>("POST", "/menus/apply", d);
