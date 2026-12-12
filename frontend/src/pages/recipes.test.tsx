import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { signedInServer } from "@/test/server";
import { renderApp } from "@/test/render";

const summary = (over: Record<string, unknown> = {}) => ({ id: 1, name: "Pasta al pomodoro", servings: 2, minutes: 20, kcal: 480, image_url: "", source: "manual", have: 1, total: 2, missing_utensils: [], ...over });
const detail = (over: Record<string, unknown> = {}) => ({
  ...summary(), people: 2, steps: ["Boil the pasta.", "Mix."],
  ingredients: [{ name: "Pasta", quantity: 200, unit: "g", product_id: null, have: true }, { name: "Tomato", quantity: 2, unit: "", product_id: null, have: false }],
  utensils: [{ name: "Large pot", owned: true }], ...over,
});

describe("Recettes", () => {
  it("montre ce qui est réalisable avec le stock, sans données inventées", async () => {
    const s = signedInServer({ "GET /api/recipes": { body: [summary()] } });
    renderApp("/recipes");
    const link = await screen.findByRole("link", { name: /Pasta al pomodoro/ });
    expect(link).toHaveAttribute("href", "/recipes/1");
    expect(link).toHaveTextContent("1 of 2 ingredients at home");
    expect(link).toHaveTextContent("50%");
    expect(s.called("GET /api/recipes")[0].path).toContain("cookable=true");
  });

  it("rien de cuisinable : montre les recettes les plus proches plutôt qu'une page vide", async () => {
    signedInServer({
      "GET /api/recipes": ({ query }) => ({ body: query.get("cookable") === "true" ? [] : [summary({ id: 2, name: "Riz cantonais", have: 1, total: 6 })] }),
    });
    renderApp("/recipes");
    expect(await screen.findByText("Not enough at home yet to cook a recipe.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Riz cantonais/ })).toHaveTextContent("1 of 6 ingredients at home");
    expect(screen.queryByText("No recipe matches")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "See all recipes" }));
    expect(screen.getByRole("radio", { name: "All recipes" })).toBeChecked();
  });

  it("filtre par rapidité et affiche toutes les recettes à la demande", async () => {
    const s = signedInServer({ "GET /api/recipes": { body: [summary()] } });
    renderApp("/recipes");
    await userEvent.click(await screen.findByRole("radio", { name: "All recipes" }));
    await waitFor(() => expect(s.called("GET /api/recipes").at(-1)!.path).toContain("cookable=false"));
    await userEvent.click(screen.getByRole("switch", { name: "Under 20 minutes" }));
    await waitFor(() => expect(s.called("GET /api/recipes").at(-1)!.path).toContain("quick=true"));
  });

  it("signale l'ustensile qui manque", async () => {
    signedInServer({ "GET /api/recipes": { body: [summary({ missing_utensils: ["Oven"] })] } });
    renderApp("/recipes");
    expect(await screen.findByRole("link", { name: /Needs Oven/ })).toBeInTheDocument();
  });

  it("cherche en ligne et importe une recette", async () => {
    const s = signedInServer({
      "GET /api/recipes": { body: [] },
      "GET /api/recipes/online": { body: [{ source: "themealdb", external_id: "52771", name: "Spicy Arrabiata Penne", image_url: "", imported_id: null }] },
      "POST /api/recipes/import": { status: 201, body: detail({ id: 9, name: "Spicy Arrabiata Penne" }) },
      "GET /api/recipes/9": { body: detail({ id: 9, name: "Spicy Arrabiata Penne" }) },
    });
    renderApp("/recipes");
    await userEvent.type(await screen.findByLabelText("Search recipes"), "arrab");
    await userEvent.click(await screen.findByRole("button", { name: "Import Spicy Arrabiata Penne" }));
    await waitFor(() => expect(s.called("POST /api/recipes/import")[0].body).toEqual({ source: "themealdb", external_id: "52771" }));
    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("/recipes/9"));
  });

  it("explique quand aucune recette ne convient", async () => {
    signedInServer({ "GET /api/recipes": { body: [] } });
    renderApp("/recipes");
    expect(await screen.findByText("No recipe matches")).toBeInTheDocument();
  });

  it("propose de réessayer si le chargement échoue", async () => {
    signedInServer({ "GET /api/recipes": { status: 500, body: { detail: "x" } } });
    renderApp("/recipes");
    expect(await screen.findByRole("alert")).toHaveTextContent("We couldn't load your recipes");
  });
});

describe("Détail d'une recette", () => {
  const base = (extra: Parameters<typeof signedInServer>[0] = {}) =>
    signedInServer({ "GET /api/recipes/1": ({ query }) => ({ body: detail(query.get("people") ? { people: Number(query.get("people")), ingredients: [{ name: "Pasta", quantity: 300, unit: "g", product_id: null, have: true }] } : {}) }), ...extra });

  it("indique ce qui est à la maison, les ustensiles et les étapes", async () => {
    base();
    renderApp("/recipes/1");
    expect(await screen.findByRole("heading", { name: "Pasta al pomodoro" })).toBeInTheDocument();
    expect(within(screen.getByText("Tomato").closest("div")!.parentElement!).getByText("Missing")).toBeInTheDocument();
    expect(screen.getByText("Large pot")).toBeInTheDocument();
    expect(screen.getByText("Boil the pasta.")).toBeInTheDocument();
  });

  it("ajuste les quantités au nombre de personnes", async () => {
    const s = base();
    renderApp("/recipes/1");
    await userEvent.click(await screen.findByRole("button", { name: "More" }));
    expect(await screen.findByText("300 g")).toBeInTheDocument();
    expect(s.called("GET /api/recipes/1").at(-1)!.path).toContain("people=3");
  });

  it("ajoute les manquants à une liste", async () => {
    const s = base({ "GET /api/lists": { body: [{ id: 4, name: "Saturday shop", store_id: null, archived: false, item_count: 0, checked_count: 0, updated_at: "2026-11-05T10:00:00Z" }] }, "POST /api/recipes/1/to-list": { body: { added: 1, list_name: "Saturday shop" } } });
    renderApp("/recipes/1");
    await userEvent.click(await screen.findByRole("button", { name: "Add 1 missing to list" }));
    await userEvent.click(await within(await screen.findByRole("dialog", { name: "What do you want to buy?" })).findByRole("button", { name: "Continue" }));
    const d = await screen.findByRole("dialog", { name: "Add to a list" });
    await userEvent.click(await within(d).findByRole("button", { name: /Saturday shop/ }));
    await waitFor(() => expect(s.called("POST /api/recipes/1/to-list")[0].body).toEqual({ list_id: 4, people: 2, choices: [] }));
    expect(await screen.findByText("1 item added to Saturday shop")).toBeInTheDocument();
  });

  it("propose les produits déjà pris, le dernier présélectionné, ou juste l'aliment", async () => {
    const product = { id: 7, name: "Président", brand: "", quantity: 250, unit: "g", image_url: "", packs: 2, uncertain: false, price: 2.5, unit_price: 10, unit_label: "/kg" };
    const other = { ...product, id: 8, name: "Marque verte", packs: 1 };
    const s = base({
      "GET /api/recipes/1/missing": { body: [{ name: "Butter", food: { id: 1, name: "Beurre" }, amount: 400, unit: "g", note: "", uncertain: false, products: [product, other] }, { name: "Sel", food: { id: 2, name: "Sel" }, amount: null, unit: null, note: "", uncertain: false, products: [] }] },
      "GET /api/lists": { body: [{ id: 4, name: "Saturday shop", store_id: null, archived: false, item_count: 0, checked_count: 0, updated_at: "2026-11-05T10:00:00Z" }] },
      "POST /api/recipes/1/to-list": { body: { added: 2, list_name: "Saturday shop" } },
    });
    renderApp("/recipes/1");
    await userEvent.click(await screen.findByRole("button", { name: "Add 1 missing to list" }));
    const d = await screen.findByRole("dialog", { name: "What do you want to buy?" });
    expect(await within(d).findByText("400 g")).toBeInTheDocument();
    expect(within(d).getByRole("button", { name: /Président/ })).toHaveAttribute("aria-pressed", "true");
    expect(within(d).getByRole("button", { name: /Président/ })).toHaveTextContent("2 × 250 g");
    await userEvent.click(within(d).getByRole("button", { name: /Just “Beurre”/ }));
    await userEvent.click(within(d).getByRole("button", { name: "Continue" }));
    const lists = await screen.findByRole("dialog", { name: "Add to a list" });
    await userEvent.click(await within(lists).findByRole("button", { name: /Saturday shop/ }));
    await waitFor(() => expect(s.called("POST /api/recipes/1/to-list")[0].body.choices).toEqual([{ name: "Butter", product_id: null }, { name: "Sel", product_id: null }]));
  });

  it("dit combien il manque, les basiques et les substituts", async () => {
    signedInServer({ "GET /api/recipes/1": { body: detail({ ingredients: [
      { name: "Beurre", quantity: 400, unit: "g", product_id: null, have: false, missing_amount: 150, missing_unit: "g", substitutes: ["Margarine"] },
      { name: "Sel", quantity: 5, unit: "g", product_id: null, have: true, staple: true },
    ] }) } });
    renderApp("/recipes/1");
    expect(await screen.findByText("150 g missing")).toBeInTheDocument();
    expect(screen.getByText("At home instead: Margarine")).toBeInTheDocument();
    expect(screen.getByText("Staple")).toBeInTheDocument();
  });

  it("n'a rien à ajouter quand tout est à la maison", async () => {
    signedInServer({ "GET /api/recipes/1": { body: detail({ ingredients: [{ name: "Pasta", quantity: 1, unit: "", product_id: null, have: true }] }) } });
    renderApp("/recipes/1");
    expect(await screen.findByRole("button", { name: "Add 0 missing to list" })).toBeDisabled();
  });

  it("« J'ai cuisiné » retire du stock et dit ce qui n'y était pas", async () => {
    const s = base({ "POST /api/recipes/1/cook": { body: { used: 1, not_found: ["Tomato"] } } });
    renderApp("/recipes/1");
    await userEvent.click(await screen.findByRole("button", { name: "I cooked it" }));
    await waitFor(() => expect(s.called("POST /api/recipes/1/cook")[0].body).toEqual({ people: 2 }));
    expect(await screen.findByText("Enjoy! Ingredients removed from stock")).toBeInTheDocument();
  });

  it("permet de la planifier et de la modifier", async () => {
    base();
    renderApp("/recipes/1");
    expect((await screen.findByRole("link", { name: "Plan this meal" })).getAttribute("href")).toMatch(/^\/planner\/\d{4}-\d{2}-\d{2}\/evening\?recipe=1$/);
    expect(screen.getByRole("link", { name: "Edit" })).toHaveAttribute("href", "/recipes/1/edit");
  });

  it("supprime après confirmation", async () => {
    const s = base({ "DELETE /api/recipes/1": { status: 204 }, "GET /api/recipes": { body: [] } });
    renderApp("/recipes/1");
    await userEvent.click(await screen.findByRole("button", { name: "Delete" }));
    const d = await screen.findByRole("dialog", { name: "Delete Pasta al pomodoro?" });
    await userEvent.click(within(d).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(s.called("DELETE /api/recipes/1")).toHaveLength(1));
    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent(/^\/recipes$/));
  });

  it("indique quand la recette n'existe pas", async () => {
    signedInServer({ "GET /api/recipes/1": { status: 404, body: { detail: "Recipe not found." } } });
    renderApp("/recipes/1");
    expect(await screen.findByText("Recipe not found")).toBeInTheDocument();
  });
});

describe("Créer ou modifier une recette", () => {
  it("envoie une recette complète, nombres convertis et lignes vides ignorées", async () => {
    const s = signedInServer({ "POST /api/recipes": ({ body }) => ({ status: 201, body: detail({ id: 5, ...body }) }), "GET /api/recipes/5": { body: detail({ id: 5 }) }, "GET /api/utensils": { body: [{ id: 1, name: "Oven", owned: true }] } });
    renderApp("/recipes/new");
    await userEvent.type(await screen.findByLabelText("Recipe name"), "Soup");
    await userEvent.type(screen.getByLabelText("Time (min)"), "25");
    await userEvent.type(screen.getByLabelText("Ingredient 1"), "Tomatoes");
    await userEvent.type(screen.getByLabelText("Quantity 1"), "0,5");
    await userEvent.type(screen.getByLabelText("Unit 1"), "kg");
    await userEvent.click(screen.getByRole("button", { name: "Add an ingredient" }));
    await userEvent.type(screen.getByLabelText("Step 1"), "Simmer.");
    await userEvent.click(await screen.findByRole("button", { name: "Oven" }));
    await userEvent.click(screen.getByRole("button", { name: "Save recipe" }));
    await waitFor(() => expect(s.called("POST /api/recipes")[0].body).toEqual({ name: "Soup", servings: 4, minutes: 25, kcal: null, steps: ["Simmer."], ingredients: [{ name: "Tomatoes", quantity: 0.5, unit: "kg", product_id: null, food_id: null }], utensils: ["Oven"], image_url: "" }));
    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("/recipes/5"));
  });

  it("exige un nom et un ingrédient", async () => {
    const s = signedInServer({ "GET /api/utensils": { body: [] } });
    renderApp("/recipes/new");
    await userEvent.click(await screen.findByRole("button", { name: "Save recipe" }));
    expect(await screen.findByText("A name is required")).toBeInTheDocument();
    expect(screen.getByText("Add at least one ingredient")).toBeInTheDocument();
    expect(s.called("POST /api/recipes")).toHaveLength(0);
  });

  it("relie un ingrédient à un aliment, puis à un produit précis", async () => {
    const s = signedInServer({
      "POST /api/recipes": ({ body }) => ({ status: 201, body: detail({ id: 5, ...body }) }), "GET /api/recipes/5": { body: detail({ id: 5 }) },
      "GET /api/utensils": { body: [] },
      "GET /api/foods": { body: [{ id: 3, name: "Beurre", staple: false, product_count: 2 }] },
      "GET /api/products": { body: { items: [{ id: 8, barcode: "1", name: "Beurre doux", brand: "Président", quantity: 250, unit: "g", nutri_score: null, image_url: "", source: "manual" }], total: 1 } },
    });
    renderApp("/recipes/new");
    await userEvent.type(await screen.findByLabelText("Recipe name"), "Gâteau");
    await userEvent.type(screen.getByLabelText("Ingredient 1"), "Beurre");
    await userEvent.click(screen.getByRole("button", { name: "Link ingredient 1 to a food or a product" }));
    const sheet = await screen.findByRole("dialog", { name: "Link “Beurre”" });
    await userEvent.click(await within(sheet).findByRole("button", { name: "Beurre" }));
    expect(await screen.findByText("Food: Beurre")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Change" }));
    const again = await screen.findByRole("dialog", { name: "Link “Beurre”" });
    await userEvent.click(within(again).getByRole("radio", { name: "A product" }));
    await userEvent.click(await within(again).findByRole("button", { name: /Beurre doux/ }));
    expect(await screen.findByText("Product: Beurre doux")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Save recipe" }));
    await waitFor(() => expect(s.called("POST /api/recipes")[0].body.ingredients).toEqual([{ name: "Beurre", quantity: null, unit: "", product_id: 8, food_id: null }]));
  });

  it("préremplit la modification", async () => {
    const s = signedInServer({ "GET /api/recipes/1": { body: detail() }, "GET /api/utensils": { body: [] }, "PUT /api/recipes/1": { body: detail() } });
    renderApp("/recipes/1/edit");
    expect(await screen.findByLabelText("Recipe name")).toHaveValue("Pasta al pomodoro");
    expect(screen.getByLabelText("Ingredient 2")).toHaveValue("Tomato");
    await userEvent.click(screen.getByRole("button", { name: "Save recipe" }));
    await waitFor(() => expect(s.called("PUT /api/recipes/1")[0].body.ingredients).toHaveLength(2));
  });
});

describe("Ustensiles", () => {
  const base = (extra: Parameters<typeof signedInServer>[0] = {}) => signedInServer({ "GET /api/utensils": { body: [{ id: 1, name: "Oven", owned: true }, { id: 2, name: "Wok", owned: false }] }, ...extra });

  it("enregistre chaque changement", async () => {
    const s = base({ "PUT /api/utensils/2": { body: { id: 2, name: "Wok", owned: true } } });
    renderApp("/settings/utensils");
    await userEvent.click(await screen.findByRole("switch", { name: "Wok" }));
    await waitFor(() => expect(s.called("PUT /api/utensils/2")[0].body).toEqual({ owned: true }));
  });

  it("ajoute un ustensile et affiche un doublon", async () => {
    const s = base({ "POST /api/utensils": { status: 409, body: { detail: "This utensil already exists." } } });
    renderApp("/settings/utensils");
    await userEvent.type(await screen.findByLabelText("Add a utensil"), "Wok");
    await userEvent.click(screen.getByRole("button", { name: "Add" }));
    await waitFor(() => expect(s.called("POST /api/utensils")[0].body).toEqual({ name: "Wok" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("already exists");
  });
});
