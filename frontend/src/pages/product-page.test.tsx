import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { product, signedInServer, storePrice } from "@/test/server";
import { renderApp } from "@/test/render";

describe("Fiche produit", () => {
  it("affiche l'identité, la quantité du conditionnement, le Nutri-Score et les allergènes", async () => {
    signedInServer({ "GET /api/products/1": { body: product() } });
    renderApp("/products/1");
    expect(await screen.findByRole("heading", { name: "Semi-skimmed milk" })).toBeInTheDocument();
    expect(screen.getByText(/Marque Verte · 1 L/)).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Nutri-Score B" })).toBeInTheDocument();
    expect(screen.getByText("Milk")).toBeInTheDocument();
    expect(screen.getByText(/Open Food Facts|openfoodfacts/i)).toBeInTheDocument();
  });

  it("convertit les petites unités pour la lisibilité (1000 ml → 1 L, 250 g)", async () => {
    signedInServer({ "GET /api/products/2": { body: product({ id: 2, quantity: 1000, unit: "ml", name: "Juice" }) } });
    renderApp("/products/2");
    expect(await screen.findByText(/· 1 L/)).toBeInTheDocument();
  });

  it("affiche les valeurs nutritionnelles et masque celles qui sont inconnues", async () => {
    signedInServer({ "GET /api/products/1": { body: product({ kcal: 539, fat: null, sugars: 56.3, protein: null, salt: null }) } });
    renderApp("/products/1");
    const nutrition = (await screen.findByRole("heading", { name: /Nutrition/ })).closest("div")!;
    expect(within(nutrition).getByText("539 kcal")).toBeInTheDocument();
    expect(within(nutrition).getByText("56.3 g")).toBeInTheDocument();
    expect(within(nutrition).queryByText("Protein")).not.toBeInTheDocument();
  });

  it("liste les prix par magasin avec tendance, prix au litre et magasin le moins cher", async () => {
    signedInServer({
      "GET /api/products/1": {
        body: product({
          cheapest_store_id: 2,
          prices_by_store: [
            storePrice({ store_id: 2, store_name: "Supermarché Nord", price: 1.09, unit_price: 1.09, trend_pct: 0, trend_dir: "flat" }),
            storePrice({ store_id: 1, store_name: "Marché du Centre", price: 1.15, trend_pct: 9.5, trend_dir: "up" }),
          ],
        }),
      },
    });
    renderApp("/products/1");
    const nord = (await screen.findByText("Supermarché Nord")).closest("li")!;
    expect(within(nord).getByText("Cheapest")).toBeInTheDocument();
    expect(within(nord).getByText(/1\.09/)).toBeInTheDocument();
    const centre = screen.getByText("Marché du Centre").closest("li")!;
    expect(within(centre).getByText(/\+10%|\+9%|\+9\.5%/)).toBeInTheDocument();
    expect(within(centre).getByText("Price up")).toBeInTheDocument(); // alternative textuelle à la flèche
    expect(within(centre).queryByText("Cheapest")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Price history/ })).toHaveAttribute("href", "/products/1/prices");
  });

  it("invite à saisir un premier prix quand il n'y en a pas encore", async () => {
    signedInServer({ "GET /api/products/1": { body: product() } });
    renderApp("/products/1");
    expect(await screen.findByText("No price yet")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Add a price" })).toHaveAttribute("href", "/products/1/prices");
  });

  it("avertit quand la fiche vient d'une source peu fiable et propose de la corriger", async () => {
    signedInServer({ "GET /api/products/1": { body: product({ confidence: 0.5, source: "upcitemdb" }) } });
    renderApp("/products/1");
    expect(await screen.findByRole("status", { name: "Check this product" })).toHaveTextContent("Some details may be wrong");
    expect(screen.getByRole("link", { name: "Correct this product" })).toHaveAttribute("href", "/products/1/edit");
  });

  it("n'avertit pas quand la fiche est fiable", async () => {
    signedInServer({ "GET /api/products/1": { body: product({ confidence: 1, source: "manual" }) } });
    renderApp("/products/1");
    await screen.findByRole("heading", { name: "Semi-skimmed milk" });
    expect(screen.queryByRole("status", { name: "Check this product" })).not.toBeInTheDocument();
  });

  it("affiche un état clair si le produit n'existe pas", async () => {
    signedInServer({ "GET /api/products/99": { status: 404, body: { detail: "Product not found." } } });
    renderApp("/products/99");
    expect(await screen.findByText("Product not found")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Search" })).toHaveAttribute("href", "/search");
  });

  it("propose de réessayer en cas d'erreur serveur", async () => {
    signedInServer({ "GET /api/products/1": { status: 500, body: { detail: "Server error" } } });
    renderApp("/products/1");
    expect(await screen.findByRole("alert")).toHaveTextContent("We couldn't load this product");
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it("montre un état de chargement", async () => {
    signedInServer({ "GET /api/products/1": () => new Promise(() => {}) as never });
    renderApp("/products/1");
    expect(await screen.findByRole("status", { name: "Loading" })).toBeInTheDocument();
  });

  describe("Ajouter à une liste", () => {
    const lists = [
      { id: 1, name: "Saturday shop", store_id: null, archived: false, item_count: 3, checked_count: 0, updated_at: "2026-11-04T10:00:00Z" },
      { id: 2, name: "Barbecue", store_id: null, archived: false, item_count: 0, checked_count: 0, updated_at: "2026-11-03T10:00:00Z" },
    ];
    const setup = (extra: Parameters<typeof signedInServer>[0] = {}) =>
      signedInServer({ "GET /api/products/1": { body: product() }, "GET /api/lists": { body: lists }, ...extra });

    it("propose les listes actives et ajoute le produit à celle qu'on choisit", async () => {
      const s = setup({ "POST /api/lists/2/items": { status: 201, body: { id: 5 } } });
      renderApp("/products/1");
      await userEvent.click(await screen.findByRole("button", { name: "Add to list" }));
      const d = await screen.findByRole("dialog", { name: "Add to a list" });
      await userEvent.click(within(d).getByRole("button", { name: /^Barbecue/ }));
      await waitFor(() => expect(s.called("POST /api/lists/2/items")[0].body).toEqual({ product_id: 1, quantity: 1 }));
      expect(await screen.findByText("Added to Barbecue")).toBeInTheDocument();
    });

    it("crée une liste sur place quand il n'y en a aucune", async () => {
      const s = setup({
        "GET /api/lists": { body: [] },
        "POST /api/lists": { status: 201, body: { ...lists[0], id: 7, name: "Week 45" } },
        "POST /api/lists/7/items": { status: 201, body: { id: 1 } },
      });
      renderApp("/products/1");
      await userEvent.click(await screen.findByRole("button", { name: "Add to list" }));
      const d = await screen.findByRole("dialog", { name: "Add to a list" });
      await userEvent.type(await within(d).findByLabelText("New list name"), "Week 45");
      await userEvent.click(within(d).getByRole("button", { name: "Create and add" }));
      await waitFor(() => expect(s.called("POST /api/lists/7/items")).toHaveLength(1));
    });

    it("affiche l'erreur du serveur sans fermer la feuille", async () => {
      setup({ "POST /api/lists/1/items": { status: 404, body: { detail: "Product not found." } } });
      renderApp("/products/1");
      await userEvent.click(await screen.findByRole("button", { name: "Add to list" }));
      const d = await screen.findByRole("dialog", { name: "Add to a list" });
      await userEvent.click(await within(d).findByRole("button", { name: /^Saturday shop/ }));
      expect(await within(d).findByRole("alert")).toHaveTextContent("Product not found.");
    });
  });

  it("ajoute le produit au stock depuis sa fiche", async () => {
    const s = signedInServer({ "GET /api/products/1": { body: product() }, "POST /api/stock": { status: 201, body: {} } });
    renderApp("/products/1");
    await userEvent.click(await screen.findByRole("button", { name: "Add to stock" }));
    const d = await screen.findByRole("dialog", { name: "Add to stock" });
    await userEvent.click(within(d).getByRole("button", { name: "Add" }));
    await waitFor(() => expect(s.called("POST /api/stock")[0].body).toEqual({ product_id: 1, quantity: 1, place: "", expires_on: null }));
    expect(await screen.findByText("Added to stock")).toBeInTheDocument();
  });

  describe("Prix constatés ailleurs (Open Prices)", () => {
    const ext = { median: 3.85, count: 2, source: "Open Prices", items: [{ price: 4.45, date: "2026-10-06", store_name: "Carrefour Express", city: "Nancy" }, { price: 3.65, date: "2026-09-04", store_name: "Carrefour Market", city: "Rouvroy" }] };

    it("affiche la médiane et les relevés récents, avec leur provenance", async () => {
      signedInServer({ "GET /api/products/1": { body: product() }, "GET /api/products/1/external-prices": { body: ext } });
      renderApp("/products/1");
      await screen.findByText("€3.85"); // médiane, une fois les données arrivées
      const card = screen.getByRole("heading", { name: "Seen elsewhere" }).closest("div")!;
      expect(within(card).getByText("€3.85")).toBeInTheDocument();
      expect(within(card).getByText(/Carrefour Express · Nancy/)).toBeInTheDocument();
      expect(within(card).getByText(/Community data from Open Prices/)).toBeInTheDocument();
    });

    it("n'affiche rien de gênant quand il n'y a pas de données", async () => {
      signedInServer({ "GET /api/products/1": { body: product() }, "GET /api/products/1/external-prices": { body: { median: null, count: 0, items: [], source: "Open Prices" } } });
      renderApp("/products/1");
      expect(await screen.findByText("No recent community prices")).toBeInTheDocument();
    });

    it("signale discrètement l'indisponibilité du service sans bloquer la fiche", async () => {
      signedInServer({ "GET /api/products/1": { body: product() }, "GET /api/products/1/external-prices": { status: 503, body: { detail: "Open Prices is unreachable right now." } } });
      renderApp("/products/1");
      expect(await screen.findByText("Community prices are unavailable right now.")).toBeInTheDocument();
      expect(screen.getByRole("heading", { name: "Semi-skimmed milk" })).toBeInTheDocument();
    });

    it("ne cherche rien pour un produit sans code-barres", async () => {
      const s = signedInServer({ "GET /api/products/1": { body: product({ barcode: null }) } });
      renderApp("/products/1");
      await screen.findByRole("heading", { name: "Semi-skimmed milk" });
      expect(s.called("GET /api/products/1/external-prices")).toHaveLength(0);
    });
  });
});
