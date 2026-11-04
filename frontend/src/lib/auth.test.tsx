import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { fakeServer, user } from "@/test/server";
import { renderApp } from "@/test/render";

const initialized = { body: { initialized: true, open_signup: false } };
const anonymous = { status: 401, body: { detail: "Unauthorized" } };

describe("gardes de routes", () => {
  it("affiche un état de chargement tant que la session n'est pas connue", async () => {
    fakeServer({ "GET /api/auth/status": () => new Promise(() => {}) as never, "GET /api/me": anonymous });
    renderApp("/stock");
    expect(await screen.findByRole("status", { name: /loading/i })).toBeInTheDocument();
  });

  it("renvoie un visiteur anonyme vers la connexion", async () => {
    fakeServer({ "GET /api/auth/status": initialized, "GET /api/me": anonymous });
    renderApp("/stock");
    expect(await screen.findByRole("heading", { name: "Welcome back" })).toBeInTheDocument();
  });

  it("propose de créer le foyer quand l'instance n'est pas encore initialisée", async () => {
    fakeServer({ "GET /api/auth/status": { body: { initialized: false, open_signup: false } }, "GET /api/me": anonymous });
    renderApp("/");
    expect(await screen.findByRole("heading", { name: "Set up your household" })).toBeInTheDocument();
  });

  it("envoie un admin dont le foyer n'est pas configuré vers l'onboarding", async () => {
    fakeServer({ "GET /api/auth/status": initialized, "GET /api/me": { body: user({ household_onboarded: false }) }, "GET /api/household": { body: { id: 1, name: "My household", people_count: 1, onboarded: false } } });
    renderApp("/");
    expect(await screen.findByRole("heading", { name: "Tell us about your household" })).toBeInTheDocument();
  });

  it("ne force pas l'onboarding à un simple membre", async () => {
    fakeServer({ "GET /api/auth/status": initialized, "GET /api/me": { body: user({ role: "member", name: "Sam", household_onboarded: false }) } });
    renderApp("/");
    expect(await screen.findByRole("heading", { name: /Hello, Sam/ })).toBeInTheDocument();
  });

  it("salue l'utilisateur par son prénom", async () => {
    fakeServer({ "GET /api/auth/status": initialized, "GET /api/me": { body: user({ name: "Alex Martin" }) } });
    renderApp("/");
    const h = await screen.findByRole("heading", { name: "Hello, Alex" }); // nom exact : prénom seul
    expect(h).not.toHaveTextContent("Martin");
  });

  it("redirige un utilisateur connecté qui ouvre /login vers l'accueil", async () => {
    fakeServer({ "GET /api/auth/status": initialized, "GET /api/me": { body: user() } });
    renderApp("/login");
    expect(await screen.findByRole("heading", { name: /Hello, Alex/ })).toBeInTheDocument();
  });
});
