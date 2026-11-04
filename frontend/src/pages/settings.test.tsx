import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { routeUrl } from "@/components/GoButton";
import { stores } from "@/data/mock";
import { fakeServer, user } from "@/test/server";
import { renderApp } from "@/test/render";

function setup(extra: Parameters<typeof fakeServer>[0] = {}) {
  let me = user({ name: "Alex Martin" });
  let authed = true;
  return fakeServer({
    "GET /api/auth/status": { body: { initialized: true, open_signup: false } },
    "GET /api/me": () => (authed ? { body: me } : { status: 401, body: { detail: "Unauthorized" } }),
    "PATCH /api/me": ({ body }) => { me = { ...me, ...body }; return { body: me }; },
    "POST /api/me/password": { body: { detail: "ok" } },
    "POST /api/auth/logout": () => { authed = false; return { body: { detail: "ok" } }; },
    ...extra,
  });
}

describe("Réglages — profil", () => {
  it("affiche le profil et enregistre le nouveau nom", async () => {
    const s = setup();
    renderApp("/settings");
    const name = await screen.findByLabelText("Your name");
    expect(name).toHaveValue("Alex Martin");
    expect(screen.getByLabelText("Email")).toHaveAttribute("readonly");
    await userEvent.clear(name);
    await userEvent.type(name, "Alexandre");
    await userEvent.click(screen.getByRole("button", { name: "Save profile" }));
    await waitFor(() => expect(s.called("PATCH /api/me")[0].body).toEqual({ name: "Alexandre" }));
    expect(await screen.findByText("Profile saved")).toBeInTheDocument();
  });

  it("refuse un nom vide", async () => {
    const s = setup();
    renderApp("/settings");
    const name = await screen.findByLabelText("Your name");
    await userEvent.clear(name);
    await userEvent.click(screen.getByRole("button", { name: "Save profile" }));
    expect(await screen.findByText("Enter your name")).toBeInTheDocument();
    expect(s.called("PATCH /api/me")).toHaveLength(0);
  });

  it("enregistre la langue sur le serveur et traduit l'interface", async () => {
    const s = setup();
    renderApp("/settings");
    await userEvent.click(await screen.findByRole("radio", { name: "Français" }));
    await waitFor(() => expect(s.called("PATCH /api/me")[0].body).toEqual({ language: "fr" }));
    expect(await screen.findByRole("heading", { name: "Réglages" })).toBeInTheDocument();
    expect(localStorage.getItem("lang")).toBe("fr");
  });

  it("change le thème localement et le mémorise", async () => {
    const s = setup();
    renderApp("/settings");
    await userEvent.click(await screen.findByRole("radio", { name: "Dark" }));
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(localStorage.getItem("theme")).toBe("dark");
    await userEvent.click(screen.getByRole("radio", { name: "System" }));
    expect(document.documentElement.dataset.theme).toBeUndefined();
    expect(localStorage.getItem("theme")).toBeNull();
    expect(s.called("PATCH /api/me")).toHaveLength(0);
  });

  it("mémorise l'application d'itinéraire préférée", async () => {
    setup();
    renderApp("/settings");
    await userEvent.selectOptions(await screen.findByLabelText("Preferred route app"), "waze");
    expect(localStorage.getItem("pref.route")).toBe("waze");
  });
});

describe("Réglages — mot de passe", () => {
  const fill = async (current: string, next: string, confirm: string) => {
    await userEvent.type(await screen.findByLabelText("Current password"), current);
    await userEvent.type(screen.getByLabelText("New password"), next);
    await userEvent.type(screen.getByLabelText("Confirm new password"), confirm);
    await userEvent.click(screen.getByRole("button", { name: "Change password" }));
  };

  it("change le mot de passe puis vide les champs", async () => {
    const s = setup();
    renderApp("/settings");
    await fill("old-password-1", "another-long-pass-7", "another-long-pass-7");
    expect(await screen.findByText("Password updated")).toBeInTheDocument();
    expect(s.called("POST /api/me/password")[0].body).toEqual({ current: "old-password-1", new: "another-long-pass-7" });
    expect(screen.getByLabelText("Current password")).toHaveValue("");
  });

  it("refuse une confirmation différente sans appeler le serveur", async () => {
    const s = setup();
    renderApp("/settings");
    await fill("old-password-1", "another-long-pass-7", "different-pass-123");
    expect(await screen.findByText("The passwords don't match")).toBeInTheDocument();
    expect(s.called("POST /api/me/password")).toHaveLength(0);
  });

  it("exige 8 caractères au minimum", async () => {
    const s = setup();
    renderApp("/settings");
    await fill("old-password-1", "short", "short");
    expect(await screen.findByText("At least 8 characters")).toBeInTheDocument();
    expect(s.called("POST /api/me/password")).toHaveLength(0);
  });

  it("affiche l'erreur si le mot de passe actuel est faux", async () => {
    setup({ "POST /api/me/password": { status: 403, body: { detail: "Current password is incorrect." } } });
    renderApp("/settings");
    await fill("wrong", "another-long-pass-7", "another-long-pass-7");
    expect(await screen.findByRole("alert")).toHaveTextContent("Current password is incorrect.");
  });

  it("affiche le message du serveur pour un mot de passe trop courant", async () => {
    setup({ "POST /api/me/password": { status: 422, body: { detail: "This password is not strong enough. This password is too common." } } });
    renderApp("/settings");
    await fill("old-password-1", "password123", "password123");
    expect(await screen.findByRole("alert")).toHaveTextContent("too common");
  });
});

describe("Réglages — déconnexion", () => {
  it("ferme la session et renvoie vers la connexion", async () => {
    const s = setup();
    renderApp("/settings");
    await userEvent.click(await screen.findByRole("button", { name: "Sign out" }));
    expect(await screen.findByRole("heading", { name: "Welcome back" })).toBeInTheDocument();
    expect(s.called("POST /api/auth/logout")).toHaveLength(1);
  });

  it("ne garde pas la page quittée dans l'adresse de connexion après une déconnexion volontaire", async () => {
    setup();
    renderApp("/settings");
    await userEvent.click(await screen.findByRole("button", { name: "Sign out" }));
    await screen.findByRole("heading", { name: "Welcome back" });
    expect(screen.getByTestId("location")).toHaveTextContent(/^\/login$/);
  });
});

describe("routeUrl — application d'itinéraire", () => {
  const store = stores[0];
  const q = encodeURIComponent(store.address);

  it("choisit Waze, Google Maps ou Apple Plans selon la préférence", () => {
    localStorage.setItem("pref.route", "waze");
    expect(routeUrl(store)).toBe(`https://waze.com/ul?q=${q}&navigate=yes`);
    localStorage.setItem("pref.route", "google");
    expect(routeUrl(store)).toBe(`https://www.google.com/maps/dir/?api=1&destination=${q}`);
    localStorage.setItem("pref.route", "apple");
    expect(routeUrl(store)).toBe(`https://maps.apple.com/?daddr=${q}`);
  });

  it("laisse le système choisir par défaut : geo: sur Android, maps:// sur iPhone, Google Maps ailleurs", () => {
    const ua = (v: string) => Object.defineProperty(navigator, "userAgent", { value: v, configurable: true });
    ua("Mozilla/5.0 (Linux; Android 14)");
    expect(routeUrl(store)).toBe(`geo:0,0?q=${q}`);
    ua("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)");
    expect(routeUrl(store)).toBe(`maps://?daddr=${q}`);
    ua("Mozilla/5.0 (Windows NT 10.0; Win64; x64)");
    expect(routeUrl(store)).toBe(`https://www.google.com/maps/dir/?api=1&destination=${q}`);
  });
});
