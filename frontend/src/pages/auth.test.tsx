import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { fakeServer, user } from "@/test/server";
import { renderApp } from "@/test/render";

const anonymous = { status: 401, body: { detail: "Unauthorized" } };
const initialized = { body: { initialized: true, open_signup: false } };
const PWD = "correct-horse-battery-9";

describe("Connexion", () => {
  const setup = (extra: Parameters<typeof fakeServer>[0] = {}) =>
    fakeServer({ "GET /api/auth/status": initialized, "GET /api/me": anonymous, ...extra });

  it("envoie l'e-mail et le mot de passe puis ouvre l'application", async () => {
    const s = setup({ "POST /api/auth/login": { body: user() } });
    renderApp("/login");
    await userEvent.type(await screen.findByLabelText("Email"), "alex@example.com");
    await userEvent.type(screen.getByLabelText("Password"), PWD);
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("heading", { name: /Hello, Alex/ })).toBeInTheDocument();
    expect(s.called("POST /api/auth/login")[0].body).toEqual({ email: "alex@example.com", password: PWD });
  });

  it("revient à la page demandée avant la connexion (?next=)", async () => {
    setup({ "POST /api/auth/login": { body: user() } });
    renderApp("/stock");
    await userEvent.type(await screen.findByLabelText("Email"), "alex@example.com");
    await userEvent.type(screen.getByLabelText("Password"), PWD);
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("heading", { name: "Stock" })).toBeInTheDocument();
  });

  it("ignore un paramètre next qui pointe vers un autre site", async () => {
    setup({ "POST /api/auth/login": { body: user() } });
    renderApp("/login?next=//evil.example.com");
    await userEvent.type(await screen.findByLabelText("Email"), "alex@example.com");
    await userEvent.type(screen.getByLabelText("Password"), PWD);
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("heading", { name: /Hello, Alex/ })).toBeInTheDocument();
  });

  it("affiche l'erreur du serveur si le mot de passe est faux", async () => {
    setup({ "POST /api/auth/login": { status: 401, body: { detail: "Incorrect email or password." } } });
    renderApp("/login");
    await userEvent.type(await screen.findByLabelText("Email"), "alex@example.com");
    await userEvent.type(screen.getByLabelText("Password"), "wrong");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Incorrect email or password.");
    expect(screen.getByRole("heading", { name: "Welcome back" })).toBeInTheDocument();
  });

  it("explique le blocage après trop d'essais", async () => {
    setup({ "POST /api/auth/login": { status: 429, body: { detail: "Too many attempts. Try again in a few minutes." } } });
    renderApp("/login");
    await userEvent.type(await screen.findByLabelText("Email"), "alex@example.com");
    await userEvent.type(screen.getByLabelText("Password"), PWD);
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Too many attempts");
  });

  it("refuse un e-mail invalide sans appeler le serveur", async () => {
    const s = setup();
    renderApp("/login");
    await userEvent.type(await screen.findByLabelText("Email"), "pas-un-email");
    await userEvent.type(screen.getByLabelText("Password"), PWD);
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByText("Enter a valid email address")).toBeInTheDocument();
    expect(s.called("POST /api/auth/login")).toHaveLength(0);
  });

  it("empêche le double envoi pendant la requête", async () => {
    let release: (v: unknown) => void = () => {};
    const s = setup({ "POST /api/auth/login": () => new Promise((r) => (release = r)) as never });
    renderApp("/login");
    await userEvent.type(await screen.findByLabelText("Email"), "alex@example.com");
    await userEvent.type(screen.getByLabelText("Password"), PWD);
    const btn = screen.getByRole("button", { name: "Sign in" });
    await userEvent.click(btn);
    await waitFor(() => expect(btn).toBeDisabled());
    await userEvent.click(btn);
    expect(s.called("POST /api/auth/login")).toHaveLength(1);
    release({ status: 401, body: { detail: "x" } });
  });

  it("permet de passer l'interface en français", async () => {
    setup();
    renderApp("/login");
    await userEvent.click(await screen.findByRole("radio", { name: "FR" }));
    expect(await screen.findByRole("heading", { name: "Bon retour" })).toBeInTheDocument();
  });

  it("signale une panne réseau sans vider les champs", async () => {
    setup();
    const { vi } = await import("vitest");
    renderApp("/login");
    const email = await screen.findByLabelText("Email");
    await userEvent.type(email, "alex@example.com");
    await userEvent.type(screen.getByLabelText("Password"), PWD);
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Network error");
    expect(email).toHaveValue("alex@example.com");
  });
});

describe("Inscription", () => {
  it("amorce l'instance : crée le foyer, puis envoie vers l'onboarding", async () => {
    const s = fakeServer({
      "GET /api/auth/status": { body: { initialized: false, open_signup: false } },
      "GET /api/me": anonymous,
      "POST /api/auth/signup": { status: 201, body: user({ household_onboarded: false }) },
      "GET /api/household": { body: { id: 1, name: "My household", people_count: 1, onboarded: false } },
    });
    renderApp("/");
    expect(await screen.findByRole("heading", { name: "Set up your household" })).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Your name"), "Alex");
    await userEvent.type(screen.getByLabelText("Email"), "alex@example.com");
    await userEvent.type(screen.getByLabelText("Password"), PWD);
    await userEvent.click(screen.getByRole("button", { name: "Create household" }));
    expect(await screen.findByRole("heading", { name: "Tell us about your household" })).toBeInTheDocument();
    expect(s.called("POST /api/auth/signup")[0].body).toMatchObject({ name: "Alex", email: "alex@example.com", password: PWD, language: "en" });
    expect(s.called("POST /api/auth/signup")[0].body.invite_token).toBeUndefined();
  });

  it("pré-remplit et verrouille l'e-mail d'une invitation valide", async () => {
    const s = fakeServer({
      "GET /api/auth/status": initializedClosed(),
      "GET /api/me": anonymous,
      "GET /api/auth/invitation": { body: { email: "sam@example.com", role: "member", household_name: "The Martins" } },
      "POST /api/auth/signup": { status: 201, body: user({ id: 2, name: "Sam", email: "sam@example.com", role: "member" }) },
    });
    renderApp("/signup?invite=TOKEN123");
    expect(await screen.findByRole("heading", { name: "Join The Martins" })).toBeInTheDocument();
    const email = screen.getByLabelText("Email");
    expect(email).toHaveValue("sam@example.com");
    expect(email).toHaveAttribute("readonly");
    await userEvent.type(screen.getByLabelText("Your name"), "Sam");
    await userEvent.type(screen.getByLabelText("Password"), PWD);
    await userEvent.click(screen.getByRole("button", { name: "Join" }));
    expect(await screen.findByRole("heading", { name: /Hello, Sam/ })).toBeInTheDocument();
    expect(s.called("POST /api/auth/signup")[0].body).toMatchObject({ email: "sam@example.com", invite_token: "TOKEN123" });
    expect(s.called("GET /api/auth/invitation")[0].path).toContain("token=TOKEN123");
  });

  it("refuse une invitation invalide ou expirée", async () => {
    fakeServer({
      "GET /api/auth/status": initializedClosed(),
      "GET /api/me": anonymous,
      "GET /api/auth/invitation": { status: 404, body: { detail: "This invitation is invalid or has expired." } },
    });
    renderApp("/signup?invite=BAD");
    expect(await screen.findByRole("alert")).toHaveTextContent("This invitation is invalid or has expired.");
    expect(screen.queryByLabelText("Password")).not.toBeInTheDocument();
  });

  it("explique que l'inscription est sur invitation quand l'instance est fermée", async () => {
    fakeServer({ "GET /api/auth/status": initializedClosed(), "GET /api/me": anonymous });
    renderApp("/signup");
    expect(await screen.findByText(/by invitation only/i)).toBeInTheDocument();
    expect(screen.queryByLabelText("Password")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/login");
  });

  it("traduit la phrase fixe de l'erreur et garde les détails du serveur tels quels", async () => {
    fakeServer({
      "GET /api/auth/status": { body: { initialized: false, open_signup: false } },
      "GET /api/me": anonymous,
      "POST /api/auth/signup": { status: 422, body: { detail: "This password is not strong enough.", errors: ["Ce mot de passe est trop courant."] } },
    });
    renderApp("/signup");
    await userEvent.click(await screen.findByRole("radio", { name: "FR" }));
    await userEvent.type(await screen.findByLabelText("Votre nom"), "Alex");
    await userEvent.type(screen.getByLabelText("E-mail"), "alex@example.com");
    await userEvent.type(screen.getByLabelText("Mot de passe"), "password123");
    await userEvent.click(screen.getByRole("button", { name: "Créer le foyer" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Ce mot de passe n'est pas assez solide.");
    expect(alert).toHaveTextContent("Ce mot de passe est trop courant.");
    expect(alert).not.toHaveTextContent("This password");
  });

  it("affiche le formulaire quand l'inscription ouverte est activée", async () => {
    fakeServer({ "GET /api/auth/status": { body: { initialized: true, open_signup: true } }, "GET /api/me": anonymous });
    renderApp("/signup");
    expect(await screen.findByRole("heading", { name: "Create your account" })).toBeInTheDocument();
    expect(screen.getByLabelText("Password")).toBeInTheDocument();
  });

  it("refuse un mot de passe trop court avant d'appeler le serveur", async () => {
    const s = fakeServer({ "GET /api/auth/status": { body: { initialized: false, open_signup: false } }, "GET /api/me": anonymous });
    renderApp("/signup");
    await userEvent.type(await screen.findByLabelText("Your name"), "Alex");
    await userEvent.type(screen.getByLabelText("Email"), "alex@example.com");
    await userEvent.type(screen.getByLabelText("Password"), "short");
    await userEvent.click(screen.getByRole("button", { name: "Create household" }));
    expect(await screen.findByText("At least 8 characters")).toHaveClass("text-up");
    expect(s.called("POST /api/auth/signup")).toHaveLength(0);
  });

  it("affiche le message du serveur pour un mot de passe refusé ou un e-mail déjà pris", async () => {
    const s = fakeServer({
      "GET /api/auth/status": { body: { initialized: false, open_signup: false } },
      "GET /api/me": anonymous,
      "POST /api/auth/signup": { status: 422, body: { detail: "This password is not strong enough.", errors: ["This password is too common."] } },
    });
    renderApp("/signup");
    await userEvent.type(await screen.findByLabelText("Your name"), "Alex");
    await userEvent.type(screen.getByLabelText("Email"), "alex@example.com");
    await userEvent.type(screen.getByLabelText("Password"), "password123");
    await userEvent.click(screen.getByRole("button", { name: "Create household" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("This password is not strong enough.");
    expect(alert).toHaveTextContent("This password is too common.");
    s.set("POST /api/auth/signup", { status: 409, body: { detail: "An account already exists for this email." } });
    await userEvent.click(screen.getByRole("button", { name: "Create household" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("already exists"));
  });
});

function initializedClosed() {
  return { body: { initialized: true, open_signup: false } };
}
