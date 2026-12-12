import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { signedInServer, store, user } from "@/test/server";
import { renderApp } from "@/test/render";

const aisle = (id: number, name: string, position: number, product_count = 0) => ({ id, name, position, product_count });

function geolocation(result: "ok" | "denied" | "unsupported", coords = { latitude: 45.7578, longitude: 4.832 }) {
  if (result === "unsupported") {
    Object.defineProperty(navigator, "geolocation", { value: undefined, configurable: true });
    return;
  }
  const getCurrentPosition = vi.fn((ok: PositionCallback, err: PositionErrorCallback) => {
    if (result === "ok") ok({ coords } as GeolocationPosition);
    else err({ code: 1, message: "denied" } as GeolocationPositionError);
  });
  Object.defineProperty(navigator, "geolocation", { value: { getCurrentPosition }, configurable: true });
  return getCurrentPosition;
}
afterEach(() => Object.defineProperty(navigator, "geolocation", { value: undefined, configurable: true }));

describe("Liste des magasins", () => {
  it("liste les magasins avec adresse et favori", async () => {
    signedInServer({ "GET /api/stores": { body: [store({ id: 1, name: "Marché du Centre", favorite: true }), store({ id: 2, name: "Bio & Co", address: "5 rue Garibaldi" })] } });
    renderApp("/stores");
    const link = await screen.findByRole("link", { name: /Marché du Centre/ });
    expect(link).toHaveAttribute("href", "/stores/1");
    expect(within(link).getByLabelText("Favourite")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Bio & Co/ })).toHaveTextContent("5 rue Garibaldi");
  });

  it("affiche un état vide quand il n'y a aucun magasin", async () => {
    signedInServer({ "GET /api/stores": { body: [] } });
    renderApp("/stores");
    expect(await screen.findByText("No stores yet")).toBeInTheDocument();
  });

  it("ne propose pas le tri par distance avec un seul magasin", async () => {
    signedInServer({ "GET /api/stores": { body: [store()] } });
    renderApp("/stores");
    await screen.findByRole("link", { name: /Marché du Centre/ });
    expect(screen.queryByRole("button", { name: "Sort by distance" })).not.toBeInTheDocument();
  });

  it("trie par distance avec la position de l'utilisateur", async () => {
    geolocation("ok");
    const s = signedInServer({
      "GET /api/stores": ({ query }) => ({
        body: query.get("lat")
          ? [store({ id: 2, name: "Bio & Co", distance_km: 0.6 }), store({ id: 1, name: "Marché du Centre", distance_km: 1.24 })]
          : [store({ id: 1, name: "Marché du Centre" }), store({ id: 2, name: "Bio & Co" })],
      }),
    });
    renderApp("/stores");
    await screen.findByText("Marché du Centre");
    await userEvent.click(screen.getByRole("button", { name: "Sort by distance" }));
    await waitFor(() => expect(s.called("GET /api/stores").some((c) => c.path.includes("lat=45.7578") && c.path.includes("lng=4.832"))).toBe(true));
    const links = await screen.findAllByRole("link", { name: /km/ });
    expect(links[0]).toHaveTextContent("Bio & Co");
    expect(links[0]).toHaveTextContent("0.6 km");
  });

  it("explique le refus de localisation pour le tri", async () => {
    geolocation("denied");
    signedInServer({ "GET /api/stores": { body: [store(), store({ id: 2, name: "Bio & Co" })] } });
    renderApp("/stores");
    await userEvent.click(await screen.findByRole("button", { name: "Sort by distance" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Location access was denied.");
  });
});

describe("Ajouter un magasin", () => {
  const open = async () => {
    await userEvent.click(await screen.findByRole("button", { name: "Add a store" }));
    return screen.findByRole("dialog", { name: "Add a store" });
  };

  it("crée un magasin saisi à la main, puis l'affiche", async () => {
    let list: unknown[] = [];
    const s = signedInServer({
      "GET /api/stores": () => ({ body: list }),
      "POST /api/stores": ({ body }) => { const created = store({ id: 7, ...body }); list = [created]; return { status: 201, body: created }; },
    });
    renderApp("/stores");
    const d = await open();
    await userEvent.type(within(d).getByLabelText("Store name"), "  Épicerie du coin ");
    await userEvent.type(within(d).getByLabelText("Address"), "3 rue X, Lyon");
    await userEvent.click(within(d).getByRole("button", { name: "Save store" }));
    expect(await screen.findByRole("link", { name: /Épicerie du coin/ })).toBeInTheDocument();
    expect(s.called("POST /api/stores")[0].body).toEqual({ name: "Épicerie du coin", address: "3 rue X, Lyon", latitude: null, longitude: null, favorite: false, default_aisles: true });
  });

  it("capture la position avec la géolocalisation et l'envoie avec le magasin", async () => {
    geolocation("ok", { latitude: 45.764, longitude: 4.8357 });
    const s = signedInServer({ "GET /api/stores": { body: [] }, "POST /api/stores": ({ body }) => ({ status: 201, body: store({ id: 3, ...body }) }) });
    renderApp("/stores");
    const d = await open();
    await userEvent.click(within(d).getByRole("button", { name: "Use my location" }));
    expect(await within(d).findByText("Position captured")).toBeInTheDocument();
    await userEvent.type(within(d).getByLabelText("Store name"), "Marché");
    await userEvent.click(within(d).getByRole("button", { name: "Save store" }));
    await waitFor(() => expect(s.called("POST /api/stores")[0].body).toMatchObject({ latitude: 45.764, longitude: 4.8357 }));
  });

  it("explique un refus ou une absence de géolocalisation et garde la saisie manuelle", async () => {
    geolocation("denied");
    signedInServer({ "GET /api/stores": { body: [] } });
    renderApp("/stores");
    const d = await open();
    await userEvent.click(within(d).getByRole("button", { name: "Use my location" }));
    expect(await within(d).findByText("Location access was denied. You can enter the address by hand.")).toBeInTheDocument();
    expect(within(d).getByLabelText("Address")).toBeEnabled();
  });

  it("explique quand la géolocalisation n'existe pas", async () => {
    geolocation("unsupported");
    signedInServer({ "GET /api/stores": { body: [] } });
    renderApp("/stores");
    const d = await open();
    await userEvent.click(within(d).getByRole("button", { name: "Use my location" }));
    expect(await within(d).findByText("This device can't share its location. Enter the address by hand.")).toBeInTheDocument();
  });

  it("exige un nom et affiche l'erreur du serveur", async () => {
    const s = signedInServer({ "GET /api/stores": { body: [] }, "POST /api/stores": { status: 422, body: { detail: "A name is required." } } });
    renderApp("/stores");
    const d = await open();
    await userEvent.click(within(d).getByRole("button", { name: "Save store" }));
    expect(await within(d).findByText("A name is required")).toBeInTheDocument();
    expect(s.called("POST /api/stores")).toHaveLength(0);
  });
});

describe("Détail d'un magasin", () => {
  const s1 = store({ id: 1, name: "Marché du Centre", address: "12 place de la Mairie, Lyon", opening_hours: "08:00–19:30", latitude: 45.764, longitude: 4.8357 });
  const tracked = [
    { product_id: 4, name: "Semi-skimmed milk", brand: "Marque Verte", quantity: 1, unit: "L", price: 1.15, observed_on: "2026-10-30", aisle_id: 11 },
    { product_id: 5, name: "Eggs", brand: "", quantity: 6, unit: "pc", price: null, observed_on: null, aisle_id: null },
  ];
  const base = (extra: Parameters<typeof signedInServer>[0] = {}, me = user()) =>
    signedInServer({ "GET /api/stores": { body: [s1] }, "GET /api/stores/1/products": { body: tracked }, "GET /api/stores/1/aisles": { body: [aisle(11, "Dairy", 1, 1)] }, ...extra }, me);

  it("affiche les informations, le bouton Y aller et les produits suivis avec leur rayon", async () => {
    base();
    renderApp("/stores/1");
    expect(await screen.findByRole("heading", { name: "Marché du Centre" })).toBeInTheDocument();
    expect(screen.getByText(/12 place de la Mairie/)).toBeInTheDocument();
    expect(screen.getByText(/08:00–19:30/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Go there" })).toBeInTheDocument();
    const milk = (await screen.findByText("Semi-skimmed milk")).closest("li")!;
    expect(within(milk).getByText("€1.15")).toBeInTheDocument();
    expect(within(milk).getByText("Dairy")).toBeInTheDocument();
    expect(within(screen.getByText("Eggs").closest("li")!).getByText("No aisle")).toBeInTheDocument();
  });

  it("permet de choisir le rayon d'un produit dans ce magasin", async () => {
    const s = base({ "GET /api/stores/1/aisles": { body: [aisle(11, "Dairy", 1, 1), aisle(12, "Bakery", 2)] }, "PUT /api/stores/1/products/5/aisle": ({ body }) => ({ body: { product_id: 5, aisle_id: body.aisle_id } }) });
    renderApp("/stores/1");
    const select = await screen.findByLabelText("Aisle of Eggs");
    expect(select).toHaveValue("");
    await userEvent.selectOptions(select, "12");
    await waitFor(() => expect(s.called("PUT /api/stores/1/products/5/aisle")[0].body).toEqual({ aisle_id: 12 }));
    await userEvent.selectOptions(screen.getByLabelText("Aisle of Semi-skimmed milk"), "");
    await waitFor(() => expect(s.called("PUT /api/stores/1/products/4/aisle")[0].body).toEqual({ aisle_id: null }));
  });

  it("indique quand le magasin n'existe pas", async () => {
    base({ "GET /api/stores": { body: [] } });
    renderApp("/stores/99");
    expect(await screen.findByText("Store not found")).toBeInTheDocument();
  });

  it("modifie le magasin en conservant la position", async () => {
    const put = vi.fn(({ body }) => ({ body: store({ id: 1, ...body }) }));
    const s = base({ "PUT /api/stores/1": put });
    renderApp("/stores/1");
    await userEvent.click(await screen.findByRole("button", { name: "Edit" }));
    const d = await screen.findByRole("dialog", { name: "Edit store" });
    await userEvent.clear(within(d).getByLabelText("Store name"));
    await userEvent.type(within(d).getByLabelText("Store name"), "Marché Centre");
    await userEvent.click(within(d).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(s.called("PUT /api/stores/1")[0].body).toMatchObject({ name: "Marché Centre", latitude: 45.764, longitude: 4.8357, address: "12 place de la Mairie, Lyon" }));
  });

  it("met à jour la position avec la géolocalisation", async () => {
    geolocation("ok", { latitude: 45.8, longitude: 4.9 });
    const s = base({ "PUT /api/stores/1": ({ body }) => ({ body: store({ id: 1, ...body }) }) });
    renderApp("/stores/1");
    await userEvent.click(await screen.findByRole("button", { name: "Edit" }));
    const d = await screen.findByRole("dialog");
    await userEvent.click(within(d).getByRole("button", { name: "Use my location" }));
    await within(d).findByText("Position captured");
    await userEvent.click(within(d).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(s.called("PUT /api/stores/1")[0].body).toMatchObject({ latitude: 45.8, longitude: 4.9 }));
  });

  it("permet à l'admin de supprimer le magasin après confirmation", async () => {
    const s = base({ "DELETE /api/stores/1": { status: 204 } });
    renderApp("/stores/1");
    await userEvent.click(await screen.findByRole("button", { name: "Delete store" }));
    const d = await screen.findByRole("dialog", { name: "Delete Marché du Centre?" });
    expect(s.called("DELETE /api/stores/1")).toHaveLength(0);
    await userEvent.click(within(d).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(s.called("DELETE /api/stores/1")).toHaveLength(1));
    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent(/^\/stores$/)); // retour à la liste
  });

  it("ne propose pas la suppression à un simple membre", async () => {
    base({}, user({ id: 2, role: "member" }));
    renderApp("/stores/1");
    await screen.findByRole("heading", { name: "Marché du Centre" });
    expect(screen.queryByRole("button", { name: "Delete store" })).not.toBeInTheDocument();
  });
});

describe("Éditeur de rayons", () => {
  const aisles = [aisle(11, "Dairy", 1, 2), aisle(12, "Bakery", 2), aisle(13, "Drinks", 3)];
  const base = (extra: Parameters<typeof signedInServer>[0] = {}) =>
    signedInServer({ "GET /api/stores": { body: [store({ id: 1 })] }, "GET /api/stores/1/aisles": { body: aisles }, ...extra });

  it("liste les rayons dans l'ordre, avec le nombre de produits", async () => {
    base();
    renderApp("/stores/1/aisles");
    const rows = await screen.findAllByRole("listitem");
    expect(rows.map((r) => r.textContent)).toEqual([expect.stringContaining("Dairy"), expect.stringContaining("Bakery"), expect.stringContaining("Drinks")]);
    expect(rows[0]).toHaveTextContent("2 products");
  });

  it("monte et descend un rayon, puis enregistre l'ordre", async () => {
    const s = base({ "PUT /api/stores/1/aisles/order": ({ body }) => ({ body: body.ids.map((id: number, i: number) => ({ ...aisles.find((a) => a.id === id)!, position: i + 1 })) }) });
    renderApp("/stores/1/aisles");
    await userEvent.click(await screen.findByRole("button", { name: "Move Drinks up" }));
    await userEvent.click(screen.getByRole("button", { name: "Move Dairy down" }));
    await userEvent.click(screen.getByRole("button", { name: "Save order" }));
    // ordre de départ [11, 12, 13] → « Drinks » monte → [11, 13, 12] → « Dairy » descend → [13, 11, 12]
    await waitFor(() => expect(s.called("PUT /api/stores/1/aisles/order")[0].body).toEqual({ ids: [13, 11, 12] }));
  });

  it("ajoute un rayon et affiche le conflit si le nom existe déjà", async () => {
    const s = base({ "POST /api/stores/1/aisles": { status: 409, body: { detail: "This aisle already exists." } } });
    renderApp("/stores/1/aisles");
    await userEvent.type(await screen.findByLabelText("New aisle"), "dairy");
    await userEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("This aisle already exists.");
    s.set("POST /api/stores/1/aisles", ({ body }) => ({ status: 201, body: aisle(20, body.name, 4) }));
    await userEvent.clear(screen.getByLabelText("New aisle"));
    await userEvent.type(screen.getByLabelText("New aisle"), "Frozen");
    await userEvent.click(screen.getByRole("button", { name: "Add" }));
    await waitFor(() => expect(s.called("POST /api/stores/1/aisles")[1].body).toEqual({ name: "Frozen" }));
  });

  it("renomme un rayon", async () => {
    const s = base({ "PUT /api/aisles/12": ({ body }) => ({ body: aisle(12, body.name, 2) }) });
    renderApp("/stores/1/aisles");
    await userEvent.click(await screen.findByRole("button", { name: "Rename Bakery" }));
    const d = await screen.findByRole("dialog", { name: "Rename aisle" });
    await userEvent.clear(within(d).getByLabelText("Aisle name"));
    await userEvent.type(within(d).getByLabelText("Aisle name"), "Boulangerie");
    await userEvent.click(within(d).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(s.called("PUT /api/aisles/12")[0].body).toEqual({ name: "Boulangerie" }));
  });

  it("supprime un rayon après confirmation en précisant que les produits restent", async () => {
    const s = base({ "DELETE /api/aisles/11": { status: 204 } });
    renderApp("/stores/1/aisles");
    await userEvent.click(await screen.findByRole("button", { name: "Delete Dairy" }));
    const d = await screen.findByRole("dialog", { name: "Delete Dairy?" });
    expect(within(d).getByText(/products stay in your list/)).toBeInTheDocument();
    await userEvent.click(within(d).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(s.called("DELETE /api/aisles/11")).toHaveLength(1));
  });
});

describe("Trouver un magasin", () => {
  it("propose les magasins autour de soi et ajoute celui d'OpenStreetMap", async () => {
    geolocation("ok", { latitude: 16.2411, longitude: -61.5331 });
    const s = signedInServer({
      "GET /api/stores": { body: [store()] },
      "GET /api/stores/directory": { body: [] },
      "GET /api/stores/nearby": {
        body: [{ id: null, osm_id: "node/1", name: "Leader Price", address: "Les Abymes", latitude: 16.27, longitude: -61.5, opening_hours: "", distance_km: 4.8 }],
      },
      "POST /api/stores": ({ body }) => ({ status: 201, body: { id: 9, ...body } }),
    });
    renderApp("/stores");
    await userEvent.click(await screen.findByRole("button", { name: "Find a known store" }));
    await userEvent.click(await screen.findByRole("button", { name: "Find stores near me" }));
    const list = await screen.findByRole("list", { name: "Stores nearby" });
    expect(within(list).getByText("4.8 km")).toBeInTheDocument();
    await userEvent.click(within(list).getByRole("button", { name: "Add Leader Price" }));
    await waitFor(() => expect(s.called("POST /api/stores")[0].body).toMatchObject({ name: "Leader Price", osm_id: "node/1", favorite: false }));
    expect(await within(list).findByText("Added")).toBeInTheDocument();
  });
});
