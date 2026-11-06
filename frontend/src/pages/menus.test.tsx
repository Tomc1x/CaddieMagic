import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { product, signedInServer } from "@/test/server";
import { renderApp } from "@/test/render";

const card = (over: Record<string, unknown> = {}) => ({ id: 1, name: "Poulet curry", image_url: "", protein: "poultry", area: "India", category: "Chicken", ...over });
const taste = (over: Record<string, unknown> = {}) => ({ votes: 0, tags: [], avoided: [], ...over });
const slot = (over: Record<string, unknown> = {}) => ({ day: "2026-11-09", meal: "noon", recipe_id: 1, name: "Saumon grillé", image_url: "", protein: "fish", cost: 4.5, kcal: 500, ...over });
const proposal = (over: Record<string, unknown> = {}) => ({
  start: "2026-11-09", people: 2, slots: [slot(), slot({ meal: "evening", recipe_id: 2, name: "Dahl", protein: "legume", cost: 1.5, kcal: 450 })], total_cost: 6, priced_share: 0.75, budget: null, over_budget: false,
  balance: [{ fish: 2, legume: 2, red_meat: 1, missing: [], ok: true }], kcal_per_day: 950, kcal_target: 2000, ...over,
});

describe("Goûts", () => {
  it("fait noter des plats un par un et retient le profil", async () => {
    const s = signedInServer({ "GET /api/taste/cards": { body: [card(), card({ id: 2, name: "Dahl" })] }, "GET /api/taste": { body: taste() }, "POST /api/recipes/1/vote": { status: 204 }, "POST /api/recipes/2/vote": { status: 204 } });
    renderApp("/taste");
    expect(await screen.findByRole("heading", { name: "Poulet curry" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "I like it" }));
    await waitFor(() => expect(s.called("POST /api/recipes/1/vote")[0].body).toEqual({ value: 1 }));
    await userEvent.click(await screen.findByRole("button", { name: "Not for me" }));
    await waitFor(() => expect(s.called("POST /api/recipes/2/vote")[0].body).toEqual({ value: -1 }));
    expect(await screen.findByRole("button", { name: "Rate more dishes" })).toBeInTheDocument();
  });

  it("résume ce qui est aimé", async () => {
    signedInServer({ "GET /api/taste/cards": { body: [] }, "GET /api/taste": { body: taste({ votes: 4, tags: [{ tag: "protein:fish", score: 0.8 }, { tag: "protein:red_meat", score: -0.5 }, { tag: "area:India", score: 0.5 }] }) } });
    renderApp("/taste");
    expect(await screen.findByText("4 ratings · You like: Fish")).toBeInTheDocument();
  });

  it("gère les aliments à éviter", async () => {
    const s = signedInServer({ "GET /api/taste/cards": { body: [] }, "GET /api/taste": { body: taste({ avoided: [{ id: 3, name: "Coriandre" }] }) }, "GET /api/foods": { body: [{ id: 5, name: "Arachide", staple: false, product_count: 0 }] }, "PUT /api/foods/3/avoid": { body: {} }, "PUT /api/foods/5/avoid": { body: {} } });
    renderApp("/taste");
    await userEvent.click(await screen.findByRole("button", { name: "Remove Coriandre" }));
    await waitFor(() => expect(s.called("PUT /api/foods/3/avoid")[0].body).toEqual({ avoid: false }));
    await userEvent.click(screen.getByRole("button", { name: "Add a food to avoid" }));
    await userEvent.click(await within(await screen.findByRole("dialog")).findByRole("button", { name: "Arachide" }));
    await waitFor(() => expect(s.called("PUT /api/foods/5/avoid")[0].body).toEqual({ avoid: true }));
  });

  it("guide quand il n'y a aucune recette", async () => {
    signedInServer({ "GET /api/taste/cards": { body: [] }, "GET /api/taste": { body: taste() } });
    renderApp("/taste");
    expect(await screen.findByText("No dish to rate")).toBeInTheDocument();
  });
});

describe("Préparer les menus", () => {
  const base = (extra: Parameters<typeof signedInServer>[0] = {}) => signedInServer({ "GET /api/taste": { body: taste({ votes: 9 }) }, "POST /api/menus/propose": { body: proposal() }, ...extra });
  const go = async () => {
    renderApp("/menus");
    await userEvent.click(await screen.findByRole("button", { name: "Propose menus" }));
    await screen.findByText("Saumon grillé");
  };

  it("envoie la période, la priorité, les personnes et le budget", async () => {
    const s = base();
    renderApp("/menus");
    await userEvent.click(await screen.findByRole("radio", { name: "A month" }));
    await userEvent.click(screen.getByRole("radio", { name: "Cheapest" }));
    await userEvent.type(screen.getByLabelText("People"), "3");
    await userEvent.type(screen.getByLabelText("Budget (€)"), "120,50");
    await userEvent.click(screen.getByRole("button", { name: "Propose menus" }));
    await waitFor(() => expect(s.called("POST /api/menus/propose")[0].body).toEqual({ period: "month", mode: "cheapest", people: 3, budget: 120.5, seed: 0 }));
  });

  it("refuse un budget invalide", async () => {
    const s = base();
    renderApp("/menus");
    await userEvent.type(await screen.findByLabelText("Budget (€)"), "abc");
    await userEvent.click(screen.getByRole("button", { name: "Propose menus" }));
    expect(await screen.findByText("Enter a number above 0")).toBeInTheDocument();
    expect(s.called("POST /api/menus/propose")).toHaveLength(0);
  });

  it("invite à noter des plats tant que le profil est maigre", async () => {
    base({ "GET /api/taste": { body: taste({ votes: 1 }) } });
    renderApp("/menus");
    expect(await screen.findByRole("link", { name: "Rate a few dishes" })).toHaveAttribute("href", "/taste");
  });

  it("montre le coût, la part de prix connus, l'équilibre et les calories", async () => {
    base();
    await go();
    expect(screen.getByText("€6.00")).toBeInTheDocument();
    expect(screen.getByText("75% of ingredients have a known price")).toBeInTheDocument();
    expect(screen.getByText("Balanced")).toBeInTheDocument();
    expect(screen.getByText("2 fish · 2 legumes · 1 red meat")).toBeInTheDocument();
    expect(screen.getByText("About 950 kcal per person per day on planned meals, for a guideline of 2000.")).toBeInTheDocument();
  });

  it("dit quand le budget est dépassé et quand l'équilibre manque", async () => {
    base({ "POST /api/menus/propose": { body: proposal({ budget: 3, over_budget: true, balance: [{ fish: 0, legume: 2, red_meat: 1, missing: ["fish"], ok: false }] }) } });
    await go();
    expect(screen.getByText(/Above your budget of €3.00/)).toBeInTheDocument();
    expect(screen.getByText("To improve")).toBeInTheDocument();
  });

  it("n'affiche pas un coût de zéro quand aucun prix n'est connu", async () => {
    base({ "POST /api/menus/propose": { body: proposal({ priced_share: 0, slots: [slot({ cost: 0 }), slot({ meal: "evening", recipe_id: 2, name: "Dahl", cost: 0 })] }) } });
    await go();
    expect(screen.getByText("Cost unknown: scan or enter a few prices.")).toBeInTheDocument();
    expect(screen.queryByText("€0.00")).not.toBeInTheDocument();
  });

  it("remplace un plat, et recalcule le coût", async () => {
    base({ "POST /api/menus/alternatives": { body: [slot({ recipe_id: 9, name: "Sardines", cost: 2 })] } });
    await go();
    await userEvent.click(screen.getByRole("button", { name: "Replace Saumon grillé" }));
    await userEvent.click(await within(await screen.findByRole("dialog", { name: "Replace this dish" })).findByRole("button", { name: /Sardines/ }));
    expect(await screen.findByText("Sardines")).toBeInTheDocument();
    expect(screen.queryByText("Saumon grillé")).not.toBeInTheDocument();
    expect(screen.getByText("€3.50")).toBeInTheDocument();
  });

  it("propose autre chose", async () => {
    const s = base();
    await go();
    await userEvent.click(screen.getByRole("button", { name: "Another proposal" }));
    await waitFor(() => expect(s.called("POST /api/menus/propose").at(-1)!.body.seed).toBe(1));
  });

  it("valide : planning et liste créés, puis ouverture de la liste", async () => {
    const s = base({ "POST /api/menus/apply": { status: 201, body: { lists: [{ id: 8, name: "Semaine 46" }], meals: 2 } }, "GET /api/lists/8": { status: 404, body: { detail: "x" } } });
    await go();
    await userEvent.clear(screen.getByLabelText("List name"));
    await userEvent.type(screen.getByLabelText("List name"), "Semaine 46");
    await userEvent.click(screen.getByRole("button", { name: "Use these menus" }));
    await waitFor(() => expect(s.called("POST /api/menus/apply")[0].body).toEqual({ start: "2026-11-09", period: "week", people: 2, name: "Semaine 46", slots: [{ day: "2026-11-09", meal: "noon", recipe_id: 1 }, { day: "2026-11-09", meal: "evening", recipe_id: 2 }] }));
    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("/lists/8"));
  });

  it("guide quand rien n'est proposable", async () => {
    base({ "POST /api/menus/propose": { body: proposal({ slots: [], balance: [], kcal_per_day: null }) } });
    renderApp("/menus");
    await userEvent.click(await screen.findByRole("button", { name: "Propose menus" }));
    expect(await screen.findByText("No dish to propose")).toBeInTheDocument();
  });

  it("affiche une erreur du serveur", async () => {
    base({ "POST /api/menus/propose": { status: 500, body: { detail: "Server error" } } });
    renderApp("/menus");
    await userEvent.click(await screen.findByRole("button", { name: "Propose menus" }));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
  });
});

describe("Qualité et calories", () => {
  it("corrige un plat prêt et son pays de fabrication", async () => {
    const s = signedInServer({ "GET /api/products/1": { body: product({ ready_meal: false, made_in: "" }) }, "PUT /api/products/1/quality": ({ body }) => ({ body: product(body) }) });
    renderApp("/products/1");
    await userEvent.click(await screen.findByRole("switch", { name: "Ready-made dish" }));
    await userEvent.type(screen.getByLabelText("Made in"), "France");
    await userEvent.click(screen.getByRole("button", { name: "Save the origin" }));
    await waitFor(() => expect(s.called("PUT /api/products/1/quality").at(-1)!.body).toEqual({ ready_meal: true, made_in: "France" }));
  });

  it("affiche les calories du jour dans le planning et le repère", async () => {
    const days = ["2026-11-09", "2026-11-10", "2026-11-11", "2026-11-12", "2026-11-13", "2026-11-14", "2026-11-15"];
    signedInServer({ "GET /api/planner": { body: { start: days[0], days, slots: [], kcal_target: 1800, kcal_by_day: { [days[0]]: { kcal: 1300, unknown: 1 } } } } });
    renderApp("/planner");
    expect(await screen.findByText("Guideline: 1800 kcal per day")).toBeInTheDocument();
    expect(screen.getAllByText(/1300 kcal/).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("link", { name: "Prepare menus" }).every((a) => a.getAttribute("href") === "/menus")).toBe(true);
  });
});
