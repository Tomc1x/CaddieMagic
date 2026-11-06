/** Client HTTP de l'API Django : session par cookie + jeton CSRF (même origine, via le proxy). */

export class ApiError extends Error {
  readonly status: number;
  /** Détails supplémentaires du serveur (ex. règles de mot de passe), déjà localisés selon Accept-Language. */
  readonly errors: string[];
  constructor(status: number, message: string, errors: string[] = []) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.errors = errors;
  }
}

import i18n from "@/i18n";

const BASE = "/api";

function readCookie(name: string): string | undefined {
  const m = document.cookie.split("; ").find((c) => c.startsWith(name + "="));
  return m ? decodeURIComponent(m.slice(name.length + 1)) : undefined;
}

async function csrfToken(): Promise<string | undefined> {
  let t = readCookie("csrftoken");
  if (!t) {
    try {
      await fetch(`${BASE}/auth/csrf`, { credentials: "same-origin" });
    } catch {
      throw new ApiError(0, "Network error. Check your connection.");
    }
    t = readCookie("csrftoken");
  }
  return t;
}

/** Extrait un message lisible d'une erreur Ninja : `{detail: "…"}` ou `{detail: [{loc, msg}]}`. */
function messageOf(payload: unknown, status: number): string {
  const d = (payload as { detail?: unknown } | null)?.detail;
  if (typeof d === "string") return d;
  if (Array.isArray(d) && d.length) {
    return d.map((e: { loc?: unknown[]; msg?: string }) => `${(e.loc ?? []).slice(1).join(".") || "request"}: ${e.msg ?? "invalid"}`).join(" · ");
  }
  return `Request failed (${status})`;
}

export async function api<T = unknown>(method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", path: string, body?: unknown, query?: Record<string, string>): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json", "Accept-Language": i18n.language.startsWith("fr") ? "fr" : "en" };
  if (method !== "GET") {
    const token = await csrfToken();
    if (token) headers["X-CSRFToken"] = token;
  }
  const isForm = body instanceof FormData; // le navigateur fixe lui-même l'en-tête multipart
  if (body !== undefined && !isForm) headers["Content-Type"] = "application/json";
  const qs = query ? "?" + new URLSearchParams(query).toString() : "";

  let res: Response;
  try {
    res = await fetch(`${BASE}${path}${qs}`, { method, headers, credentials: "same-origin", body: isForm ? body : body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new ApiError(0, "Network error. Check your connection.");
  }
  if (res.status === 204) return undefined as T;
  let payload: unknown = null;
  try {
    payload = await res.json();
  } catch {
    /* corps vide ou non JSON */
  }
  if (!res.ok) {
    const extra = (payload as { errors?: unknown } | null)?.errors;
    throw new ApiError(res.status, messageOf(payload, res.status), Array.isArray(extra) ? extra.filter((e): e is string => typeof e === "string") : []);
  }
  return payload as T;
}
