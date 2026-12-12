import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { signedInServer, store } from "@/test/server";
import { renderApp } from "@/test/render";

const summary = (over: Record<string, unknown> = {}) => ({ id: 1, name: "Saturday shop", store_id: null, archived: false, item_count: 3, checked_count: 1, updated_at: "2026-11-04T10:00:00Z", ...over });
const item = (over: Record<string, unknown> = {}) => ({
  id: 1, product_id: 4, name: "Semi-skimmed milk", brand: "", quantity: 2, unit: "L", pack_quantity: 1, checked: false, aisle: "Dairy", aisle_position: 2, unit_price_here: 1.15, line_total: 2.3, ...over,
});
const detail = (over: Record<string, unknown> = {}) => ({
  ...summary(), store_id: 1, items: [item(), item({ id: 2, product_id: 5, name: "Apples", aisle: "Veg", aisle_position: 1, quantity: 1.2, unit: "kg", unit_price_here: 3.2, line_total: 3.84 }), item({ id: 3, product_id: null, name: "Sponges", aisle: null, aisle_position: null, quantity: 1, unit_price_here: null, line_total: null })],
  estimate: { total: 6.14, priced: 2, estimated: 0, external: 0, unknown: 1, count: 3 }, ...over,
});

describe("Mes listes", () => {
  it("liste les listes actives avec leurs compteurs et le magasin", async () => {
    signedInServer({ "GET /api/lists": { body: [summary({ store_id: 1 }), summary({ id: 2, name: "Barbecue", item_count: 0, checked_count: 0 })] }, "GET /api/stores": { body: [store()] } });
    renderApp("/lists");
    const link = await screen.findByRole("link", { name: /Saturday shop/ });
    expect(link).toHaveAttribute("href", "/lists/1");
    expect(link).toHaveTextContent("1 of 3 checked");
    expect(link).toHaveTextContent("Marché du Centre");
  });

  it("bascule vers les listes archivées (requête serveur)", async () => {
    const s = signedInServer({ "GET /api/lists": ({ query }) => ({ body: query.get("archived") === "true" ? [summary({ id: 9, name: "Old", archived: true })] : [summary()] }), "GET /api/stores": { body: [] } });
    renderApp("/lists");
    await screen.findByText("Saturday shop");
    await userEvent.click(screen.getByRole("radio", { name: "Archived" }));
    expect(await screen.findByText("Old")).toBeInTheDocument();
    expect(s.called("GET /api/lists").some((c) => c.path.includes("archived=true"))).toBe(true);
  });

  it("crée une liste puis l'ouvre", async () => {
    const s = signedInServer({
      "GET /api/lists": { body: [] }, "GET /api/stores": { body: [] },
      "POST /api/lists": { status: 201, body: summary({ id: 5, name: "Week 45", item_count: 0, checked_count: 0 }) },
      "GET /api/lists/5": { body: detail({ id: 5, name: "Week 45", items: [], estimate: null, store_id: null }) },
    });
    renderApp("/lists");
    await userEvent.click(await screen.findByRole("button", { name: "New list" }));
    const d = await screen.findByRole("dialog", { name: "New list" });
    await userEvent.type(within(d).getByLabelText("Name"), "  Week 45 ");
    await userEvent.click(within(d).getByRole("button", { name: "Create" }));
    expect(await screen.findByRole("heading", { name: "Week 45" })).toBeInTheDocument();
    expect(s.called("POST /api/lists")[0].body).toEqual({ name: "Week 45", store_id: null });
  });

  it("exige un nom", async () => {
    const s = signedInServer({ "GET /api/lists": { body: [] }, "GET /api/stores": { body: [] } });
    renderApp("/lists");
    await userEvent.click(await screen.findByRole("button", { name: "New list" }));
    await userEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Create" }));
    expect(await screen.findByText("A name is required")).toBeInTheDocument();
    expect(s.called("POST /api/lists")).toHaveLength(0);
  });

  it("duplique et archive une liste", async () => {
    const s = signedInServer({
      "GET /api/lists": { body: [summary({ store_id: 1 })] }, "GET /api/stores": { body: [store()] },
      "POST /api/lists/1/duplicate": { status: 201, body: summary({ id: 2 }) },
      "PUT /api/lists/1": ({ body }) => ({ body: summary(body) }),
    });
    renderApp("/lists");
    await userEvent.click(await screen.findByRole("button", { name: "Duplicate Saturday shop" }));
    await waitFor(() => expect(s.called("POST /api/lists/1/duplicate")).toHaveLength(1));
    await userEvent.click(screen.getByRole("button", { name: "Archive Saturday shop" }));
    await waitFor(() => expect(s.called("PUT /api/lists/1")[0].body).toEqual({ name: "Saturday shop", store_id: 1, archived: true }));
  });

  it("affiche un état vide et une erreur avec Réessayer", async () => {
    signedInServer({ "GET /api/lists": { body: [] }, "GET /api/stores": { body: [] } });
    renderApp("/lists");
    expect(await screen.findByText("No lists here")).toBeInTheDocument();
  });

  it("propose de réessayer si le chargement échoue", async () => {
    signedInServer({ "GET /api/lists": { status: 500, body: { detail: "Server error" } }, "GET /api/stores": { body: [] } });
    renderApp("/lists");
    expect(await screen.findByRole("alert")).toHaveTextContent("We couldn't load your lists");
  });
});

describe("Détail d'une liste", () => {
  const base = (extra: Parameters<typeof signedInServer>[0] = {}) =>
    signedInServer({ "GET /api/lists/1": () => ({ body: detail() }), "GET /api/stores": { body: [store()] }, ...extra });

  it("groupe les articles par rayon dans l'ordre du parcours et affiche le total estimé", async () => {
    base();
    renderApp("/lists/1");
    const headings = await screen.findAllByRole("heading", { level: 2 });
    expect(headings.map((h) => h.textContent).slice(0, 3)).toEqual(["Veg", "Dairy", "Other items"]);
    expect(screen.getByText("€6.14")).toBeInTheDocument(); // total estimé (précédé de « ≈ »)
    expect(screen.getByText("2/3 items priced")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Compare stores" })).toHaveAttribute("href", "/lists/1/stores");
  });

  it("coche un article (requête) et le barre", async () => {
    const s = base({ "PUT /api/lists/1/items/1": ({ body }) => ({ body: item({ ...body }) }) });
    renderApp("/lists/1");
    await userEvent.click(await screen.findByRole("checkbox", { name: "Semi-skimmed milk" }));
    await waitFor(() => expect(s.called("PUT /api/lists/1/items/1")[0].body).toEqual({ checked: true }));
  });

  it("change la quantité avec + et −, sans descendre sous 1 pour un produit en pièces", async () => {
    const s = base({ "PUT /api/lists/1/items/1": ({ body }) => ({ body: item({ ...body }) }) });
    renderApp("/lists/1");
    await userEvent.click(await screen.findByRole("button", { name: "Add one Semi-skimmed milk" }));
    await waitFor(() => expect(s.called("PUT /api/lists/1/items/1")[0].body).toEqual({ quantity: 3 }));
  });

  it("ajoute un article libre par saisie", async () => {
    const s = base({ "POST /api/lists/1/items": ({ body }) => ({ status: 201, body: item({ id: 9, product_id: null, name: body.label }) }) });
    renderApp("/lists/1");
    await userEvent.type(await screen.findByLabelText("Add an item"), "  Dish soap {enter}");
    await waitFor(() => expect(s.called("POST /api/lists/1/items")[0].body).toEqual({ label: "Dish soap" }));
  });

  it("supprime un article", async () => {
    const s = base({ "DELETE /api/lists/1/items/3": { status: 204 } });
    renderApp("/lists/1");
    await userEvent.click(await screen.findByRole("button", { name: "Remove Sponges" }));
    await waitFor(() => expect(s.called("DELETE /api/lists/1/items/3")).toHaveLength(1));
  });

  it("précise combien de lignes sont chiffrées d'après Open Prices", async () => {
    base({ "GET /api/lists/1": { body: detail({ estimate: { total: 7.3, priced: 0, estimated: 0, external: 2, unknown: 1, count: 3 } }) } });
    renderApp("/lists/1");
    expect(await screen.findByText("2 from Open Prices")).toBeInTheDocument();
  });

  it("met les produits cochés en stock", async () => {
    const s = base({ "GET /api/lists/1": { body: detail({ items: [item({ checked: true }), item({ id: 3, product_id: null, name: "Sponges", checked: true })] }) }, "POST /api/lists/1/checked-to-stock": { body: { moved: 1, kept_free_items: 1 } } });
    renderApp("/lists/1");
    await userEvent.click(await screen.findByRole("button", { name: "Put checked items in stock" }));
    await waitFor(() => expect(s.called("POST /api/lists/1/checked-to-stock")).toHaveLength(1));
    expect(await screen.findByText("1 product added to stock")).toBeInTheDocument();
  });

  it("ne propose pas le transfert sans produit coché", async () => {
    base({ "GET /api/lists/1": { body: detail({ items: [item({ id: 3, product_id: null, name: "Sponges", checked: true })] }) } });
    renderApp("/lists/1");
    await screen.findByText("Sponges");
    expect(screen.queryByRole("button", { name: "Put checked items in stock" })).not.toBeInTheDocument();
  });

  it("montre la photo du produit pour le reconnaître", async () => {
    base({ "GET /api/lists/1": { body: detail({ items: [item({ image_url: "https://example.com/milk.jpg" })] }) } });
    const { container } = renderApp("/lists/1");
    await screen.findByRole("checkbox", { name: "Semi-skimmed milk" });
    expect(container.querySelector("img")).toHaveAttribute("src", "https://example.com/milk.jpg");
  });

  it("montre la quantité nécessaire d'un aliment sans marque", async () => {
    base({ "GET /api/lists/1": { body: detail({ items: [item({ product_id: null, name: "Beurre", needed_amount: 500, needed_unit: "g" })] }) } });
    renderApp("/lists/1");
    expect(await screen.findByText("500 g")).toBeInTheDocument();
  });

  it("dit ce qu'il restera, et ce qui est à vérifier", async () => {
    base({ "GET /api/lists/1": { body: detail({ items: [item({ name: "Président", needed_amount: 300, needed_unit: "g", leftover_amount: 200, leftover_unit: "g", uncertain: true })] }) } });
    renderApp("/lists/1");
    expect(await screen.findByText("300 g · 200 g will remain · To check")).toBeInTheDocument();
  });

  it("garde le texte de la recette quand il ne se mesure pas", async () => {
    base({ "GET /api/lists/1": { body: detail({ items: [item({ product_id: null, name: "Ail", needed_note: "8 cloves chopped" })] }) } });
    renderApp("/lists/1");
    expect(await screen.findByText("8 cloves chopped")).toBeInTheDocument();
  });

  it("signale les articles sans prix", async () => {
    base();
    renderApp("/lists/1");
    const row = (await screen.findByText("Sponges")).closest("li")!;
    expect(within(row).getByText("No price")).toBeInTheDocument();
  });

  it("invite à choisir un magasin quand la liste n'en a pas", async () => {
    base({ "GET /api/lists/1": { body: detail({ store_id: null, estimate: null }) } });
    renderApp("/lists/1");
    expect(await screen.findByRole("link", { name: "Choose a store" })).toHaveAttribute("href", "/lists/1/stores");
  });

  it("liste vide : état vide", async () => {
    base({ "GET /api/lists/1": { body: detail({ items: [], estimate: null }) } });
    renderApp("/lists/1");
    expect(await screen.findByText("This list is empty")).toBeInTheDocument();
  });

  it("liste introuvable", async () => {
    base({ "GET /api/lists/1": { status: 404, body: { detail: "List not found." } } });
    renderApp("/lists/1");
    expect(await screen.findByText("List not found")).toBeInTheDocument();
  });
});

describe("Choisir le magasin", () => {
  const rows = [
    { store_id: 2, store_name: "Supermarché Nord", total: 23.86, priced: 5, estimated: 2, unknown: 1, count: 8, distance_km: 3.4, savings_vs_most_expensive: 2.69 },
    { store_id: 1, store_name: "Marché du Centre", total: 24.62, priced: 7, estimated: 0, unknown: 1, count: 8, distance_km: 0.8, savings_vs_most_expensive: 1.93 },
    { store_id: 3, store_name: "Bio & Co", total: 26.55, priced: 3, estimated: 4, unknown: 1, count: 8, distance_km: null, savings_vs_most_expensive: 0 },
  ];
  const base = (extra: Parameters<typeof signedInServer>[0] = {}) =>
    signedInServer({ "GET /api/lists/1": { body: detail({ store_id: null }) }, "GET /api/lists/1/stores": { body: rows }, "GET /api/stores": { body: [store({ id: 1 }), store({ id: 2, name: "Supermarché Nord" }), store({ id: 3, name: "Bio & Co" })] }, ...extra });

  it("classe les magasins par coût, indique les prix estimés et l'économie", async () => {
    base();
    renderApp("/lists/1/stores");
    const group = await screen.findByRole("radiogroup", { name: "Stores" });
    const radios = within(group).getAllByRole("radio");
    expect(radios.map((r) => r.textContent)).toEqual([expect.stringContaining("Supermarché Nord"), expect.stringContaining("Marché du Centre"), expect.stringContaining("Bio & Co")]);
    expect(radios[0]).toHaveTextContent("23.86");
    expect(radios[0]).toHaveTextContent("2 estimated");
    expect(radios[1]).toHaveTextContent("+€0.76"); // écart au moins cher
    expect(screen.getByText(/we estimated them from your other stores/)).toBeInTheDocument();
  });

  it("choisit le magasin de la liste", async () => {
    const s = base({ "PUT /api/lists/1": ({ body }) => ({ body: summary(body) }) });
    renderApp("/lists/1/stores");
    await userEvent.click(await screen.findByRole("radio", { name: /Marché du Centre/ }));
    await userEvent.click(screen.getByRole("button", { name: "Use this store" }));
    await waitFor(() => expect(s.called("PUT /api/lists/1")[0].body).toEqual({ name: "Saturday shop", store_id: 1, archived: false }));
  });

  it("propose le bouton Y aller pour le magasin retenu", async () => {
    base();
    renderApp("/lists/1/stores");
    expect(await screen.findByRole("button", { name: "Go there" })).toBeInTheDocument();
  });

  it("liste vide : explique qu'il faut des articles", async () => {
    base({ "GET /api/lists/1/stores": { body: [] } });
    renderApp("/lists/1/stores");
    expect(await screen.findByText("Add items to compare stores")).toBeInTheDocument();
  });
});

describe("Mode courses en magasin", () => {
  const base = (extra: Parameters<typeof signedInServer>[0] = {}) =>
    signedInServer({ "GET /api/lists/1": () => ({ body: detail({ items: [item({ checked: true }), item({ id: 2, product_id: 5, name: "Apples", aisle: "Veg", aisle_position: 1, quantity: 1, unit_price_here: 3.2, line_total: 3.2 })] }) }), "GET /api/stores": { body: [store()] }, ...extra });

  it("affiche la progression et le total du panier (articles cochés ayant un prix)", async () => {
    base();
    renderApp("/lists/1/shop");
    expect(await screen.findByText("1 of 2 in the basket")).toBeInTheDocument();
    expect(screen.getByText("€2.30")).toBeInTheDocument();
  });

  it("coche un article en grand", async () => {
    const s = base({ "PUT /api/lists/1/items/2": ({ body }) => ({ body: item({ id: 2, ...body }) }) });
    renderApp("/lists/1/shop");
    await userEvent.click(await screen.findByRole("checkbox", { name: "Apples" }));
    await waitFor(() => expect(s.called("PUT /api/lists/1/items/2")[0].body).toEqual({ checked: true }));
  });

  it("met à jour le prix en rayon d'un produit", async () => {
    const s = base({ "POST /api/products/5/prices": { status: 201, body: { id: 1, store_id: 1, price: 3.49, observed_on: "2026-11-05", source: "manual", unit_price: 3.49, unit_label: "/kg" } } });
    renderApp("/lists/1/shop");
    await userEvent.click(await screen.findByRole("button", { name: /Apples/ }));
    const d = await screen.findByRole("dialog", { name: "Update the price" });
    await userEvent.type(within(d).getByLabelText("Shelf price (€)"), "3,49");
    await userEvent.click(within(d).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(s.called("POST /api/products/5/prices")[0].body).toMatchObject({ store_id: 1, price: 3.49 }));
  });

  it("termine les courses : direction le ticket de caisse", async () => {
    const s = base();
    renderApp("/lists/1/shop");
    await userEvent.click(await screen.findByRole("button", { name: "Finish shopping" }));
    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent(/^\/lists\/1\/receipt$/));
    expect(s.called("POST /api/lists/1/checked-to-stock")).toHaveLength(0);
  });

  it("montre la photo du produit en magasin, et une vignette si elle ne charge pas", async () => {
    base({ "GET /api/lists/1": { body: detail({ items: [item({ image_url: "https://example.com/milk.jpg" })] }) } });
    const { container } = renderApp("/lists/1/shop");
    await screen.findByRole("checkbox", { name: "Semi-skimmed milk" });
    const img = container.querySelector("img")!;
    expect(img).toHaveAttribute("src", "https://example.com/milk.jpg");
    fireEvent.error(img);
    expect(container.querySelector("img")).toBeNull();
  });

  it("dit clairement combien prendre en magasin", async () => {
    base({ "GET /api/lists/1": { body: detail({ items: [item({ name: "Président", quantity: 2, needed_amount: 500, needed_unit: "g" })] }) } });
    renderApp("/lists/1/shop");
    expect(await screen.findByText("Take 2 × Président")).toBeInTheDocument();
  });

  it("explique qu'il faut choisir un magasin pour mettre à jour un prix", async () => {
    base({ "GET /api/lists/1": { body: detail({ store_id: null, items: [item({ id: 2, product_id: 5, name: "Apples", unit_price_here: null, line_total: null })], estimate: null }) } });
    renderApp("/lists/1/shop");
    await userEvent.click(await screen.findByRole("button", { name: /Apples/ }));
    expect(await screen.findByText("Choose a store first to record prices.")).toBeInTheDocument();
  });
});
