import { vi } from "vitest";

/** Faux serveur d'API pour les tests : enregistre les appels et répond selon des routes `"METHOD /chemin"`. */
export type Reply = { status?: number; body?: unknown };
export type Handler = Reply | ((req: { body: any; query: URLSearchParams; headers: Headers }) => Reply);
export type Call = { method: string; path: string; body: any; headers: Headers };

export function fakeServer(routes: Record<string, Handler>) {
  const calls: Call[] = [];
  const table = { ...routes };

  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), "http://localhost");
    const method = (init?.method ?? "GET").toUpperCase();
    const key = `${method} ${url.pathname}`;
    const headers = new Headers(init?.headers);
    const body = init?.body instanceof FormData ? init.body : init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ method, path: url.pathname + url.search, body, headers });
    if (key === "GET /api/auth/csrf" && !table[key]) {
      document.cookie = "csrftoken=testtoken; path=/";
      return new Response(JSON.stringify({ detail: "ok" }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    const h = table[key];
    if (!h) return new Response(JSON.stringify({ detail: `No fake route for ${key}` }), { status: 599 });
    // Une route peut répondre plus tard (promesse) : on attend sa réponse, comme un vrai serveur.
    const reply = await (typeof h === "function" ? h({ body, query: url.searchParams, headers }) : h);
    const status = reply.status ?? 200;
    if (status === 204) return new Response(null, { status });
    return new Response(JSON.stringify(reply.body ?? {}), { status, headers: { "Content-Type": "application/json" } });
  });
  vi.stubGlobal("fetch", fetchMock);

  return {
    calls,
    /** Remplace ou ajoute une route en cours de test. */
    set(key: string, h: Handler) {
      table[key] = h;
    },
    /** Appels d'un certain type, ex. `server.called("POST /api/auth/login")`. */
    called(key: string) {
      const [method, path] = key.split(" ");
      return calls.filter((c) => c.method === method && c.path.split("?")[0] === path);
    },
  };
}

export const user = (over: Record<string, unknown> = {}) => ({
  id: 1, email: "alex@example.com", name: "Alex", role: "admin", language: "en", household_id: 1, household_onboarded: true, ...over,
});

/** Serveur d'un utilisateur connecté (admin par défaut) : sessions + routes supplémentaires. */
export function signedInServer(extra: Record<string, Handler> = {}, me = user()) {
  return fakeServer({
    "GET /api/auth/status": { body: { initialized: true, open_signup: false } },
    "GET /api/me": { body: me },
    ...extra,
  });
}

export const product = (over: Record<string, unknown> = {}) => ({
  id: 1, barcode: "3250390000012", name: "Semi-skimmed milk", brand: "Marque Verte", quantity: 1, unit: "L",
  kcal: 46, fat: 1.6, sugars: 4.8, protein: 3.2, salt: 0.1, nutri_score: "B", allergens: ["Milk"], image_url: "",
  source: "openfoodfacts", confidence: 0.94, prices_by_store: [], cheapest_store_id: null, ...over,
});

export const storePrice = (over: Record<string, unknown> = {}) => ({
  store_id: 1, store_name: "Marché du Centre", price: 1.15, unit_price: 1.15, unit_label: "/L", observed_on: "2026-10-30", trend_pct: 9.5, trend_dir: "up", ...over,
});

export const store = (over: Record<string, unknown> = {}) => ({
  id: 1, name: "Marché du Centre", address: "12 place de la Mairie, Lyon", latitude: null, longitude: null, opening_hours: "", favorite: false, distance_km: null, ...over,
});
