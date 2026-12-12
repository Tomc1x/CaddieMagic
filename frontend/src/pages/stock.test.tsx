import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { product, signedInServer } from "@/test/server";
import { renderApp } from "@/test/render";

const line = (over: Record<string, unknown> = {}) => ({
  id: 1, product_id: 4, name: "Semi-skimmed milk", brand: "Marque Verte", unit: "L", pack_quantity: 1, image_url: "", quantity: 2, place: "Fridge",
  expires_on: null, min_quantity: 0, low: false, expired: false, expiring_soon: false, ...over,
});

describe("Stock du foyer", () => {
  it("groupe par emplacement (non rangés en dernier), avec conditionnement et lien vers le détail", async () => {
    signedInServer({ "GET /api/stock": { body: [line({ id: 3, name: "Tea", place: "" }), line(), line({ id: 2, product_id: 5, name: "Pasta", unit: "g", pack_quantity: 500, place: "Pantry", quantity: 3 })] } });
    renderApp("/stock");
    const headings = await screen.findAllByRole("heading", { level: 2 });
    expect(headings.map((h) => h.textContent)).toEqual(["Fridge", "Pantry", "Not sorted"]);
    const pasta = screen.getByRole("link", { name: /Pasta/ });
    expect(pasta).toHaveAttribute("href", "/stock/2");
    expect(pasta).toHaveTextContent("500 g");
    expect(screen.getByText("3 products at home")).toBeInTheDocument();
  });

  it("accorde le compteur au singulier", async () => {
    signedInServer({ "GET /api/stock": { body: [line()] } });
    renderApp("/stock");
    expect(await screen.findByText("1 product at home")).toBeInTheDocument();
  });

  it("signale ce qui est périmé, bientôt périmé ou en stock bas", async () => {
    signedInServer({ "GET /api/stock": { body: [line({ name: "A", expired: true, expires_on: "2026-11-01" }), line({ id: 2, name: "B", expiring_soon: true, expires_on: "2026-11-07" }), line({ id: 3, name: "C", low: true })] } });
    renderApp("/stock");
    expect(within((await screen.findByText("A")).closest("li")!).getByText(/Expired/)).toBeInTheDocument();
    expect(within(screen.getByText("B").closest("li")!).getByText(/7 Nov/)).toBeInTheDocument();
    expect(within(screen.getByText("C").closest("li")!).getByText("Low")).toBeInTheDocument();
  });

  it("filtre côté serveur sans changer le nombre total de produits", async () => {
    const s = signedInServer({ "GET /api/stock": ({ query }) => ({ body: query.get("filter") === "low" ? [line({ name: "Only low", low: true })] : [line(), line({ id: 2, name: "Other" })] }) });
    renderApp("/stock");
    await screen.findByText("Semi-skimmed milk");
    await userEvent.click(screen.getByRole("radio", { name: "Low stock" }));
    expect(await screen.findByText("Only low")).toBeInTheDocument();
    expect(s.called("GET /api/stock").some((c) => c.path.includes("filter=low"))).toBe(true);
    expect(screen.getByText("2 products at home")).toBeInTheDocument();
  });

  it("regroupe par aliment, toutes marques confondues", async () => {
    signedInServer({ "GET /api/stock": { body: [line()] }, "GET /api/stock/foods": { body: [{ food_id: 1, name: "Beurre", total_amount: 1500, total_unit: "g", product_count: 2, min_amount: 2000, low: true }] } });
    renderApp("/stock");
    await userEvent.click(await screen.findByRole("radio", { name: "By food" }));
    const link = await screen.findByRole("link", { name: /Beurre/ });
    expect(link).toHaveAttribute("href", "/foods/1");
    expect(link).toHaveTextContent("1.5 kg");
    expect(link).toHaveTextContent("Low");
  });

  it("ajuste la quantité d'un geste, et bloque le moins à zéro", async () => {
    const s = signedInServer({ "GET /api/stock": { body: [line(), line({ id: 2, name: "Empty", quantity: 0 })] }, "POST /api/stock/1/adjust": ({ body }) => ({ body: line({ quantity: 2 + body.delta }) }) });
    renderApp("/stock");
    await userEvent.click(await screen.findByRole("button", { name: "Use one Semi-skimmed milk" }));
    await waitFor(() => expect(s.called("POST /api/stock/1/adjust")[0].body).toEqual({ delta: -1 }));
    await userEvent.click(screen.getByRole("button", { name: "Add one Semi-skimmed milk" }));
    await waitFor(() => expect(s.called("POST /api/stock/1/adjust")[1].body).toEqual({ delta: 1 }));
    expect(screen.getByRole("button", { name: "Use one Empty" })).toBeDisabled();
  });

  it("affiche une erreur si l'ajustement échoue", async () => {
    signedInServer({ "GET /api/stock": { body: [line()] }, "POST /api/stock/1/adjust": { status: 404, body: { detail: "Stock item not found." } } });
    renderApp("/stock");
    await userEvent.click(await screen.findByRole("button", { name: "Use one Semi-skimmed milk" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Stock item not found.");
  });

  it("ajoute un produit : recherche, choix, quantité, emplacement, péremption", async () => {
    const s = signedInServer({
      "GET /api/stock": { body: [] },
      "GET /api/products": { body: { items: [product({ id: 9, name: "Nutella" })], total: 1 } },
      "POST /api/stock": ({ body }) => ({ status: 201, body: line({ id: 7, ...body }) }),
    });
    renderApp("/stock");
    await userEvent.click(await screen.findByRole("button", { name: "Add to stock" }));
    const d = await screen.findByRole("dialog", { name: "Add to stock" });
    await userEvent.type(within(d).getByLabelText("Search products"), "nut");
    await waitFor(() => expect(s.called("GET /api/products").some((c) => c.path.includes("q=nut"))).toBe(true));
    await userEvent.click(await within(d).findByRole("button", { name: /Nutella/ }));
    await userEvent.clear(within(d).getByLabelText("Quantity"));
    await userEvent.type(within(d).getByLabelText("Quantity"), "1,5");
    await userEvent.type(within(d).getByLabelText("Location"), " Pantry ");
    await userEvent.type(within(d).getByLabelText("Expiry date"), "2027-02-01");
    await userEvent.click(within(d).getByRole("button", { name: "Add" }));
    await waitFor(() => expect(s.called("POST /api/stock")[0].body).toEqual({ product_id: 9, quantity: 1.5, place: "Pantry", expires_on: "2027-02-01" }));
    expect(await screen.findByText("Added to stock")).toBeInTheDocument();
  });

  it("refuse une quantité invalide", async () => {
    const s = signedInServer({ "GET /api/stock": { body: [] }, "GET /api/products": { body: { items: [product({ id: 9, name: "Nutella" })], total: 1 } } });
    renderApp("/stock");
    await userEvent.click(await screen.findByRole("button", { name: "Add to stock" }));
    const d = await screen.findByRole("dialog");
    await userEvent.click(await within(d).findByRole("button", { name: /Nutella/ }));
    await userEvent.clear(within(d).getByLabelText("Quantity"));
    await userEvent.type(within(d).getByLabelText("Quantity"), "0");
    await userEvent.click(within(d).getByRole("button", { name: "Add" }));
    expect(await within(d).findByText("Enter a quantity above 0 and below 1000, with at most 3 decimals")).toBeInTheDocument();
    expect(s.called("POST /api/stock")).toHaveLength(0);
  });

  it("guide vers le scan quand la recherche ne trouve rien", async () => {
    signedInServer({ "GET /api/stock": { body: [] }, "GET /api/products": { body: { items: [], total: 0 } } });
    renderApp("/stock");
    await userEvent.click(await screen.findByRole("button", { name: "Add to stock" }));
    const d = await screen.findByRole("dialog");
    expect(await within(d).findByText("No product found")).toBeInTheDocument();
    expect(within(d).getByRole("link", { name: "Scan a product" })).toHaveAttribute("href", "/scan");
  });

  it("distingue un stock vide d'un filtre sans résultat", async () => {
    signedInServer({ "GET /api/stock": ({ query }) => ({ body: query.get("filter") ? [] : [line()] }) });
    renderApp("/stock");
    await userEvent.click(await screen.findByRole("radio", { name: "Expiring soon" }));
    expect(await screen.findByText("Nothing here")).toBeInTheDocument();
  });

  it("indique un stock vide", async () => {
    const s = signedInServer({ "GET /api/stock": { body: [] } });
    renderApp("/stock");
    expect(await screen.findByText("Your stock is empty")).toBeInTheDocument();
    expect(s.called("GET /api/stock")).toHaveLength(1);
  });

  it("propose de réessayer si le chargement échoue", async () => {
    signedInServer({ "GET /api/stock": { status: 500, body: { detail: "Server error" } } });
    renderApp("/stock");
    expect(await screen.findByRole("alert")).toHaveTextContent("We couldn't load your stock");
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });
});

describe("Détail d'un article", () => {
  const base = (extra: Parameters<typeof signedInServer>[0] = {}) =>
    signedInServer({
      "GET /api/stock/1": { body: line({ expires_on: "2026-12-01", min_quantity: 1 }) },
      "GET /api/stock/1/movements": { body: [{ id: 2, delta: -1, reason: "used", created_at: "2026-11-05T10:00:00Z" }, { id: 1, delta: 3, reason: "from_list", created_at: "2026-11-01T10:00:00Z" }] },
      "PUT /api/stock/1": ({ body }) => ({ body: line(body) }),
      ...extra,
    });

  it("montre le dernier prix payé, avec un lien vers le ticket", async () => {
    signedInServer({
      "GET /api/stock/1": { body: line({ last_paid: { unit_price: 1.15, purchased_on: "2026-12-01", store_name: "Marché du Centre", receipt_id: 9 } }) },
      "GET /api/stock/1/movements": { body: [] },
    });
    renderApp("/stock/1");
    expect(await screen.findByText("Price paid")).toBeInTheDocument();
    expect(screen.getByText(/1[.,]15/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Marché du Centre/ })).toHaveAttribute("href", "/receipts/9");
  });

  it("invite à scanner un ticket quand aucun prix n'est connu", async () => {
    signedInServer({ "GET /api/stock/1": { body: line({ last_paid: null }) }, "GET /api/stock/1/movements": { body: [] } });
    renderApp("/stock/1");
    expect(await screen.findByText(/scan the receipt of your next shopping/)).toBeInTheDocument();
  });

  it("affiche l'article et son historique", async () => {
    base();
    renderApp("/stock/1");
    expect(await screen.findByRole("heading", { name: "Semi-skimmed milk" })).toBeInTheDocument();
    expect(screen.getByLabelText("Left (ml)")).toHaveValue("2000");
    expect(screen.getByText("2 packs")).toBeInTheDocument();
    expect(screen.getByLabelText("Expiry date")).toHaveValue("2026-12-01");
    expect(screen.getByLabelText("Alert below (ml)")).toHaveValue("1000");
    expect(await screen.findByText("From a shopping list")).toBeInTheDocument();
    expect(screen.getByText("−1")).toBeInTheDocument();
    expect(screen.getByText("+3")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View the product" })).toHaveAttribute("href", "/products/4");
  });

  it("enregistre les modifications, y compris le retrait de la date", async () => {
    const s = base();
    renderApp("/stock/1");
    const qty = await screen.findByLabelText("Left (ml)");
    await userEvent.clear(qty);
    await userEvent.type(qty, "1500");
    await userEvent.clear(screen.getByLabelText("Location"));
    await userEvent.type(screen.getByLabelText("Location"), "Cellar");
    await userEvent.clear(screen.getByLabelText("Expiry date"));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(s.called("PUT /api/stock/1")[0].body).toEqual({ amount: 1500, place: "Cellar", expires_on: null, min_amount: 1000 }));
    expect(await screen.findByText("Saved")).toBeInTheDocument();
  });

  it("valide les nombres et affiche les conflits du serveur", async () => {
    const s = base({ "PUT /api/stock/1": { status: 409, body: { detail: "This product is already in the stock at that place." } } });
    renderApp("/stock/1");
    const qty = await screen.findByLabelText("Left (ml)");
    await userEvent.clear(qty);
    await userEvent.type(qty, "abc");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Enter a number of 0 or more, with at most 3 decimals")).toBeInTheDocument();
    expect(s.called("PUT /api/stock/1")).toHaveLength(0);
    await userEvent.clear(qty);
    await userEvent.type(qty, "2");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("already in the stock");
  });

  it("ajoute le produit à une liste", async () => {
    const s = base({ "GET /api/lists": { body: [{ id: 1, name: "Saturday shop", store_id: null, archived: false, item_count: 0, checked_count: 0, updated_at: "2026-11-05T10:00:00Z" }] }, "POST /api/lists/1/items": { status: 201, body: {} } });
    renderApp("/stock/1");
    await userEvent.click(await screen.findByRole("button", { name: "Add to list" }));
    const d = await screen.findByRole("dialog", { name: "Add to a list" });
    await userEvent.click(await within(d).findByRole("button", { name: /Saturday shop/ }));
    await waitFor(() => expect(s.called("POST /api/lists/1/items")[0].body).toEqual({ product_id: 4, quantity: 1 }));
  });

  it("supprime après confirmation et revient au stock", async () => {
    const s = base({ "DELETE /api/stock/1": { status: 204 }, "GET /api/stock": { body: [] } });
    renderApp("/stock/1");
    await userEvent.click(await screen.findByRole("button", { name: "Remove from stock" }));
    const d = await screen.findByRole("dialog", { name: "Remove Semi-skimmed milk from stock?" });
    await userEvent.click(within(d).getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(s.called("DELETE /api/stock/1")).toHaveLength(1));
    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent(/^\/stock$/));
  });

  it("indique quand l'article n'existe pas", async () => {
    base({ "GET /api/stock/1": { status: 404, body: { detail: "Stock item not found." } } });
    renderApp("/stock/1");
    expect(await screen.findByText("Item not found")).toBeInTheDocument();
  });
});

describe("Portions, paquets entamés et vrac", () => {
  const sauce = line({ id: 2, product_id: 5, name: "Sauce tomate", unit: "ml", pack_quantity: 600, pack_count: 3, base_unit: "ml", quantity: 1, amount: 600, min_amount: 0 });
  const rice = line({ id: 3, product_id: 6, name: "Riz basmati", brand: "", unit: "kg", pack_quantity: 1, bulk: true, base_unit: "g", quantity: 0.75, amount: 750, min_amount: 0 });

  it("liste : un lot se compte en portions, le vrac au poids, sans boutons − / +", async () => {
    const s = signedInServer({ "GET /api/stock": { body: [sauce, rice] }, "POST /api/stock/2/adjust": { body: { ...sauce, quantity: 0.666667, amount: 400 } } });
    renderApp("/stock");
    const row = (await screen.findByText("Sauce tomate")).closest("li")!;
    expect(within(row).getByText("Marque Verte · 3 × 200 ml")).toBeInTheDocument();
    expect(within(row).getByText("3")).toBeInTheDocument();
    await userEvent.click(within(row).getByRole("button", { name: "Use one Sauce tomate" }));
    await waitFor(() => expect(s.called("POST /api/stock/2/adjust")[0].body).toEqual({ amount: -200 }));
    const loose = screen.getByText("Riz basmati").closest("li")!;
    expect(within(loose).getByText("Bulk")).toBeInTheDocument();
    expect(within(loose).getByText("750 g")).toBeInTheDocument();
    expect(within(loose).queryByRole("button", { name: /Use one/ })).not.toBeInTheDocument();
  });

  it("détail : « j'ai utilisé » retire des grammes précis", async () => {
    const s = signedInServer({
      "GET /api/stock/3": { body: rice }, "GET /api/stock/3/movements": { body: [{ id: 1, delta: 0.75, amount: 750, reason: "added", created_at: "2026-12-01T10:00:00Z" }] },
      "POST /api/stock/3/adjust": { body: { ...rice, amount: 630 } },
    });
    renderApp("/stock/3");
    expect(await screen.findByText("+750 g")).toBeInTheDocument();
    expect(screen.queryByRole("slider")).not.toBeInTheDocument(); // le vrac n'a pas de paquet à entamer
    await userEvent.type(screen.getByLabelText("I used (g)"), "120");
    await userEvent.click(screen.getByRole("button", { name: "Take out" }));
    await waitFor(() => expect(s.called("POST /api/stock/3/adjust")[0].body).toEqual({ amount: -120 }));
  });

  it("détail : le curseur règle ce qui reste de la portion entamée", async () => {
    const s = signedInServer({
      "GET /api/stock/2": { body: { ...sauce, quantity: 0.666667, amount: 400 } }, "GET /api/stock/2/movements": { body: [] },
      "PUT /api/stock/2": ({ body }) => ({ body: { ...sauce, ...body } }),
    });
    renderApp("/stock/2");
    expect(await screen.findByText("2 portions")).toBeInTheDocument();
    const slider = screen.getByRole("slider");
    expect(slider).toHaveValue("100");
    fireEvent.change(slider, { target: { value: "25" } });
    expect(screen.getByText("Opened portion: 25% left")).toBeInTheDocument();
    expect(screen.getByLabelText("Left (ml)")).toHaveValue("250");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(s.called("PUT /api/stock/2")[0].body).toMatchObject({ amount: 250 }));
  });

  it("ajoute du vrac sans code-barres, relié à un aliment", async () => {
    const s = signedInServer({
      "GET /api/stock": { body: [] },
      "GET /api/foods": { body: [{ id: 9, name: "Riz basmati", staple: false, product_count: 0 }] },
      "POST /api/stock/bulk": ({ body }) => ({ status: 201, body: { ...rice, ...body } }),
    });
    renderApp("/stock");
    await userEvent.click((await screen.findAllByRole("button", { name: "Add to stock" }))[0]);
    const d = await screen.findByRole("dialog", { name: "Add to stock" });
    await userEvent.click(within(d).getByRole("button", { name: "Without barcode" }));
    await userEvent.type(within(d).getByLabelText("What is it?"), "Riz basmati");
    await userEvent.click(await within(d).findByRole("button", { name: "Riz basmati" }));
    await userEvent.type(within(d).getByLabelText("Quantity"), "750");
    await userEvent.type(within(d).getByLabelText("Location"), "Placard");
    await userEvent.click(within(d).getByRole("button", { name: "Add" }));
    await waitFor(() => expect(s.called("POST /api/stock/bulk")[0].body).toEqual({ name: "Riz basmati", food_id: 9, amount: 750, unit: "g", place: "Placard", expires_on: null }));
  });

  it("le vrac trouvé dans le catalogue s'ajoute au poids", async () => {
    const s = signedInServer({
      "GET /api/stock": { body: [] },
      "GET /api/products": { body: { items: [product({ id: 6, name: "Riz basmati", brand: "", quantity: 1, unit: "kg", bulk: true })], total: 1 } },
      "POST /api/stock": ({ body }) => ({ status: 201, body: { ...rice, ...body } }),
    });
    renderApp("/stock");
    await userEvent.click((await screen.findAllByRole("button", { name: "Add to stock" }))[0]);
    const d = await screen.findByRole("dialog", { name: "Add to stock" });
    await userEvent.click(await within(d).findByText("Riz basmati"));
    await userEvent.type(within(d).getByLabelText("Quantity (g)"), "500");
    await userEvent.click(within(d).getByRole("button", { name: "Add" }));
    await waitFor(() => expect(s.called("POST /api/stock")[0].body).toMatchObject({ product_id: 6, amount: 500 }));
  });
});

describe("Emplacements déjà utilisés", () => {
  it("les propose sous le champ, filtrés pendant la saisie, et les remplit d'un appui", async () => {
    const s = signedInServer({
      "GET /api/stock": { body: [line({ id: 1, place: "Placard cuisine" }), line({ id: 2, place: "Placard cuisine" }), line({ id: 3, place: "Cave" })] },
      "GET /api/stock/1": { body: line({ place: "" }) },
      "GET /api/stock/1/movements": { body: [] },
      "PUT /api/stock/1": ({ body }) => ({ body: line(body) }),
    });
    renderApp("/stock/1");
    const places = await screen.findByRole("list", { name: "Places already used" });
    await waitFor(() => expect(within(places).getAllByRole("button").map((b) => b.textContent)).toEqual(["Placard cuisine", "Cave", "Fridge", "Freezer", "Pantry"]));
    await userEvent.type(screen.getByLabelText("Location"), "pla");
    expect(within(places).getAllByRole("button").map((b) => b.textContent)).toEqual(["Placard cuisine"]);
    await userEvent.click(within(places).getByRole("button", { name: "Placard cuisine" }));
    expect(screen.getByLabelText("Location")).toHaveValue("Placard cuisine");
    expect(screen.queryByRole("list", { name: "Places already used" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(s.called("PUT /api/stock/1")[0].body).toMatchObject({ place: "Placard cuisine" }));
  });
});
