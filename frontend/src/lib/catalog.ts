import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { Unit } from "@/lib/format";

export type StorePrice = {
  store_id: number;
  store_name: string;
  price: number;
  unit_price: number;
  unit_label: string;
  observed_on: string;
  trend_pct: number;
  trend_dir: "up" | "down" | "flat";
};

export type Product = {
  id: number;
  barcode: string | null;
  name: string;
  brand: string;
  quantity: number;
  unit: Unit;
  kcal: number | null;
  fat: number | null;
  sugars: number | null;
  protein: number | null;
  salt: number | null;
  nutri_score: "A" | "B" | "C" | "D" | "E" | "";
  allergens: string[];
  image_url: string;
  source: string;
  confidence: number;
  prices_by_store: StorePrice[];
  cheapest_store_id: number | null;
};

export type ProductListItem = Pick<Product, "id" | "barcode" | "name" | "brand" | "quantity" | "unit" | "nutri_score" | "image_url" | "source">;
export type ProductPage = { items: ProductListItem[]; total: number };

export type PriceReading = { id: number; store_id: number; price: number; observed_on: string; source: string; unit_price: number; unit_label: string };
export type Store = { id: number; name: string; address: string; latitude: number | null; longitude: number | null; opening_hours: string; favorite: boolean; distance_km: number | null };

/** Corps accepté par `POST /products` et `PUT /products/{id}`. */
export type ProductInput = {
  name: string;
  brand: string;
  quantity: number;
  unit: Unit;
  barcode: string | null;
  kcal: number | null;
  fat: number | null;
  sugars: number | null;
  protein: number | null;
  salt: number | null;
  nutri_score: Product["nutri_score"];
  allergens: string[];
  image_url: string;
};

/** Sous 70 % de confiance, la fiche vient d'une source peu fiable : l'interface invite à la vérifier. */
export const LOW_CONFIDENCE = 0.7;

export const productKey = (id: number | string) => ["product", String(id)] as const;
export const pricesKey = (id: number | string, storeId?: number) => ["product", String(id), "prices", storeId ?? "all"] as const;
export const storesKey = ["stores"] as const;

export const useProduct = (id: string | undefined) => useQuery({ queryKey: productKey(id ?? ""), queryFn: () => api<Product>("GET", `/products/${id}`), enabled: !!id });

export const useProductSearch = (q: string, nutri: string) =>
  useQuery({
    queryKey: ["products", "search", q, nutri],
    queryFn: () => api<ProductPage>("GET", "/products", undefined, { q, nutri, limit: "50" }),
    placeholderData: keepPreviousData,
  });

export const usePriceHistory = (id: string | undefined, storeId?: number) =>
  useQuery({
    queryKey: pricesKey(id ?? "", storeId),
    queryFn: () => api<PriceReading[]>("GET", `/products/${id}/prices`, undefined, storeId ? { store_id: String(storeId) } : undefined),
    enabled: !!id,
  });

export const useStores = () => useQuery({ queryKey: storesKey, queryFn: () => api<Store[]>("GET", "/stores") });

export type OnlineItem = {
  barcode: string; name: string; brand: string; quantity: number | null; unit: Unit | null; nutri_score: Product["nutri_score"];
  image_url: string; source: string; known: boolean; product_id: number | null;
};
export const searchOnline = (q: string) => api<{ items: OnlineItem[] }>("GET", "/products/search-online", undefined, { q });
export const MIN_ONLINE_QUERY = 2;

export const lookupBarcode = (barcode: string) => api<Product>("GET", "/products/lookup", undefined, { barcode });
export const createProduct = (data: ProductInput) => api<Product>("POST", "/products", data);
export const updateProduct = (id: number | string, data: ProductInput) => api<Product>("PUT", `/products/${id}`, data);
export const addPrice = (productId: number | string, data: { store_id: number; price: number; observed_on?: string }) =>
  api<PriceReading>("POST", `/products/${productId}/prices`, data);
