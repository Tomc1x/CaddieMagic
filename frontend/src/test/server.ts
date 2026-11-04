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
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ method, path: url.pathname + url.search, body, headers });
    if (key === "GET /api/auth/csrf" && !table[key]) {
      document.cookie = "csrftoken=testtoken; path=/";
      return new Response(JSON.stringify({ detail: "ok" }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    const h = table[key];
    if (!h) return new Response(JSON.stringify({ detail: `No fake route for ${key}` }), { status: 599 });
    const reply = typeof h === "function" ? h({ body, query: url.searchParams, headers }) : h;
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
