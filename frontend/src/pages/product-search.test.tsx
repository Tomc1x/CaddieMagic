import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { signedInServer } from "@/test/server";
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
