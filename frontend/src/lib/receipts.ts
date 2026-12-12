import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";

export type LineState = "on_list" | "to_check" | "known" | "unknown" | "added" | "secondary";
export type ReceiptLine = {
  id: number;
  raw: string;
  label: string;
  quantity: number;
  price: number;
  product: { id: number; name: string; brand: string; image_url: string } | null;
  list_item_id: number | null;
  list_item_name: string | null;
  decision: "pending" | "accepted" | "secondary";
  state: LineState;
};
export type Receipt = {
  id: number;
  list_id: number | null;
  list_name: string | null;
  store_id: number | null;
  store_name: string | null;
  purchased_on: string;
  status: "draft" | "confirmed";
  total: number | null;
  lines_total: number;
  amount: number;
  lines: ReceiptLine[];
  checked_not_on_receipt: { id: number; name: string }[];
  /** Le texte tel que lu sur la photo (vide pour un ticket saisi à la main). */
  raw_text?: string;
};
export type ReceiptSummary = { id: number; store_name: string | null; purchased_on: string; status: Receipt["status"]; amount: number };
export type Spending = {
  month: string;
  total: number;
  previous_total: number;
  secondary_total: number;
  budget: number | null;
  months: { month: string; total: number }[];
  by_store: { store_id: number | null; name: string | null; total: number }[];
  /** Les rayons servent de catégories ; `name` vide : rayon inconnu. */
  by_category?: { name: string | null; total: number }[];
  savings?: number;
  savings_lines?: number;
};
export type LinePatch = { label?: string; quantity?: number; price?: number; product_id?: number | null; list_item_id?: number | null; decision?: ReceiptLine["decision"] };

export const receiptsKey = ["receipts"] as const;
export const receiptKey = (id: string | number) => [...receiptsKey, String(id)] as const;
export const spendingKey = ["spending"] as const;

export const useReceipt = (id: string | undefined) => useQuery({ queryKey: receiptKey(id ?? ""), queryFn: () => api<Receipt>("GET", `/receipts/${id}`), enabled: !!id });
export const useReceipts = () => useQuery({ queryKey: [...receiptsKey, "all"], queryFn: () => api<ReceiptSummary[]>("GET", "/receipts") });
export const useSpending = (month: string | undefined) =>
  useQuery({ queryKey: [...spendingKey, month ?? "current"], queryFn: () => api<Spending>("GET", "/spending", undefined, month ? { month } : undefined) });

export function scanReceipt(listId: number | string, image: Blob) {
  const form = new FormData();
  form.append("image", image, image instanceof File ? image.name : "receipt.jpg");
  return api<Receipt>("POST", `/lists/${listId}/receipts`, form);
}
export const manualReceipt = (listId: number | string) => api<Receipt>("POST", `/lists/${listId}/receipts/manual`);
export const updateReceipt = (id: number, d: { store_id?: number | null; purchased_on?: string }) => api<Receipt>("PUT", `/receipts/${id}`, d);
export const discardReceipt = (id: number) => api<void>("DELETE", `/receipts/${id}`);
export const addLine = (id: number, d: { label: string; quantity: number; price: number }) => api<ReceiptLine>("POST", `/receipts/${id}/lines`, d);
export const updateLine = (id: number | string, lineId: number | string, d: LinePatch) => api<ReceiptLine>("PUT", `/receipts/${id}/lines/${lineId}`, d);
export const deleteLine = (id: number, lineId: number) => api<void>("DELETE", `/receipts/${id}/lines/${lineId}`);
export const confirmReceipt = (id: number) => api<{ moved: number; added: number; prices: number; secondary: number }>("POST", `/receipts/${id}/confirm`);
export const setBudget = (amount: number | null) => api<{ amount: number | null }>("PUT", "/spending/budget", { amount });
