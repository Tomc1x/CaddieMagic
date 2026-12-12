import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { signedInServer } from "@/test/server";
import { renderApp } from "@/test/render";

const days = ["2026-11-02", "2026-11-03", "2026-11-04", "2026-11-05", "2026-11-06", "2026-11-07", "2026-11-08"];
const slot = (over: Record<string, unknown> = {}) => ({ day: "2026-11-04", meal: "evening", recipe_id: 1, name: "Pasta al pomodoro", image_url: "", people: 3, leftovers: 1, from_leftovers: false, ...over });
const week = (over: Record<string, unknown> = {}) => ({ start: "2026-11-02", days, slots: [slot()], ...over });
const recipe = { id: 1, name: "Pasta al pomodoro", servings: 2, minutes: 20, kcal: null, image_url: "", source: "manual", have: 1, total: 2, missing_utensils: [] };
const list = { id: 4, name: "Saturday shop", store_id: null, archived: false, item_count: 0, checked_count: 0, updated_at: "2026-11-05T10:00:00Z" };

describe("Planning de la semaine", () => {
  it("affiche les repas réels et les cases à remplir", async () => {
    signedInServer({ "GET /api/planner": { body: week() } });
    renderApp("/planner");
    const links = await screen.findAllByRole("link", { name: /Pasta al pomodoro/ });
    expect(links[0]).toHaveAttribute("href", "/planner/2026-11-04/evening");
    expect(screen.getAllByText("Add a meal").length).toBeGreaterThan(0);
  });

  it("signale les repas pris hors de la maison (habitudes du foyer)", async () => {
    signedInServer({
      "GET /api/planner": { body: week({ slots: [] }) },
      "GET /api/habits": { body: { meals_home: { morning: true, noon: false, evening: true }, shopping_days: [], portions: 1 } },
    });
    renderApp("/planner");
    expect((await screen.findAllByText("Not at home")).length).toBeGreaterThanOrEqual(7);
  });

  it("passe à la semaine suivante", async () => {
    const s = signedInServer({ "GET /api/planner": { body: week() } });
    renderApp("/planner");
    await userEvent.click(await screen.findByRole("button", { name: "Next week" }));
    await waitFor(() => expect(s.called("GET /api/planner").at(-1)!.path).toContain("start=2026-11-09"));
  });

  it("génère la liste dans une liste existante", async () => {
    const s = signedInServer({ "GET /api/planner": { body: week() }, "GET /api/lists": { body: [list] }, "POST /api/planner/shopping-list": { status: 201, body: { list_id: 4, name: "Saturday shop", added: 3 } } });
    renderApp("/planner");
    await userEvent.click(await screen.findByRole("button", { name: "Generate shopping list" }));
    const d = await screen.findByRole("dialog", { name: "Add to a list" });
    await userEvent.click(await within(d).findByRole("button", { name: /Saturday shop/ }));
    await waitFor(() => expect(s.called("POST /api/planner/shopping-list")[0].body).toEqual({ start: "2026-11-02", list_id: 4, name: "" }));
    expect(await screen.findByText("3 items added to Saturday shop")).toBeInTheDocument();
  });

  it("génère dans une nouvelle liste, puis l'ouvre", async () => {
    const s = signedInServer({ "GET /api/planner": { body: week() }, "GET /api/lists": { body: [] }, "POST /api/planner/shopping-list": { status: 201, body: { list_id: 8, name: "Week 45", added: 1 } }, "GET /api/lists/8": { status: 404, body: { detail: "x" } } });
    renderApp("/planner");
    await userEvent.click(await screen.findByRole("button", { name: "Generate shopping list" }));
    const d = await screen.findByRole("dialog");
    await userEvent.type(within(d).getByLabelText("New list name"), "Week 45");
    await userEvent.click(within(d).getByRole("button", { name: "Create and add" }));
    await waitFor(() => expect(s.called("POST /api/planner/shopping-list")[0].body).toEqual({ start: "2026-11-02", list_id: null, name: "Week 45" }));
    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("/lists/8"));
  });

  it("propose de réessayer si le chargement échoue", async () => {
    signedInServer({ "GET /api/planner": { status: 500, body: { detail: "x" } } });
    renderApp("/planner");
    expect(await screen.findByRole("alert")).toHaveTextContent("We couldn't load your meal plan");
  });
});

describe("Éditer un repas", () => {
  const base = (extra: Parameters<typeof signedInServer>[0] = {}, slots: unknown[] = []) =>
    signedInServer({ "GET /api/planner": { body: week({ slots }) }, "GET /api/recipes": { body: [recipe] }, "GET /api/planner/leftovers": { body: [] }, "GET /api/habits": { body: { meals_home: { morning: true, noon: true, evening: true }, shopping_days: [], portions: 1 } }, "PUT /api/planner/2026-11-06/evening": { body: slot() }, ...extra });

  it("enregistre une recette pour un nombre de personnes, avec restes et répétition", async () => {
    const s = base();
    renderApp("/planner/2026-11-06/evening");
    await userEvent.selectOptions(await screen.findByLabelText("Recipe"), "1");
    await userEvent.click(screen.getByRole("button", { name: "More" }));
    await userEvent.click(screen.getByRole("switch", { name: "Plan for leftovers" }));
    await userEvent.click(screen.getByRole("switch", { name: "Repeat every week" }));
    await userEvent.click(screen.getByRole("button", { name: "Save meal" }));
    await waitFor(() => expect(s.called("PUT /api/planner/2026-11-06/evening")[0].body).toEqual({ recipe_id: 1, label: "", people: 3, leftovers: 1, from_leftovers: false, repeat: true }));
    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent(/^\/planner$/));
  });

  it("accepte un plat libre et exige un nom", async () => {
    const s = base();
    renderApp("/planner/2026-11-06/evening");
    await userEvent.click(await screen.findByRole("radio", { name: "Free text" }));
    await userEvent.click(screen.getByRole("button", { name: "Save meal" }));
    expect(await screen.findByText("Name the dish")).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Dish"), "Pizza");
    await userEvent.click(screen.getByRole("button", { name: "Save meal" }));
    await waitFor(() => expect(s.called("PUT /api/planner/2026-11-06/evening")[0].body).toMatchObject({ recipe_id: null, label: "Pizza" }));
  });

  it("propose les restes disponibles", async () => {
    const s = base({ "GET /api/planner/leftovers": { body: [{ day: "2026-11-04", meal: "evening", recipe_id: 1, name: "Pasta al pomodoro", portions: 2 }] } });
    renderApp("/planner/2026-11-06/evening");
    await userEvent.click(await screen.findByRole("button", { name: /Use leftovers: Pasta al pomodoro/ }));
    await userEvent.click(screen.getByRole("button", { name: "Save meal" }));
    await waitFor(() => expect(s.called("PUT /api/planner/2026-11-06/evening")[0].body).toMatchObject({ recipe_id: 1, from_leftovers: true }));
  });

  it("préremplit depuis une recette", async () => {
    base();
    renderApp("/planner/2026-11-06/evening?recipe=1");
    await waitFor(async () => expect(await screen.findByLabelText("Recipe")).toHaveValue("1"));
  });

  it("charge le repas existant et permet de le retirer", async () => {
    const s = base({ "DELETE /api/planner/2026-11-06/evening": { status: 204 } }, [slot({ day: "2026-11-06" })]);
    renderApp("/planner/2026-11-06/evening");
    await userEvent.click(await screen.findByRole("button", { name: "Remove this meal" }));
    await waitFor(() => expect(s.called("DELETE /api/planner/2026-11-06/evening")).toHaveLength(1));
  });
});

describe("Habitudes du foyer", () => {
  const base = (extra: Parameters<typeof signedInServer>[0] = {}) => signedInServer({ "GET /api/habits": { body: { meals_home: { morning: true, noon: true, evening: true }, shopping_days: ["Sat"], portions: 1 } }, ...extra });

  it("charge puis enregistre les habitudes", async () => {
    const s = base({ "PUT /api/habits": ({ body }) => ({ body }) });
    renderApp("/settings/habits");
    await userEvent.click(await screen.findByRole("switch", { name: "Noon" }));
    await userEvent.click(screen.getByRole("button", { name: "Wed" }));
    await userEvent.clear(screen.getByLabelText("Average portions per person"));
    await userEvent.type(screen.getByLabelText("Average portions per person"), "1,5");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(s.called("PUT /api/habits")[0].body).toEqual({ meals_home: { morning: true, noon: false, evening: true }, shopping_days: ["Sat", "Wed"], portions: 1.5, country: "France", kcal_target: 2000 }));
    expect(await screen.findByText("Habits saved")).toBeInTheDocument();
  });

  it("refuse des portions invalides", async () => {
    const s = base();
    renderApp("/settings/habits");
    const f = await screen.findByLabelText("Average portions per person");
    await userEvent.clear(f);
    await userEvent.type(f, "0");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Enter a number above 0")).toBeInTheDocument();
    expect(s.called("PUT /api/habits")).toHaveLength(0);
  });
});
