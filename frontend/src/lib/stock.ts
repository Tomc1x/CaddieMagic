import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { Unit } from "@/lib/format";

export type StockItem = {
  id: number;
  product_id: number;
  name: string;
  brand: string;
  unit: Unit;
  pack_quantity: number;
  image_url: string;
  food_id?: number | null;
  food_name?: string | null;
  quantity: number;
  place: string;
  expires_on: string | null;
  min_quantity: number;
  low: boolean;
  expired: boolean;
  expiring_soon: boolean;
  /** Fiche détaillée seulement : le dernier prix payé, d'après les tickets validés du foyer. */
  last_paid?: { unit_price: number; purchased_on: string; store_name: string | null; receipt_id: number } | null;
};
export type StockFilter = "all" | "soon" | "low";
export type StockMovement = { id: number; delta: number; reason: "added" | "used" | "adjust" | "from_list"; created_at: string };
export type StockPatch = { quantity: number; place: string; expires_on: string | null; min_quantity: number };

export const stockKey = ["stock"] as const;
/** Listes seulement : après une suppression, on ne veut pas relancer la lecture de l'article disparu. */
export const stockListsKey = [...stockKey, "list"] as const;

export const useStock = (filter: StockFilter = "all") =>
  useQuery({ queryKey: [...stockListsKey, filter], queryFn: () => api<StockItem[]>("GET", "/stock", undefined, filter === "all" ? undefined : { filter }) });
export const useStockItem = (id: string | undefined) =>
  useQuery({ queryKey: [...stockKey, "item", String(id)], queryFn: () => api<StockItem>("GET", `/stock/${id}`), enabled: !!id });
export const useStockMovements = (id: string | undefined) =>
  useQuery({ queryKey: [...stockKey, "movements", String(id)], queryFn: () => api<StockMovement[]>("GET", `/stock/${id}/movements`), enabled: !!id });

export const addToStock = (d: { product_id: number; quantity: number; place: string; expires_on: string | null }) => api<StockItem>("POST", "/stock", d);
export const updateStock = (id: number, d: StockPatch) => api<StockItem>("PUT", `/stock/${id}`, d);
export const adjustStock = (id: number, delta: number) => api<StockItem>("POST", `/stock/${id}/adjust`, { delta });
export const deleteStock = (id: number) => api<void>("DELETE", `/stock/${id}`);
export const checkedToStock = (listId: number) => api<{ moved: number; kept_free_items: number }>("POST", `/lists/${listId}/checked-to-stock`);

/** Nombre saisi au clavier (virgule acceptée), au plus 3 décimales ; `null` s'il est invalide ou hors bornes. */
export function parseQuantity(text: string): number | null {
  const s = text.trim().replace(",", ".");
  if (!/^\d+(\.\d{1,3})?$/.test(s)) return null;
  const n = Number(s);
  return n < 1000 ? n : null;
}
