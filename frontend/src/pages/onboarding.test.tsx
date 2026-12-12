import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { fakeServer, user } from "@/test/server";
import { renderApp } from "@/test/render";

const household = (over = {}) => ({ id: 1, name: "My household", people_count: 1, onboarded: false, ...over });
const base = (extra: Parameters<typeof fakeServer>[0] = {}, u = user({ household_onboarded: false })) =>
  fakeServer({
    "GET /api/auth/status": { body: { initialized: true, open_signup: false } },
    "GET /api/me": { body: u },
    "GET /api/household": { body: household() },
    "PUT /api/household": ({ body }) => ({ body: household(body) }),
    "POST /api/household/onboarded": { body: household({ onboarded: true }) },
    "GET /api/utensils": { body: [{ id: 1, name: "Oven", owned: false }, { id: 2, name: "Wok", owned: false }] },
    "GET /api/stores": { body: [] },
    ...extra,
  });

/** Du foyer jusqu'aux invitations, en passant les étapes ustensiles et magasin. */
async function toInvite() {
  await screen.findByLabelText("Household name");
  await userEvent.click(screen.getByRole("button", { name: "Continue" }));
  await userEvent.click(await screen.findByRole("button", { name: "Continue" }));
  await screen.findByRole("heading", { name: "Where do you shop?" });
  await userEvent.click(screen.getByRole("button", { name: "Skip for now" }));
  await screen.findByRole("heading", { name: "Invite your household" });
}

describe("Onboarding du foyer", () => {
  it("pré-remplit le nom du foyer et enregistre nom + nombre de personnes", async () => {
    const s = base();
    renderApp("/onboarding");
    const name = await screen.findByLabelText("Household name");
    expect(name).toHaveValue("My household");
    await userEvent.clear(name);
    await userEvent.type(name, "The Martins");
    await userEvent.click(screen.getByRole("button", { name: "More" }));
    await userEvent.click(screen.getByRole("button", { name: "More" }));
    expect(screen.getByText("3")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(await screen.findByRole("heading", { name: "What's in your kitchen?" })).toBeInTheDocument();
    expect(s.called("PUT /api/household")[0].body).toEqual({ name: "The Martins", people_count: 3 });
  });

  it("ne descend pas sous une personne", async () => {
    base();
    renderApp("/onboarding");
    await screen.findByLabelText("Household name");
    await userEvent.click(screen.getByRole("button", { name: "Fewer" }));
    await userEvent.click(screen.getByRole("button", { name: "Fewer" }));
    expect(screen.getByText("1")).toBeInTheDocument();
  });

  it("exige un nom de foyer", async () => {
    const s = base();
    renderApp("/onboarding");
    const name = await screen.findByLabelText("Household name");
    await userEvent.clear(name);
    await userEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(await screen.findByText("A name is required")).toBeInTheDocument();
    expect(s.called("PUT /api/household")).toHaveLength(0);
  });

  it("reste sur l'étape et affiche l'erreur si l'enregistrement échoue", async () => {
    base({ "PUT /api/household": { status: 500, body: { detail: "Server error" } } });
    renderApp("/onboarding");
    await screen.findByLabelText("Household name");
    await userEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Server error");
    expect(screen.getByRole("heading", { name: "Tell us about your household" })).toBeInTheDocument();
  });

  it("invite un membre et affiche un lien d'inscription à copier", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    const s = base({
      "POST /api/household/invitations": ({ body }) => ({ status: 201, body: { id: 5, email: body.email, role: body.role, expires_at: "2026-11-11T00:00:00Z", accepted: false, token: "TOK-abc_123" } }),
    });
    renderApp("/onboarding");
    await toInvite();
    await userEvent.type(await screen.findByLabelText("Email"), "Sam@Example.com");
    await userEvent.click(screen.getByRole("button", { name: "Add" }));
    const link = await screen.findByDisplayValue(/\/signup\?invite=TOK-abc_123$/);
    expect(link).toHaveAttribute("readonly");
    expect(s.called("POST /api/household/invitations")[0].body).toEqual({ email: "Sam@Example.com", role: "member" });
    await userEvent.click(screen.getByRole("button", { name: "Copy link" }));
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining("/signup?invite=TOK-abc_123"));
    expect(await screen.findByText("Link copied")).toBeInTheDocument();
  });

  it("valide l'e-mail et affiche l'erreur du serveur (déjà un compte)", async () => {
    const s = base({ "POST /api/household/invitations": { status: 409, body: { detail: "This person already has an account." } } });
    renderApp("/onboarding");
    await toInvite();
    const email = await screen.findByLabelText("Email");
    await userEvent.type(email, "nope");
    await userEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(await screen.findByText("Enter a valid email address")).toBeInTheDocument();
    expect(s.called("POST /api/household/invitations")).toHaveLength(0);
    await userEvent.clear(email);
    await userEvent.type(email, "alex@example.com");
    await userEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(await screen.findByText("This person already has an account.")).toBeInTheDocument();
  });

  it("termine le parcours : marque le foyer comme configuré puis ouvre l'accueil", async () => {
    const s = base();
    renderApp("/onboarding");
    await toInvite();
    await userEvent.click(await screen.findByRole("button", { name: "Skip for now" }));
    expect(await screen.findByRole("heading", { name: /Hello, Alex/ })).toBeInTheDocument();
    expect(s.called("POST /api/household/onboarded")).toHaveLength(1);
  });

  it("permet de revenir à l'étape précédente", async () => {
    base();
    renderApp("/onboarding");
    await screen.findByLabelText("Household name");
    await userEvent.click(screen.getByRole("button", { name: "Continue" }));
    await userEvent.click(await screen.findByRole("button", { name: "Back" }));
    expect(await screen.findByRole("heading", { name: "Tell us about your household" })).toBeInTheDocument();
  });

  it("coche les ustensiles du foyer", async () => {
    const s = base({ "PUT /api/utensils/2": ({ body }) => ({ body: { id: 2, name: "Wok", owned: body.owned } }) });
    renderApp("/onboarding");
    await screen.findByLabelText("Household name");
    await userEvent.click(screen.getByRole("button", { name: "Continue" }));
    await userEvent.click(await screen.findByRole("checkbox", { name: "Wok" }));
    await waitFor(() => expect(s.called("PUT /api/utensils/2")[0].body).toEqual({ owned: true }));
  });

  it("propose les magasins proches (connus ou OpenStreetMap), puis en crée un à la main", async () => {
    Object.defineProperty(navigator, "geolocation", {
      value: { getCurrentPosition: (ok: (p: unknown) => void) => ok({ coords: { latitude: 16.2411, longitude: -61.5331 } }) },
      configurable: true,
    });
    const s = base({
      "GET /api/stores/nearby": {
        body: [
          { id: null, osm_id: "way/65834243", name: "Super U", address: "Rue Jean Jaurès, 97110 Pointe-à-Pitre", latitude: 16.24, longitude: -61.53, opening_hours: "Mo-Sa 08:00-20:00", distance_km: 0.4 },
          { id: 7, osm_id: "", name: "Carrefour Destreland", address: "Baie-Mahault", latitude: 16.25, longitude: -61.58, opening_hours: "", distance_km: 5.1 },
        ],
      },
      "POST /api/stores/7/follow": { status: 201, body: {} },
      "POST /api/stores": ({ body }) => ({ status: 201, body: { id: 8, ...body } }),
    });
    renderApp("/onboarding");
    await screen.findByLabelText("Household name");
    await userEvent.click(screen.getByRole("button", { name: "Continue" }));
    await userEvent.click(await screen.findByRole("button", { name: "Continue" }));
    await userEvent.click(await screen.findByRole("button", { name: "Find stores near me" }));
    await userEvent.click(await screen.findByRole("button", { name: "Add Carrefour Destreland" }));
    await waitFor(() => expect(s.called("POST /api/stores/7/follow")).toHaveLength(1));
    expect(s.called("GET /api/stores/nearby")[0].path).toContain("lat=16.2411");
    await userEvent.click(screen.getByRole("button", { name: "Add Super U" }));
    await waitFor(() =>
      expect(s.called("POST /api/stores")[0].body).toMatchObject({ name: "Super U", osm_id: "way/65834243", latitude: 16.24, opening_hours: "Mo-Sa 08:00-20:00", default_aisles: true }),
    );
    expect(await screen.findAllByText("Added")).toHaveLength(2);
    await userEvent.type(screen.getByLabelText("Store name"), "Marché de Pointe-à-Pitre");
    await userEvent.click(screen.getByRole("button", { name: "Add this store" }));
    await waitFor(() => expect(s.called("POST /api/stores")[1].body).toMatchObject({ name: "Marché de Pointe-à-Pitre", latitude: 16.2411, longitude: -61.5331, favorite: true }));
  });

  it("dit quand aucun magasin n'est trouvé à proximité", async () => {
    Object.defineProperty(navigator, "geolocation", {
      value: { getCurrentPosition: (ok: (p: unknown) => void) => ok({ coords: { latitude: 16.2411, longitude: -61.5331 } }) },
      configurable: true,
    });
    base({ "GET /api/stores/nearby": { body: [] } });
    renderApp("/onboarding");
    await screen.findByLabelText("Household name");
    await userEvent.click(screen.getByRole("button", { name: "Continue" }));
    await userEvent.click(await screen.findByRole("button", { name: "Continue" }));
    await userEvent.click(await screen.findByRole("button", { name: "Find stores near me" }));
    expect(await screen.findByText("No store found nearby. You can create it.")).toBeInTheDocument();
  });

  it("renvoie vers l'accueil si le foyer est déjà configuré", async () => {
    base({}, user({ household_onboarded: true }));
    renderApp("/onboarding");
    expect(await screen.findByRole("heading", { name: /Hello, Alex/ })).toBeInTheDocument();
  });

  it("renvoie un simple membre vers l'accueil", async () => {
    base({}, user({ role: "member", name: "Sam", household_onboarded: false }));
    renderApp("/onboarding");
    await waitFor(() => expect(screen.getByRole("heading", { name: /Hello, Sam/ })).toBeInTheDocument());
  });
});
