import { describe, expect, it } from "vitest";
import { ApiError, api } from "@/lib/api";
import { fakeServer } from "@/test/server";

const fail = (p: Promise<unknown>) => p.then(() => { throw new Error("la requête aurait dû échouer"); }, (e: unknown) => e as ApiError);

describe("api()", () => {
  it("lit une réponse JSON en GET sans en-tête CSRF", async () => {
    const s = fakeServer({ "GET /api/health": { body: { status: "ok" } } });
    await expect(api("GET", "/health")).resolves.toEqual({ status: "ok" });
    expect(s.calls).toHaveLength(1);
    expect(s.calls[0].headers.get("X-CSRFToken")).toBeNull();
  });

  it("va chercher le cookie CSRF avant une écriture, puis l'envoie dans l'en-tête", async () => {
    const s = fakeServer({ "POST /api/auth/login": { body: { id: 1 } } });
    await api("POST", "/auth/login", { email: "a@b.c", password: "x" });
    expect(s.calls.map((c) => `${c.method} ${c.path}`)).toEqual(["GET /api/auth/csrf", "POST /api/auth/login"]);
    expect(s.calls[1].headers.get("X-CSRFToken")).toBe("testtoken");
    expect(s.calls[1].headers.get("Content-Type")).toBe("application/json");
    expect(s.calls[1].body).toEqual({ email: "a@b.c", password: "x" });
  });

  it("ne redemande pas le CSRF si le cookie existe déjà", async () => {
    document.cookie = "csrftoken=abc; path=/";
    const s = fakeServer({ "PUT /api/household": { body: {} } });
    await api("PUT", "/household", { name: "X" });
    expect(s.calls).toHaveLength(1);
    expect(s.calls[0].headers.get("X-CSRFToken")).toBe("abc");
  });

  it("renvoie undefined pour un 204", async () => {
    document.cookie = "csrftoken=abc; path=/";
    fakeServer({ "DELETE /api/household/members/2": { status: 204 } });
    await expect(api("DELETE", "/household/members/2")).resolves.toBeUndefined();
  });

  it("transforme une erreur Ninja en ApiError avec le statut et le message", async () => {
    fakeServer({ "GET /api/me": { status: 401, body: { detail: "Unauthorized" } } });
    const err = await fail(api("GET", "/me"));
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 401, message: "Unauthorized" });
  });

  it("résume une erreur de validation 422 (liste) en un message lisible", async () => {
    fakeServer({ "GET /api/auth/invitation": { status: 422, body: { detail: [{ loc: ["query", "token"], msg: "Field required" }] } } });
    const err = await fail(api("GET", "/auth/invitation"));
    expect(err.status).toBe(422);
    expect(err.message).toContain("token");
  });

  it("signale une panne réseau avec le statut 0", async () => {
    const { vi } = await import("vitest");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    const err = await fail(api("GET", "/health"));
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(0);
  });

  it("signale aussi une panne réseau survenue pendant la récupération du jeton CSRF", async () => {
    const { vi } = await import("vitest");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    const err = await fail(api("POST", "/auth/login", { email: "a@b.c", password: "x" }));
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(0);
  });

  it("envoie la langue de l'interface pour que le serveur localise ses messages", async () => {
    const s = fakeServer({ "GET /api/health": { body: {} } });
    await api("GET", "/health");
    expect(s.calls[0].headers.get("Accept-Language")).toBe("en");
    const i18n = (await import("@/i18n")).default;
    await i18n.changeLanguage("fr");
    await api("GET", "/health");
    expect(s.calls[1].headers.get("Accept-Language")).toBe("fr");
  });

  it("conserve la liste de détails d'une erreur (champ errors)", async () => {
    fakeServer({ "POST /api/auth/signup": { status: 422, body: { detail: "This password is not strong enough.", errors: ["Too common.", "Too short."] } } });
    document.cookie = "csrftoken=abc; path=/";
    const err = await fail(api("POST", "/auth/signup", {}));
    expect(err.message).toBe("This password is not strong enough.");
    expect(err.errors).toEqual(["Too common.", "Too short."]);
  });

  it("a une liste de détails vide quand le serveur n'en donne pas", async () => {
    fakeServer({ "GET /api/me": { status: 401, body: { detail: "Unauthorized" } } });
    const err = await fail(api("GET", "/me"));
    expect(err.errors).toEqual([]);
  });

  it("encode les paramètres de requête", async () => {
    const s = fakeServer({ "GET /api/auth/invitation": { body: {} } });
    await api("GET", "/auth/invitation", undefined, { token: "a b&c" });
    expect(s.calls[0].path).toBe("/api/auth/invitation?token=a+b%26c");
  });
});
