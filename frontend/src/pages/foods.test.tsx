import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { product, signedInServer } from "@/test/server";
import { renderApp } from "@/test/render";

const overview = (over: Record<string, unknown> = {}) => ({
  id: 1, name: "Beurre", staple: false, product_count: 2, aliases: ["butter"], taxonomy_id: "en:butter", total_amount: 750, total_unit: "g", min_amount: null, min_unit: null, low: false, parent: null,
  cheapest_product_id: 3, substitutes: [],
  products: [
    { id: 2, name: "Président", brand: "Président", quantity: 250, unit: "g", image_url: "", bought: true, last_bought: "2026-11-02", price: 2.5, unit_price: 10, unit_label: "/kg", store_name: "Nord" },
    { id: 3, name: "Grand format", brand: "", quantity: 1, unit: "kg", image_url: "", bought: false, last_bought: null, price: 8, unit_price: 8, unit_label: "/kg", store_name: "Nord" },
  ],
  ...over,
});
const detail = { id: 1, name: "Beurre", staple: false, product_count: 2, aliases: [], taxonomy_id: null };

describe("Aliments", () => {
  it("liste les aliments avec leur nombre de produits", async () => {
    signedInServer({ "GET /api/foods": { body: [{ id: 1, name: "Beurre", staple: true, product_count: 2 }] } });
    renderApp("/foods");
    const link = await screen.findByRole("link", { name: /Beurre/ });
    expect(link).toHaveAttribute("href", "/foods/1");
    expect(link).toHaveTextContent("2 products");
    expect(link).toHaveTextContent("Staple");
  });

  it("guide quand il n'y a encore rien", async () => {
    signedInServer({ "GET /api/foods": { body: [] } });
    renderApp("/foods");
    expect(await screen.findByText("No food yet")).toBeInTheDocument();
  });

  it("compare les marques au kilo et montre le stock total", async () => {
    signedInServer({ "GET /api/foods/1/overview": { body: overview() } });
    renderApp("/foods/1");
    expect(await screen.findByRole("heading", { name: "Beurre" })).toBeInTheDocument();
    expect(screen.getByText("750 g")).toBeInTheDocument();
    expect(screen.getByText("€10.00/kg")).toBeInTheDocument();
    expect(within(screen.getByRole("link", { name: /Grand format/ }).closest("li")!).getByText("Cheapest")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Président/ })).toHaveTextContent("bought 2 Nov");
  });

  it("marque un basique", async () => {
    const s = signedInServer({ "GET /api/foods/1/overview": { body: overview() }, "PUT /api/foods/1": { body: detail } });
    renderApp("/foods/1");
    await userEvent.click(await screen.findByRole("switch", { name: "Staple" }));
    await waitFor(() => expect(s.called("PUT /api/foods/1")[0].body).toEqual({ name: "Beurre", aliases: ["butter"], staple: true }));
  });

  it("fixe un seuil tous produits confondus, et le valide", async () => {
    const s = signedInServer({ "GET /api/foods/1/overview": { body: overview() }, "PUT /api/foods/1/minimum": { body: detail } });
    renderApp("/foods/1");
    const f = await screen.findByLabelText("Alert below");
    await userEvent.type(f, "abc");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Enter a number above 0")).toBeInTheDocument();
    await userEvent.clear(f);
    await userEvent.type(f, "0,5");
    await userEvent.selectOptions(screen.getByLabelText("Unit"), "kg");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(s.called("PUT /api/foods/1/minimum")[0].body).toEqual({ amount: 0.5, unit: "kg" }));
  });

  it("déclare un substitut à la main", async () => {
    const s = signedInServer({ "GET /api/foods/1/overview": { body: overview() }, "GET /api/foods": { body: [{ id: 5, name: "Margarine", staple: false, product_count: 0 }] }, "PUT /api/foods/1/substitutes": { body: detail } });
    renderApp("/foods/1");
    await userEvent.click(await screen.findByRole("button", { name: "Add a substitute" }));
    await userEvent.click(await within(await screen.findByRole("dialog")).findByRole("button", { name: "Margarine" }));
    await waitFor(() => expect(s.called("PUT /api/foods/1/substitutes")[0].body).toEqual({ food_ids: [5] }));
  });

  it("fusionne deux aliments", async () => {
    const s = signedInServer({ "GET /api/foods/1/overview": { body: overview() }, "GET /api/foods/5/overview": { body: overview({ id: 5, name: "Beurre doux" }) }, "GET /api/foods": { body: [{ id: 5, name: "Beurre doux", staple: false, product_count: 0 }] }, "POST /api/foods/1/merge": { body: detail } });
    renderApp("/foods/1");
    await userEvent.click(await screen.findByRole("button", { name: "Merge into another food" }));
    await userEvent.click(await within(await screen.findByRole("dialog")).findByRole("button", { name: "Beurre doux" }));
    await waitFor(() => expect(s.called("POST /api/foods/1/merge")[0].body).toEqual({ into_id: 5 }));
    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("/foods/5"));
  });

  it("fusionne deux produits en doublon", async () => {
    const s = signedInServer({ "GET /api/foods/1/overview": { body: overview() }, "POST /api/products/2/merge": { body: null } });
    renderApp("/foods/1");
    await userEvent.click(await screen.findByRole("button", { name: "Merge Président" }));
    const d = await screen.findByRole("dialog", { name: "Same product as Président?" });
    await userEvent.click(within(d).getByRole("button", { name: /Grand format/ }));
    await waitFor(() => expect(s.called("POST /api/products/2/merge")[0].body).toEqual({ into_id: 3 }));
  });

  it("indique quand l'aliment n'existe pas", async () => {
    signedInServer({ "GET /api/foods/1/overview": { status: 404, body: { detail: "Food not found." } } });
    renderApp("/foods/1");
    expect(await screen.findByText("Food not found")).toBeInTheDocument();
  });
});

describe("Aliment d'un produit", () => {
  it("montre l'aliment sur la fiche et permet d'en changer", async () => {
    const s = signedInServer({ "GET /api/products/1": { body: product({ food: { id: 1, name: "Beurre" }, food_certain: true }) }, "GET /api/foods": { body: [{ id: 5, name: "Margarine", staple: false, product_count: 0 }] }, "PUT /api/products/1/food": { body: { food: { id: 5, name: "Margarine" }, food_certain: true } } });
    renderApp("/products/1");
    expect(await screen.findByRole("link", { name: "Beurre" })).toHaveAttribute("href", "/foods/1");
    await userEvent.click(screen.getByRole("button", { name: "Change the food" }));
    await userEvent.click(await within(await screen.findByRole("dialog")).findByRole("button", { name: "Margarine" }));
    await waitFor(() => expect(s.called("PUT /api/products/1/food")[0].body).toEqual({ food_id: 5 }));
  });
});

const CODE = "3017620422003";
const scan = async () => {
  renderApp("/scan");
  await userEvent.click(await screen.findByRole("button", { name: "Enter the code manually" }));
  const d = await screen.findByRole("dialog", { name: "Enter a barcode" });
  await userEvent.type(within(d).getByLabelText("Barcode"), CODE);
  await userEvent.click(within(d).getByRole("button", { name: "Look up" }));
  return screen.findByRole("dialog", { name: "Product found" });
};
const need = (over: Record<string, unknown> = {}) => ({ list_id: 4, list_name: "Samedi", item_id: 9, item_name: "Beurre", needed_amount: 500, needed_unit: "g", packs: 2, leftover_amount: null, leftover_unit: null, uncertain: false, ...over });

describe("Le scan remplace l'aliment", () => {
  const found = product({ id: 5, name: "Président", quantity: 250, unit: "g", food: { id: 1, name: "Beurre" }, food_certain: true });

  it("dit combien en prendre et préremplit la quantité", async () => {
    signedInServer({ "GET /api/products/lookup": { body: found }, "GET /api/products/5/list-needs": { body: [need()] } });
    const d = await scan();
    expect(await within(d).findByText("Take 2 to cover the 500 g")).toBeInTheDocument();
    await waitFor(() => expect(within(d).getByLabelText("Quantity")).toHaveValue("2"));
  });

  it("dit quand un seul suffit, et ce qu'il restera", async () => {
    signedInServer({ "GET /api/products/lookup": { body: found }, "GET /api/products/5/list-needs": { body: [need({ packs: 1, leftover_amount: 500, leftover_unit: "g" })] } });
    expect(await within(await scan()).findByText("1 is enough, 500 g will remain")).toBeInTheDocument();
  });

  it("signale un calcul à vérifier", async () => {
    signedInServer({ "GET /api/products/lookup": { body: found }, "GET /api/products/5/list-needs": { body: [need({ uncertain: true })] } });
    expect(await within(await scan()).findByText(/To check/)).toBeInTheDocument();
  });

  it("remplace la ligne de la liste", async () => {
    const s = signedInServer({ "GET /api/products/lookup": { body: found }, "GET /api/products/5/list-needs": { body: [need()] }, "POST /api/lists/4/items/9/replace": { body: {} } });
    const d = await scan();
    await userEvent.click(await within(d).findByRole("button", { name: "Replace Beurre on Samedi" }));
    await waitFor(() => expect(s.called("POST /api/lists/4/items/9/replace")[0].body).toEqual({ product_id: 5, quantity: 2 }));
    expect(await screen.findByText("Beurre replaced")).toBeInTheDocument();
  });
});

describe("Aliment deviné au scan", () => {
  it("demande seulement en cas de doute", async () => {
    const s = signedInServer({ "GET /api/products/lookup": { body: product({ id: 5, name: "Nutella", food: null, food_certain: false }) }, "GET /api/foods/guess": { body: { food: null, certain: false, candidates: [{ id: 7, name: "Pâte à tartiner" }] } }, "PUT /api/products/5/food": { body: { food: { id: 7, name: "Pâte à tartiner" }, food_certain: true } } });
    const d = await scan();
    expect(within(d).getByText("Which food is this?")).toBeInTheDocument();
    await userEvent.click(await within(d).findByRole("button", { name: "Pâte à tartiner" }));
    await waitFor(() => expect(s.called("PUT /api/products/5/food")[0].body).toEqual({ food_id: 7 }));
    await waitFor(() => expect(within(d).queryByText("Which food is this?")).not.toBeInTheDocument());
  });

  it("ne demande rien quand c'est sûr", async () => {
    signedInServer({ "GET /api/products/lookup": { body: product({ id: 5, food: { id: 1, name: "Beurre" }, food_certain: true }) } });
    const d = await scan();
    expect(within(d).getByText("Beurre")).toBeInTheDocument();
    expect(within(d).queryByText("Which food is this?")).not.toBeInTheDocument();
  });
});
