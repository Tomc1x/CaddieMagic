import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { fakeServer, user } from "@/test/server";
import { renderApp } from "@/test/render";

const members = (over: Record<string, unknown>[] = []) => [
  { id: 1, name: "Alex Martin", email: "alex@example.com", role: "admin", is_you: true },
  { id: 2, name: "Sam Martin", email: "sam@example.com", role: "member", is_you: false },
  ...over,
];
const household = { id: 1, name: "The Martins", people_count: 3, onboarded: true };

function setup(extra: Parameters<typeof fakeServer>[0] = {}, me = user()) {
  let list = members();
  let invites: unknown[] = [];
  const s = fakeServer({
    "GET /api/auth/status": { body: { initialized: true, open_signup: false } },
    "GET /api/me": { body: me },
    "GET /api/household": () => ({ body: household }),
    "GET /api/household/members": () => ({ body: list }),
    "GET /api/household/invitations": () => ({ body: invites }),
    "PATCH /api/household/members/2": ({ body }) => { list = list.map((m) => (m.id === 2 ? { ...m, role: body.role } : m)); return { body: list[1] }; },
    "DELETE /api/household/members/2": () => { list = list.filter((m) => m.id !== 2); return { status: 204 }; },
    "PUT /api/household": ({ body }) => ({ body: { ...household, ...body } }),
    "POST /api/household/invitations": ({ body }) => {
      const inv = { id: 9, email: body.email, role: body.role, expires_at: "2026-11-11T10:00:00Z", accepted: false };
      invites = [...invites, inv];
      return { status: 201, body: { ...inv, token: "TOK9" } };
    },
    "DELETE /api/household/invitations/9": () => { invites = []; return { status: 204 }; },
    ...extra,
  });
  return s;
}

describe("Foyer et membres — admin", () => {
  it("liste les membres, marque l'utilisateur courant et affiche les infos du foyer", async () => {
    setup();
    renderApp("/settings/household");
    expect(await screen.findByText("Sam Martin")).toBeInTheDocument();
    expect(screen.getByText("sam@example.com")).toBeInTheDocument();
    const me = screen.getByText("Alex Martin").closest("li, div")!;
    expect(within(me.parentElement!).getByText("You")).toBeInTheDocument();
    expect(screen.getByLabelText("Household name")).toHaveValue("The Martins");
  });

  it("n'offre ni rôle modifiable ni suppression sur sa propre ligne", async () => {
    setup();
    renderApp("/settings/household");
    await screen.findByText("Sam Martin");
    expect(screen.queryByLabelText("Role of Alex Martin")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Remove Alex Martin" })).not.toBeInTheDocument();
    expect(screen.getByLabelText("Role of Sam Martin")).toBeInTheDocument();
  });

  it("change le rôle d'un membre", async () => {
    const s = setup();
    renderApp("/settings/household");
    const select = await screen.findByLabelText("Role of Sam Martin");
    await userEvent.selectOptions(select, "admin");
    await waitFor(() => expect(s.called("PATCH /api/household/members/2")[0].body).toEqual({ role: "admin" }));
    await waitFor(() => expect(screen.getByLabelText("Role of Sam Martin")).toHaveValue("admin"));
  });

  it("affiche l'erreur du serveur si le changement de rôle est refusé", async () => {
    setup({ "PATCH /api/household/members/2": { status: 409, body: { detail: "The household needs at least one admin." } } });
    renderApp("/settings/household");
    await userEvent.selectOptions(await screen.findByLabelText("Role of Sam Martin"), "admin");
    expect(await screen.findByRole("alert")).toHaveTextContent("The household needs at least one admin.");
    expect(screen.getByLabelText("Role of Sam Martin")).toHaveValue("member"); // retour à la valeur réelle
  });

  it("demande confirmation avant de retirer un membre, puis le retire", async () => {
    const s = setup();
    renderApp("/settings/household");
    await userEvent.click(await screen.findByRole("button", { name: "Remove Sam Martin" }));
    const dialog = await screen.findByRole("dialog", { name: "Remove Sam Martin?" });
    expect(s.called("DELETE /api/household/members/2")).toHaveLength(0);
    await userEvent.click(within(dialog).getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(screen.queryByText("Sam Martin")).not.toBeInTheDocument());
    expect(s.called("DELETE /api/household/members/2")).toHaveLength(1);
  });

  it("n'efface rien si on annule la confirmation", async () => {
    const s = setup();
    renderApp("/settings/household");
    await userEvent.click(await screen.findByRole("button", { name: "Remove Sam Martin" }));
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(s.called("DELETE /api/household/members/2")).toHaveLength(0);
    expect(screen.getByText("Sam Martin")).toBeInTheDocument();
  });

  it("crée une invitation, montre le lien, puis la liste des invitations en attente", async () => {
    Object.defineProperty(navigator, "clipboard", { value: { writeText: vi.fn().mockResolvedValue(undefined) }, configurable: true });
    const s = setup();
    renderApp("/settings/household");
    await userEvent.click(await screen.findByRole("button", { name: "Invite" }));
    const dialog = await screen.findByRole("dialog", { name: "Invite a member" });
    await userEvent.type(within(dialog).getByLabelText("Email"), "lou@example.com");
    await userEvent.click(within(dialog).getByRole("button", { name: "Create invitation" }));
    expect(await within(dialog).findByDisplayValue(/\/signup\?invite=TOK9$/)).toBeInTheDocument();
    expect(s.called("POST /api/household/invitations")[0].body).toEqual({ email: "lou@example.com", role: "member" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    expect(await screen.findByText("lou@example.com")).toBeInTheDocument(); // invitation en attente
  });

  it("révoque une invitation en attente", async () => {
    const s = setup();
    renderApp("/settings/household");
    await userEvent.click(await screen.findByRole("button", { name: "Invite" }));
    const dialog = await screen.findByRole("dialog");
    await userEvent.type(within(dialog).getByLabelText("Email"), "lou@example.com");
    await userEvent.click(within(dialog).getByRole("button", { name: "Create invitation" }));
    await within(dialog).findByDisplayValue(/TOK9/);
    await userEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    await userEvent.click(await screen.findByRole("button", { name: "Revoke invitation for lou@example.com" }));
    await waitFor(() => expect(s.called("DELETE /api/household/invitations/9")).toHaveLength(1));
    await waitFor(() => expect(screen.queryByText("lou@example.com")).not.toBeInTheDocument());
  });

  it("valide l'e-mail d'invitation et affiche les erreurs du serveur", async () => {
    const s = setup({ "POST /api/household/invitations": { status: 409, body: { detail: "This person already has an account." } } });
    renderApp("/settings/household");
    await userEvent.click(await screen.findByRole("button", { name: "Invite" }));
    const dialog = await screen.findByRole("dialog");
    await userEvent.type(within(dialog).getByLabelText("Email"), "oops");
    await userEvent.click(within(dialog).getByRole("button", { name: "Create invitation" }));
    expect(await within(dialog).findByText("Enter a valid email address")).toBeInTheDocument();
    expect(s.called("POST /api/household/invitations")).toHaveLength(0);
    await userEvent.clear(within(dialog).getByLabelText("Email"));
    await userEvent.type(within(dialog).getByLabelText("Email"), "sam@example.com");
    await userEvent.click(within(dialog).getByRole("button", { name: "Create invitation" }));
    expect(await within(dialog).findByText("This person already has an account.")).toBeInTheDocument();
  });

  it("modifie le nom et le nombre de personnes du foyer", async () => {
    const s = setup();
    renderApp("/settings/household");
    const name = await screen.findByLabelText("Household name");
    await userEvent.clear(name);
    await userEvent.type(name, "Les Martin");
    const people = screen.getByLabelText("People at the table");
    await userEvent.clear(people);
    await userEvent.type(people, "4");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(s.called("PUT /api/household")[0].body).toEqual({ name: "Les Martin", people_count: 4 }));
    expect(await screen.findByText("Saved")).toBeInTheDocument();
  });

  it("refuse un nom vide ou un nombre de personnes invalide", async () => {
    const s = setup();
    renderApp("/settings/household");
    const name = await screen.findByLabelText("Household name");
    await userEvent.clear(name);
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("A name is required")).toBeInTheDocument();
    await userEvent.type(name, "X");
    const people = screen.getByLabelText("People at the table");
    await userEvent.clear(people);
    await userEvent.type(people, "0");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Enter a number between 1 and 20")).toBeInTheDocument();
    expect(s.called("PUT /api/household")).toHaveLength(0);
  });
});

describe("Foyer et membres — simple membre", () => {
  const member = user({ id: 2, name: "Sam Martin", email: "sam@example.com", role: "member" });

  it("est en lecture seule : pas d'invitation, de rôle, de suppression ni de modification", async () => {
    const s = setup({}, member);
    renderApp("/settings/household");
    expect(await screen.findByText("Alex Martin")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Invite" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Role of/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Remove / })).not.toBeInTheDocument();
    expect(screen.getByLabelText("Household name")).toHaveAttribute("readonly");
    expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument();
    expect(s.called("GET /api/household/invitations")).toHaveLength(0); // réservé aux admins
  });
});

describe("Foyer — états", () => {
  it("affiche une erreur avec un bouton Réessayer si le chargement échoue", async () => {
    setup({ "GET /api/household/members": { status: 500, body: { detail: "Server error" } } });
    renderApp("/settings/household");
    expect(await screen.findByRole("alert")).toHaveTextContent("We couldn't load your household");
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });
});
