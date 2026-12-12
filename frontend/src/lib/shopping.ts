import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { Unit } from "@/lib/format";

export type ListSummary = { id: number; name: string; store_id: number | null; archived: boolean; item_count: number; checked_count: number; updated_at: string };
export type ListItem = {
  id: number; product_id: number | null; name: string; brand: string; quantity: number; unit: Unit | null; pack_quantity: number | null; image_url: string;
  food_id?: number | null; needed_amount?: number | null; needed_unit?: Unit | null; needed_note?: string; leftover_amount?: number | null; leftover_unit?: Unit | null; uncertain?: boolean;
  checked: boolean; aisle: string | null; aisle_position: number | null; unit_price_here: number | null; line_total: number | null;
};
export type Estimate = { total: number; priced: number; estimated: number; external: number; unknown: number; count: number };
export type ListDetail = ListSummary & { items: ListItem[]; estimate: Estimate | null };
export type StoreRank = Estimate & { store_id: number; store_name: string; distance_km: number | null; savings_vs_most_expensive: number };

/** Les membres du foyer partagent la liste : on la rafraîchit régulièrement (pas de rafraîchissement en test). */
const POLL_MS = import.meta.env.MODE === "test" ? false : 5000;

export const listsKey = ["lists"] as const;
export const listKey = (id: number | string) => ["list", String(id)] as const;

export const useLists = (archived: boolean) =>
  useQuery({ queryKey: [...listsKey, archived], queryFn: () => api<ListSummary[]>("GET", "/lists", undefined, { archived: String(archived) }), refetchInterval: POLL_MS });
export const useList = (id: string | undefined) =>
  useQuery({ queryKey: listKey(id ?? ""), queryFn: () => api<ListDetail>("GET", `/lists/${id}`), enabled: !!id, refetchInterval: POLL_MS });
export const useStoreRanking = (id: string | undefined, position?: { latitude: number; longitude: number } | null) =>
  useQuery({
    queryKey: ["list", String(id), "stores", position?.latitude ?? null, position?.longitude ?? null],
    queryFn: () => api<StoreRank[]>("GET", `/lists/${id}/stores`, undefined, position ? { lat: String(position.latitude), lng: String(position.longitude) } : undefined),
    enabled: !!id,
    placeholderData: keepPreviousData,
  });

export const createList = (name: string, storeId: number | null = null) => api<ListSummary>("POST", "/lists", { name, store_id: storeId });
export const updateList = (id: number, d: { name: string; store_id: number | null; archived: boolean }) => api<ListSummary>("PUT", `/lists/${id}`, d);
export const duplicateList = (id: number) => api<ListSummary>("POST", `/lists/${id}/duplicate`);
export const addItem = (listId: number | string, d: { product_id?: number; label?: string; quantity?: number }) => api<ListItem>("POST", `/lists/${listId}/items`, d);
export const patchItem = (listId: number | string, itemId: number, d: { quantity?: number; checked?: boolean }) => api<ListItem>("PUT", `/lists/${listId}/items/${itemId}`, d);
export const removeItem = (listId: number | string, itemId: number) => api<void>("DELETE", `/lists/${listId}/items/${itemId}`);
