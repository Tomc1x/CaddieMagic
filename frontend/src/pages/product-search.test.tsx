import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { product, signedInServer } from "@/test/server";
import { renderApp } from "@/test/render";

const item = (over: Record<string, unknown> = {}) => ({
  id: 1, barcode: "3250390000012", name: "Semi-skimmed milk", brand: "Marque Verte", quantity: 1, unit: "L", nutri_score: "B", image_url: "", source: "openfoodfacts", ...over,
});
const page = (items: unknown[]) => ({ body: { items, total: items.length } });

describe("Recherche de produits", () => {
  it("liste les produits du foyer au chargement", async () => {
    const s = signedInServer({ "GET /api/products": page([item(), item({ id: 2, name: "Spaghetti n°5", brand: "Barilla", quantity: 500, unit: "g", nutri_score: "A" })]) });
    renderApp("/search");
    const link = await screen.findByRole("link", { name: /Semi-skimmed milk/ });
    expect(link).toHaveAttribute("href", "/products/1");
    expect(screen.getByText(/Barilla · 500 g/)).toBeInTheDocument();
    expect(s.called("GET /api/products")[0].path).toContain("limit=50");
  });

  it("interroge le serveur avec le texte saisi (après une courte attente)", async () => {
    const s = signedInServer({
      "GET /api/products": ({ query }) => (query.get("q") === "spag" ? page([item({ id: 2, name: "Spaghetti n°5" })]) : page([item()])),
    });
    renderApp("/search");
    await screen.findByText("Semi-skimmed milk");
    await userEvent.type(screen.getByRole("searchbox", { name: "Search products" }), "spag");
    expect(await screen.findByText("Spaghetti n°5")).toBeInTheDocument();
    expect(screen.queryByText("Semi-skimmed milk")).not.toBeInTheDocument();
    const qs = s.called("GET /api/products").map((c) => new URLSearchParams(c.path.split("?")[1]).get("q"));
    expect(qs.at(-1)).toBe("spag");
    expect(qs.length).toBeLessThanOrEqual(3); // pas une requête par frappe (attente avant envoi)
  });

  it("filtre par Nutri-Score A–B", async () => {
    const s = signedInServer({ "GET /api/products": page([item()]) });
    renderApp("/search");
    await screen.findByText("Semi-skimmed milk");
    await userEvent.click(screen.getByRole("radio", { name: "Nutri-Score A–B" }));
    await waitFor(() => expect(s.called("GET /api/products").some((c) => c.path.includes("nutri=A%2CB"))).toBe(true));
  });

  it("propose de créer le produit quand rien ne correspond", async () => {
    signedInServer({ "GET /api/products": page([]) });
    renderApp("/search");
    expect(await screen.findByText("No product matches")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Create a product" })).toHaveAttribute("href", "/products/new");
  });

  it("préremplit le nom du produit à créer avec la recherche", async () => {
    signedInServer({ "GET /api/products": page([]) });
    renderApp("/search");
    await userEvent.type(await screen.findByRole("searchbox", { name: "Search products" }), "Skyr");
    await waitFor(() => expect(screen.getByRole("link", { name: "Create a product" })).toHaveAttribute("href", "/products/new?name=Skyr"));
  });

  it("propose de chercher en ligne quand la saisie ressemble à un code-barres", async () => {
    signedInServer({ "GET /api/products": page([]) });
    renderApp("/search");
    await userEvent.type(await screen.findByRole("searchbox", { name: "Search products" }), "3017620422003");
    const link = await screen.findByRole("link", { name: "Look up barcode 3017620422003" });
    expect(link).toHaveAttribute("href", "/scan?code=3017620422003");
  });

  it("affiche une erreur avec un bouton Réessayer", async () => {
    signedInServer({ "GET /api/products": { status: 500, body: { detail: "Server error" } } });
    renderApp("/search");
    expect(await screen.findByRole("alert")).toHaveTextContent("We couldn't search products");
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });
});

describe("Recherche en ligne", () => {
  const online = (over: Record<string, unknown> = {}) => ({
    barcode: "3017620422003", name: "Nutella", brand: "Ferrero", quantity: 400, unit: "g", nutri_score: "E", image_url: "", source: "openfoodfacts", known: false, product_id: null, ...over,
  });
  const type = async (text: string) => userEvent.type(await screen.findByRole("searchbox", { name: "Search products" }), text);

  it("propose de chercher en ligne sous les résultats du foyer", async () => {
    signedInServer({ "GET /api/products": page([item()]) });
    renderApp("/search");
    await type("milk");
    expect(await screen.findByRole("button", { name: "Not here? Search online" })).toBeInTheDocument();
  });

  it("ne la propose pas avec moins de 2 caractères", async () => {
    signedInServer({ "GET /api/products": page([item()]) });
    renderApp("/search");
    await screen.findByText("Semi-skimmed milk");
    expect(screen.queryByRole("button", { name: /Search online/ })).not.toBeInTheDocument();
    await type("m");
    await waitFor(() => expect(screen.queryByRole("button", { name: /Search online/ })).not.toBeInTheDocument());
  });

  it("affiche les résultats en ligne avec la taille de chaque format", async () => {
    const s = signedInServer({
      "GET /api/products": page([]),
      "GET /api/products/search-online": { body: { items: [online(), online({ barcode: "3017620425035", quantity: 1000, unit: "g", name: "Nutella XL" }), online({ barcode: "1", name: "Mine", known: true, product_id: 4 })] } },
    });
    renderApp("/search");
    await type("nutella");
    await userEvent.click(await screen.findByRole("button", { name: "Search online" }));
    expect(await screen.findByRole("button", { name: /Nutella XL/ })).toHaveTextContent("1 kg");
    expect(screen.getByRole("button", { name: /^Nutella · Ferrero/ })).toHaveTextContent("400 g");
    expect(screen.getByText("In your household")).toBeInTheDocument();
    expect(s.called("GET /api/products/search-online")[0].path).toContain("q=nutella");
  });

  it("n'invente pas de quantité quand la source ne la donne pas", async () => {
    signedInServer({
      "GET /api/products": page([]),
      "GET /api/products/search-online": { body: { items: [online({ quantity: null, unit: null, name: "Mystery jar" })] } },
    });
    renderApp("/search");
    await type("mystery");
    await userEvent.click(await screen.findByRole("button", { name: "Search online" }));
    const row = await screen.findByRole("button", { name: /Mystery jar/ });
    expect(row).toHaveTextContent("Quantity unknown");
    expect(row).not.toHaveTextContent(/1 pc/);
  });

  it("enregistre le produit choisi puis ouvre sa fiche", async () => {
    const s = signedInServer({
      "GET /api/products": page([]),
      "GET /api/products/search-online": { body: { items: [online()] } },
      "GET /api/products/lookup": { body: product({ id: 12, name: "Nutella", brand: "Ferrero", quantity: 400, unit: "g" }) },
      "GET /api/products/12": { body: product({ id: 12, name: "Nutella" }) },
    });
    renderApp("/search");
    await type("nutella");
    await userEvent.click(await screen.findByRole("button", { name: "Search online" }));
    await userEvent.click(await screen.findByRole("button", { name: /^Nutella · Ferrero/ }));
    expect(await screen.findByRole("heading", { name: "Nutella" })).toBeInTheDocument();
    expect(s.called("GET /api/products/lookup")[0].path).toContain("barcode=3017620422003");
  });

  it("ouvre directement la fiche d'un produit que le foyer connaît déjà", async () => {
    const s = signedInServer({
      "GET /api/products": page([]),
      "GET /api/products/search-online": { body: { items: [online({ known: true, product_id: 4 })] } },
      "GET /api/products/4": { body: product({ id: 4, name: "Nutella" }) },
    });
    renderApp("/search");
    await type("nutella");
    await userEvent.click(await screen.findByRole("button", { name: "Search online" }));
    await userEvent.click(await screen.findByRole("button", { name: /^Nutella · Ferrero/ }));
    expect(await screen.findByRole("heading", { name: "Nutella" })).toBeInTheDocument();
    expect(s.called("GET /api/products/lookup")).toHaveLength(0);
  });

  it("signale que la recherche en ligne est indisponible et permet de réessayer", async () => {
    const s = signedInServer({
      "GET /api/products": page([]),
      "GET /api/products/search-online": { status: 503, body: { detail: "Product sources are unreachable right now." } },
    });
    renderApp("/search");
    await type("nutella");
    await userEvent.click(await screen.findByRole("button", { name: "Search online" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Product sources are unreachable right now.");
    s.set("GET /api/products/search-online", { body: { items: [online()] } });
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("button", { name: /^Nutella · Ferrero/ })).toBeInTheDocument();
  });

  it("affiche un message quand rien n'est trouvé en ligne", async () => {
    signedInServer({ "GET /api/products": page([]), "GET /api/products/search-online": { body: { items: [] } } });
    renderApp("/search");
    await type("zzzzz");
    await userEvent.click(await screen.findByRole("button", { name: "Search online" }));
    expect(await screen.findByText("Nothing found online")).toBeInTheDocument();
  });

  it("signale un échec d'enregistrement du produit choisi", async () => {
    signedInServer({
      "GET /api/products": page([]),
      "GET /api/products/search-online": { body: { items: [online()] } },
      "GET /api/products/lookup": { status: 503, body: { detail: "Product sources are unreachable right now." } },
    });
    renderApp("/search");
    await type("nutella");
    await userEvent.click(await screen.findByRole("button", { name: "Search online" }));
    await userEvent.click(await screen.findByRole("button", { name: /^Nutella · Ferrero/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Product sources are unreachable right now.");
  });
});

