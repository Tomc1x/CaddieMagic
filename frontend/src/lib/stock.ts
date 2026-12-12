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
  /** Portions par conditionnement (lot de 3 briques : 3). */
  pack_count?: number;
  /** Vrac ou sans emballage : on suit le poids ou le nombre de pièces. */
  bulk?: boolean;
  /** Unité de `amount` : g, ml ou pièces. */
  base_unit?: BaseUnit;
  image_url: string;
  food_id?: number | null;
  food_name?: string | null;
  /** En conditionnements, fractions comprises (0,33 = un tiers du paquet). */
  quantity: number;
  /** Ce qui reste réellement, en `base_unit`. */
  amount?: number;
  place: string;
  expires_on: string | null;
  min_quantity: number;
  min_amount?: number;
  low: boolean;
  expired: boolean;
  expiring_soon: boolean;
  /** Fiche détaillée seulement : le dernier prix payé, d'après les tickets validés du foyer. */
  last_paid?: { unit_price: number; purchased_on: string; store_name: string | null; receipt_id: number } | null;
};
export type StockFilter = "all" | "soon" | "low";
export type BaseUnit = "g" | "ml" | "pc";
export type StockMovement = { id: number; delta: number; amount?: number; reason: "added" | "used" | "adjust" | "from_list"; created_at: string };
/** Quantités en conditionnements (`quantity`) ou en quantité réelle (`amount`, prioritaire). */
export type StockPatch = { quantity?: number; amount?: number; place: string; expires_on: string | null; min_quantity?: number; min_amount?: number };
export type BulkInput = { name: string; food_id: number | null; amount: number; unit: "g" | "kg" | "ml" | "L" | "pc"; place: string; expires_on: string | null };

export const stockKey = ["stock"] as const;
/** Listes seulement : après une suppression, on ne veut pas relancer la lecture de l'article disparu. */
export const stockListsKey = [...stockKey, "list"] as const;

export const useStock = (filter: StockFilter = "all") =>
  useQuery({ queryKey: [...stockListsKey, filter], queryFn: () => api<StockItem[]>("GET", "/stock", undefined, filter === "all" ? undefined : { filter }) });
export const useStockItem = (id: string | undefined) =>
  useQuery({ queryKey: [...stockKey, "item", String(id)], queryFn: () => api<StockItem>("GET", `/stock/${id}`), enabled: !!id });
export const useStockMovements = (id: string | undefined) =>
  useQuery({ queryKey: [...stockKey, "movements", String(id)], queryFn: () => api<StockMovement[]>("GET", `/stock/${id}/movements`), enabled: !!id });

export const addToStock = (d: { product_id: number; quantity: number; amount?: number; place: string; expires_on: string | null }) => api<StockItem>("POST", "/stock", d);
export const updateStock = (id: number, d: StockPatch) => api<StockItem>("PUT", `/stock/${id}`, d);
export const adjustStock = (id: number, delta: number) => api<StockItem>("POST", `/stock/${id}/adjust`, { delta });
/** « J'ai utilisé 120 g » (négatif) ou « j'en ai rajouté » (positif), en quantité réelle. */
export const adjustStockAmount = (id: number, amount: number) => api<StockItem>("POST", `/stock/${id}/adjust`, { amount });
/** Vrac ou produit sans emballage : créé à la volée (fiche commune réutilisée), sans code-barres. */
export const addBulkToStock = (d: BulkInput) => api<StockItem>("POST", "/stock/bulk", d);
export const deleteStock = (id: number) => api<void>("DELETE", `/stock/${id}`);
export const checkedToStock = (listId: number) => api<{ moved: number; kept_free_items: number }>("POST", `/lists/${listId}/checked-to-stock`);

/** Nombre saisi au clavier (virgule acceptée), au plus 3 décimales ; `null` s'il est invalide ou hors bornes. */
export function parseQuantity(text: string): number | null {
  const s = text.trim().replace(",", ".");
  if (!/^\d+(\.\d{1,3})?$/.test(s)) return null;
  const n = Number(s);
  return n < 1000 ? n : null;
}

/** Nombre saisi au clavier pour une quantité réelle (g, ml, pièces), au plus 3 décimales ; `null` s'il est invalide. */
export function parseAmount(text: string): number | null {
  const s = text.trim().replace(",", ".");
  if (!/^\d+(\.\d{1,3})?$/.test(s)) return null;
  const n = Number(s);
  return n < 10_000_000 ? n : null;
}

const FACTOR: Record<Unit, number> = { g: 1, kg: 1000, ml: 1, L: 1000, pc: 1 };
export const baseUnitOf = (unit: Unit): BaseUnit => (unit === "kg" || unit === "g" ? "g" : unit === "L" || unit === "ml" ? "ml" : "pc");
/** Ce qui reste, en g / ml / pièces (le serveur le donne ; recalculé au besoin). */
export const amountOf = (s: StockItem) => s.amount ?? Math.round(s.quantity * s.pack_quantity * FACTOR[s.unit] * 1000) / 1000;
export const baseOf = (s: StockItem): BaseUnit => s.base_unit ?? baseUnitOf(s.unit);
/** Contenu d'une portion (une brique d'un lot de 3, ou le paquet entier), en g / ml / pièces. */
export const portionOf = (s: StockItem) => (s.pack_quantity * FACTOR[s.unit]) / (s.pack_count ?? 1);
/** Pas des boutons − / + de la liste : une portion ; une pièce pour le vrac à la pièce ; aucun pour le vrac au poids. */
export const stepOf = (s: StockItem): number | null => (s.bulk ? (baseOf(s) === "pc" ? 1 : null) : portionOf(s));
