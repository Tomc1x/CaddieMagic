import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { signedInServer, user } from "@/test/server";
import { renderApp } from "@/test/render";

const list = (over: Record<string, unknown> = {}) => ({ id: 1, name: "Saturday shop", store_id: null, archived: false, item_count: 4, checked_count: 1, updated_at: "2026-11-05T10:00:00Z", ...over });
const line = (over: Record<string, unknown> = {}) => ({
  id: 1, product_id: 4, name: "Milk", brand: "", unit: "L", pack_quantity: 1, image_url: "", quantity: 1, place: "Fridge", expires_on: "2026-11-07", min_quantity: 0, low: false, expired: false, expiring_soon: true, ...over,
});
const full = (extra: Parameters<typeof signedInServer>[0] = {}) =>
  signedInServer({
    "GET /api/lists": { body: [list({ id: 2, name: "Barbecue", updated_at: "2026-11-01T10:00:00Z" }), list()] },
    "GET /api/stock": ({ query }) => ({ body: query.get("filter") === "low" ? [line({ id: 2, name: "Eggs", low: true, expiring_soon: false, expires_on: null })] : [line()] }),
    ...extra,
  });

describe("Accueil", () => {
  it("montre la liste modifiée le plus récemment, avec sa progression", async () => {
    full();
    renderApp("/");
    const link = await screen.findByRole("link", { name: /Saturday shop/ });
    expect(link).toHaveAttribute("href", "/lists/1");
    expect(within(link).getByRole("progressbar")).toHaveAttribute("aria-valuenow", "1");
    expect(link).toHaveTextContent("1 of 4 items in the basket");
    expect(screen.queryByRole("link", { name: /Barbecue/ })).not.toBeInTheDocument();
  });

  it("alerte sur les produits à consommer et le stock bas", async () => {
    full();
    renderApp("/");
    expect(await screen.findByRole("link", { name: /Milk/ })).toHaveAttribute("href", "/stock/1");
    expect(await screen.findByRole("link", { name: /Eggs/ })).toHaveAttribute("href", "/stock/2");
  });

  it("ne répète pas un article à la fois bientôt périmé et en stock bas", async () => {
    full({ "GET /api/stock": { body: [line({ low: true })] } });
    renderApp("/");
    await screen.findByRole("link", { name: /Milk/ });
    expect(screen.getAllByRole("link", { name: /Milk/ })).toHaveLength(1);
  });

  it("n'affiche aucune donnée inventée (repas, prochaines courses, baisses de prix)", async () => {
    full();
    renderApp("/");
    await screen.findByRole("link", { name: /Saturday shop/ });
    for (const text of ["Tonight", "Suggested next trip", "Price drops"]) expect(screen.queryByText(text)).not.toBeInTheDocument();
  });

  it("guide un nouveau foyer quand tout est vide", async () => {
    signedInServer({ "GET /api/lists": { body: [] }, "GET /api/stock": { body: [] } });
    renderApp("/");
    expect(await screen.findByRole("link", { name: "Create a list" })).toHaveAttribute("href", "/lists");
    expect(screen.getAllByRole("link", { name: "Scan a product" }).at(-1)).toHaveAttribute("href", "/scan");
    expect(await screen.findByText("Nothing needs your attention")).toBeInTheDocument();
  });

  it("reste utilisable si une donnée ne charge pas, et permet de réessayer", async () => {
    const s = signedInServer({ "GET /api/lists": { status: 500, body: { detail: "x" } }, "GET /api/stock": { status: 500, body: { detail: "x" } } }, user({ name: "Sam" }));
    renderApp("/");
    expect(await screen.findByRole("heading", { name: "Hello, Sam" })).toBeInTheDocument();
    expect(await screen.findByRole("alert")).toHaveTextContent("Some information couldn't be loaded");
    const before = s.called("GET /api/lists").length;
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(s.called("GET /api/lists").length).toBeGreaterThan(before);
  });
});
