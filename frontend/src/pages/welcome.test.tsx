import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { fakeServer, user, type Handler } from "@/test/server";
import { renderApp } from "@/test/render";

const loner = user({ household_id: null, household_onboarded: null, role: "member" });
const status = { initialized: true, open_signup: true, multi_household: true, can_create_household: true, password_reset_email: false };

function server(extra: Record<string, Handler> = {}, me = loner) {
  return fakeServer({
    "GET /api/auth/status": { body: status },
    "GET /api/me": { body: me },
    "GET /api/households/join": { status: 404, body: { detail: "No pending request." } },
    ...extra,
  });
}

describe("Compte sans foyer (multi-foyer)", () => {
  it("renvoie vers l'écran d'accueil depuis n'importe quelle page", async () => {
    server();
    renderApp("/lists");
    expect(await screen.findByRole("heading", { name: "Welcome!" })).toBeInTheDocument();
    expect(screen.getByTestId("location")).toHaveTextContent("/welcome");
  });

  it("crée son foyer et devient admin", async () => {
    let me = loner;
    const s = server({
      "GET /api/me": () => ({ body: me }),
      "POST /api/households": ({ body }) => {
        me = user({ household_id: 3, household_onboarded: false, role: "admin" });
        return { status: 201, body: { id: 3, name: body.name, people_count: body.people_count, onboarded: false, join_code: "ABC-DEF" } };
      },
      "GET /api/household": { body: { id: 3, name: "Chez Kim", people_count: 3, onboarded: false, join_code: "ABC-DEF" } },
    });
    renderApp("/welcome");
    await userEvent.type(await screen.findByLabelText("Household name"), "Chez Kim");
    const people = screen.getByLabelText("Number of people");
    await userEvent.clear(people);
    await userEvent.type(people, "3");
    await userEvent.click(screen.getByRole("button", { name: "Create household" }));
    await waitFor(() => expect(s.called("POST /api/households")[0].body).toEqual({ name: "Chez Kim", people_count: 3 }));
    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("/onboarding"));
  });

  it("demande à rejoindre un foyer avec son code, puis peut annuler", async () => {
    const s = server({
      "POST /api/households/join": ({ body }) => ({ status: 201, body: { id: 9, household_name: "Les Martin", status: "pending", created_at: "2026-12-12T10:00:00Z", code: body.code } }),
      "DELETE /api/households/join": { status: 204 },
    });
    renderApp("/welcome");
    await userEvent.click(await screen.findByRole("radio", { name: "Join a household" }));
    await userEvent.type(screen.getByLabelText("Household code"), "k7p2qx");
    await userEvent.click(screen.getByRole("button", { name: "Ask to join" }));
    expect(s.called("POST /api/households/join")[0].body).toEqual({ code: "K7P2QX" });
    expect(await screen.findByRole("heading", { name: "Request sent" })).toBeInTheDocument();
    expect(screen.getByText("An admin of Les Martin needs to accept it.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Cancel the request" }));
    await waitFor(() => expect(s.called("DELETE /api/households/join")).toHaveLength(1));
    expect(await screen.findByRole("heading", { name: "Welcome!" })).toBeInTheDocument();
  });

  it("affiche le refus d'un code inconnu", async () => {
    server({ "POST /api/households/join": { status: 404, body: { detail: "No household has this code." } } });
    renderApp("/welcome");
    await userEvent.click(await screen.findByRole("radio", { name: "Join a household" }));
    await userEvent.type(screen.getByLabelText("Household code"), "ZZZ-ZZZ");
    await userEvent.click(screen.getByRole("button", { name: "Ask to join" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("No household has this code.");
  });

  it("sans création possible, propose seulement de rejoindre", async () => {
    server({ "GET /api/auth/status": { body: { ...status, multi_household: false, can_create_household: false } } });
    renderApp("/welcome");
    expect(await screen.findByLabelText("Household code")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Create household" })).not.toBeInTheDocument();
  });

  it("un membre d'un foyer ne reste pas sur l'écran d'accueil", async () => {
    server({ "GET /api/household": { body: {} } }, user());
    renderApp("/welcome");
    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent(/^\/$/));
  });
});

describe("Réglages › Foyer (admin)", () => {
  it("montre le code du foyer et accepte une demande", async () => {
    const s = fakeServer({
      "GET /api/auth/status": { body: status },
      "GET /api/me": { body: user() },
      "GET /api/household": { body: { id: 1, name: "Les Martin", people_count: 2, onboarded: true, join_code: "K7P-2QX" } },
      "GET /api/household/members": { body: [{ id: 1, name: "Alex", email: "alex@example.com", role: "admin", is_you: true }] },
      "GET /api/household/invitations": { body: [] },
      "GET /api/household/join-requests": { body: [{ id: 4, name: "Kim", email: "kim@example.com", created_at: "2026-12-12T10:00:00Z" }] },
      "POST /api/household/join-requests/4": { body: { detail: "ok" } },
    });
    renderApp("/settings/household");
    expect(await screen.findByLabelText("Household code")).toHaveValue("K7P-2QX");
    const row = (await screen.findByText("kim@example.com")).closest("li")!;
    await userEvent.click(within(row).getByRole("button", { name: "Accept" }));
    await waitFor(() => expect(s.called("POST /api/household/join-requests/4")[0].body).toEqual({ accept: true }));
  });
});
