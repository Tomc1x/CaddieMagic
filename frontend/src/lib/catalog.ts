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
  /** Portions du lot (3 briques de 200 ml : `quantity` 600, `pack_count` 3). */
  pack_count?: number;
  /** Vrac ou sans emballage : au stock, on suit le poids ou le nombre de pièces. */
  bulk?: boolean;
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
  food?: { id: number; name: string } | null;
  food_certain?: boolean;
  ready_meal?: boolean;
  made_in?: string;
};

export type ProductListItem = Pick<Product, "id" | "barcode" | "name" | "brand" | "quantity" | "unit" | "pack_count" | "bulk" | "nutri_score" | "image_url" | "source">;
export type ProductPage = { items: ProductListItem[]; total: number };

export type PriceReading = { id: number; store_id: number; price: number; observed_on: string; source: string; unit_price: number; unit_label: string; can_delete: boolean };
export type Store = { id: number; name: string; address: string; latitude: number | null; longitude: number | null; opening_hours: string; favorite: boolean; distance_km: number | null };

/** Corps accepté par `POST /products` et `PUT /products/{id}`. */
export type ProductInput = {
  name: string;
  brand: string;
  quantity: number;
  unit: Unit;
  pack_count?: number;
  bulk?: boolean;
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

export type ExternalPrices = { median: number | null; count: number; source: string; items: { price: number; date: string; store_name: string; city: string }[] };
export const useExternalPrices = (id: string | undefined, enabled: boolean) =>
  useQuery({ queryKey: ["product", String(id), "external"], queryFn: () => api<ExternalPrices>("GET", `/products/${id}/external-prices`), enabled: !!id && enabled, retry: false, staleTime: 6 * 3600_000 });

export const setQuality = (id: number, d: { ready_meal: boolean; made_in: string }) => api<Product>("PUT", `/products/${id}/quality`, d);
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

export type StoreInput = {
  name: string; address: string; latitude: number | null; longitude: number | null; opening_hours?: string; favorite: boolean; default_aisles?: boolean;
  osm_id?: string;
};
/** Un magasin proche : déjà connu (`id`), ou trouvé sur OpenStreetMap (`id` vide : il est créé à l'ajout). */
export type NearbyStore = {
  id: number | null; osm_id: string; name: string; address: string; latitude: number; longitude: number; opening_hours: string; distance_km: number;
};
export type Aisle = { id: number; name: string; position: number; product_count: number };
export type TrackedProduct = { product_id: number; name: string; brand: string; quantity: number; unit: Unit; price: number | null; observed_on: string | null; aisle_id: number | null };

/** `position` : position de l'utilisateur ; le serveur renvoie alors la distance et trie du plus proche au plus loin. */
export const useStores = (position?: { latitude: number; longitude: number } | null) =>
  useQuery({
    queryKey: position ? [...storesKey, position.latitude, position.longitude] : storesKey,
    queryFn: () => api<Store[]>("GET", "/stores", undefined, position ? { lat: String(position.latitude), lng: String(position.longitude) } : undefined),
    placeholderData: keepPreviousData,
  });
export const useAisles = (storeId: string | undefined) => useQuery({ queryKey: ["aisles", String(storeId)], queryFn: () => api<Aisle[]>("GET", `/stores/${storeId}/aisles`), enabled: !!storeId });
export const useTrackedProducts = (storeId: string | undefined) =>
  useQuery({ queryKey: ["store-products", String(storeId)], queryFn: () => api<TrackedProduct[]>("GET", `/stores/${storeId}/products`), enabled: !!storeId });

export const createStore = (d: StoreInput) => api<Store>("POST", "/stores", d);
export const updateStore = (id: number | string, d: StoreInput) => api<Store>("PUT", `/stores/${id}`, d);
/** Magasins connus des autres foyers, que ce foyer ne suit pas encore. */
export const useStoreDirectory = (q: string, enabled: boolean, position?: { latitude: number; longitude: number } | null) =>
  useQuery({
    queryKey: ["stores", "directory", q, position?.latitude ?? null, position?.longitude ?? null],
    queryFn: () => api<Store[]>("GET", "/stores/directory", undefined, { q, ...(position ? { lat: String(position.latitude), lng: String(position.longitude) } : {}) }),
    enabled,
  });
export const followStore = (id: number) => api<Store>("POST", `/stores/${id}/follow`);
/** Magasins d'alimentation autour de `position` que le foyer ne suit pas encore (base commune + OpenStreetMap). */
export const useNearbyStores = (position: { latitude: number; longitude: number } | null) =>
  useQuery({
    queryKey: ["stores", "nearby", position?.latitude ?? null, position?.longitude ?? null],
    queryFn: () => api<NearbyStore[]>("GET", "/stores/nearby", undefined, { lat: String(position!.latitude), lng: String(position!.longitude) }),
    enabled: !!position,
    staleTime: 10 * 60_000,
  });
/** Ajoute un magasin proche à « mes magasins » : suit celui déjà connu, ou le crée d'après OpenStreetMap. */
export const addNearbyStore = (s: NearbyStore, favorite = false) =>
  s.id !== null
    ? followStore(s.id)
    : createStore({ name: s.name, address: s.address, latitude: s.latitude, longitude: s.longitude, opening_hours: s.opening_hours, osm_id: s.osm_id, favorite, default_aisles: true });
export const deleteStore = (id: number | string) => api<void>("DELETE", `/stores/${id}`);
export const createAisle = (storeId: number | string, name: string) => api<Aisle>("POST", `/stores/${storeId}/aisles`, { name });
export const renameAisle = (id: number, name: string) => api<Aisle>("PUT", `/aisles/${id}`, { name });
export const deleteAisle = (id: number) => api<void>("DELETE", `/aisles/${id}`);
export const orderAisles = (storeId: number | string, ids: number[]) => api<Aisle[]>("PUT", `/stores/${storeId}/aisles/order`, { ids });
export const assignAisle = (storeId: number | string, productId: number, aisleId: number | null) =>
  api<{ product_id: number; aisle_id: number | null }>("PUT", `/stores/${storeId}/products/${productId}/aisle`, { aisle_id: aisleId });

export type OnlineItem = {
  barcode: string; name: string; brand: string; quantity: number | null; unit: Unit | null; nutri_score: Product["nutri_score"];
  image_url: string; source: string; known: boolean; product_id: number | null;
};
export const searchOnline = (q: string) => api<{ items: OnlineItem[] }>("GET", "/products/search-online", undefined, { q });
export const MIN_ONLINE_QUERY = 2;

export const lookupBarcode = (barcode: string) => api<Product>("GET", "/products/lookup", undefined, { barcode });
export const createProduct = (data: ProductInput) => api<Product>("POST", "/products", data);
export const updateProduct = (id: number | string, data: ProductInput) => api<Product>("PUT", `/products/${id}`, data);
export const deletePrice = (productId: number | string, priceId: number) => api<void>("DELETE", `/products/${productId}/prices/${priceId}`);
export const addPrice = (productId: number | string, data: { store_id: number; price: number; observed_on?: string }) =>
  api<PriceReading>("POST", `/products/${productId}/prices`, data);
