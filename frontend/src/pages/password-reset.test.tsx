import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { fakeServer, signedInServer, user } from "@/test/server";
import { renderApp } from "@/test/render";

const anonymous = { status: 401, body: { detail: "Unauthorized" } };
const status = (email: boolean) => ({ body: { initialized: true, open_signup: false, password_reset_email: email } });
const visitor = (emailEnabled: boolean, extra: Parameters<typeof fakeServer>[0] = {}) =>
  fakeServer({ "GET /api/auth/status": status(emailEnabled), "GET /api/me": anonymous, ...extra });

describe("Mot de passe oublié", () => {
  it("la page de connexion y mène", async () => {
    visitor(true);
    renderApp("/login");
    expect(await screen.findByRole("link", { name: "Forgot your password?" })).toHaveAttribute("href", "/forgot-password");
  });

  it("avec un envoi d'e-mail disponible : demande un lien et répond sans révéler si le compte existe", async () => {
    const s = visitor(true, { "POST /api/auth/password-reset/request": { status: 202, body: { detail: "ok" } } });
    renderApp("/forgot-password");
    await userEvent.type(await screen.findByLabelText("Email"), "sam@example.com");
    await userEvent.click(screen.getByRole("button", { name: "Send me a link" }));
    const confirmation = await screen.findByText(/If an account exists for this address, we've sent a link/);
    expect(confirmation).toHaveAttribute("role", "status"); // annoncé aux lecteurs d'écran
    expect(s.called("POST /api/auth/password-reset/request")[0].body).toEqual({ email: "sam@example.com" });
  });

  it("valide l'adresse avant d'appeler le serveur", async () => {
    const s = visitor(true);
    renderApp("/forgot-password");
    await userEvent.type(await screen.findByLabelText("Email"), "nope");
    await userEvent.click(screen.getByRole("button", { name: "Send me a link" }));
    expect(await screen.findByText("Enter a valid email address")).toBeInTheDocument();
    expect(s.called("POST /api/auth/password-reset/request")).toHaveLength(0);
  });

  it("sans envoi d'e-mail : explique de demander un lien à l'admin du foyer", async () => {
    const s = visitor(false);
    renderApp("/forgot-password");
    expect(await screen.findByText(/Ask your household admin for a reset link/)).toBeInTheDocument();
    expect(screen.queryByLabelText("Email")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to sign in" })).toHaveAttribute("href", "/login");
    expect(s.called("POST /api/auth/password-reset/request")).toHaveLength(0);
  });
});

describe("Réinitialisation avec un lien", () => {
  const valid = { "GET /api/auth/password-reset": { body: { email: "sam@example.com" } } };

  it("vérifie le lien, affiche l'e-mail et enregistre le nouveau mot de passe", async () => {
    const s = visitor(false, { ...valid, "POST /api/auth/password-reset/confirm": { body: { detail: "ok" } } });
    renderApp("/reset-password?token=TOK1");
    expect(await screen.findByRole("heading", { name: "Choose a new password" })).toBeInTheDocument();
    expect(screen.getByLabelText("Email")).toHaveValue("sam@example.com");
    expect(screen.getByLabelText("Email")).toHaveAttribute("readonly");
    await userEvent.type(screen.getByLabelText("New password"), "brand-new-passphrase-31");
    await userEvent.type(screen.getByLabelText("Confirm new password"), "brand-new-passphrase-31");
    await userEvent.click(screen.getByRole("button", { name: "Save new password" }));
    expect(await screen.findByRole("heading", { name: "Password updated" })).toBeInTheDocument();
    expect(s.called("POST /api/auth/password-reset/confirm")[0].body).toEqual({ token: "TOK1", password: "brand-new-passphrase-31" });
    await userEvent.click(screen.getByRole("link", { name: "Sign in" }));
    expect(await screen.findByRole("heading", { name: "Welcome back" })).toBeInTheDocument();
  });

  it("refuse un lien invalide ou expiré", async () => {
    visitor(false, { "GET /api/auth/password-reset": { status: 404, body: { detail: "This reset link is invalid or has expired." } } });
    renderApp("/reset-password?token=BAD");
    expect(await screen.findByRole("alert")).toHaveTextContent("This reset link is invalid or has expired.");
    expect(screen.queryByLabelText("New password")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to sign in" })).toBeInTheDocument();
  });

  it("refuse une adresse sans jeton", async () => {
    visitor(false);
    renderApp("/reset-password");
    expect(await screen.findByRole("alert")).toHaveTextContent("This reset link is invalid or has expired.");
  });

  it("vérifie longueur et confirmation avant d'appeler le serveur", async () => {
    const s = visitor(false, valid);
    renderApp("/reset-password?token=TOK1");
    await userEvent.type(await screen.findByLabelText("New password"), "short");
    await userEvent.type(screen.getByLabelText("Confirm new password"), "short");
    await userEvent.click(screen.getByRole("button", { name: "Save new password" }));
    expect(await screen.findByText("At least 8 characters")).toBeInTheDocument();
    await userEvent.clear(screen.getByLabelText("New password"));
    await userEvent.type(screen.getByLabelText("New password"), "long-enough-pass-1");
    await userEvent.click(screen.getByRole("button", { name: "Save new password" }));
    expect(await screen.findByText("The passwords don't match")).toBeInTheDocument();
    expect(s.called("POST /api/auth/password-reset/confirm")).toHaveLength(0);
  });

  it("affiche le message du serveur pour un mot de passe trop courant, sans perdre le lien", async () => {
    visitor(false, { ...valid, "POST /api/auth/password-reset/confirm": { status: 422, body: { detail: "This password is not strong enough.", errors: ["This password is too common."] } } });
    renderApp("/reset-password?token=TOK1");
    await userEvent.type(await screen.findByLabelText("New password"), "password123");
    await userEvent.type(screen.getByLabelText("Confirm new password"), "password123");
    await userEvent.click(screen.getByRole("button", { name: "Save new password" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("This password is not strong enough.");
    expect(alert).toHaveTextContent("This password is too common.");
    expect(screen.getByLabelText("New password")).toBeInTheDocument(); // on peut corriger
  });

  it("si le lien expire pendant la saisie, affiche l'erreur du serveur", async () => {
    visitor(false, { ...valid, "POST /api/auth/password-reset/confirm": { status: 404, body: { detail: "This reset link is invalid or has expired." } } });
    renderApp("/reset-password?token=TOK1");
    await userEvent.type(await screen.findByLabelText("New password"), "brand-new-passphrase-31");
    await userEvent.type(screen.getByLabelText("Confirm new password"), "brand-new-passphrase-31");
    await userEvent.click(screen.getByRole("button", { name: "Save new password" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("This reset link is invalid or has expired.");
  });
});

describe("Réinitialisation par l'admin (page Foyer)", () => {
  const members = [
    { id: 1, name: "Alex Martin", email: "alex@example.com", role: "admin", is_you: true },
    { id: 2, name: "Sam Martin", email: "sam@example.com", role: "member", is_you: false },
  ];
  const household = { id: 1, name: "The Martins", people_count: 3, onboarded: true };
  const base = (extra: Parameters<typeof signedInServer>[0] = {}, me = user()) =>
    signedInServer({ "GET /api/household": { body: household }, "GET /api/household/members": { body: members }, "GET /api/household/invitations": { body: [] }, ...extra }, me);

  it("génère un lien à transmettre, affiché une seule fois", async () => {
    Object.defineProperty(navigator, "clipboard", { value: { writeText: vi.fn().mockResolvedValue(undefined) }, configurable: true });
    const s = base({ "POST /api/household/members/2/password-reset": { status: 201, body: { token: "RST-9", expires_at: "2026-11-05T10:00:00Z" } } });
    renderApp("/settings/household");
    await userEvent.click(await screen.findByRole("button", { name: "Reset password for Sam Martin" }));
    const dialog = await screen.findByRole("dialog", { name: "Reset password for Sam Martin" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Create reset link" }));
    expect(await within(dialog).findByDisplayValue(/\/reset-password\?token=RST-9$/)).toBeInTheDocument();
    expect(within(dialog).getByText(/shown only once/)).toBeInTheDocument();
    expect(s.called("POST /api/household/members/2/password-reset")).toHaveLength(1);
  });

  it("n'offre pas ce bouton pour soi-même ni à un simple membre", async () => {
    base();
    renderApp("/settings/household");
    await screen.findByText("Sam Martin");
    expect(screen.queryByRole("button", { name: "Reset password for Alex Martin" })).not.toBeInTheDocument();
  });

  it("est absent pour un membre non admin", async () => {
    base({}, user({ id: 2, name: "Sam Martin", role: "member" }));
    renderApp("/settings/household");
    await screen.findByText("Alex Martin");
    await waitFor(() => expect(screen.queryByRole("button", { name: /Reset password for/ })).not.toBeInTheDocument());
  });

  it("affiche l'erreur du serveur", async () => {
    base({ "POST /api/household/members/2/password-reset": { status: 404, body: { detail: "Member not found." } } });
    renderApp("/settings/household");
    await userEvent.click(await screen.findByRole("button", { name: "Reset password for Sam Martin" }));
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Create reset link" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Member not found.");
  });
});
