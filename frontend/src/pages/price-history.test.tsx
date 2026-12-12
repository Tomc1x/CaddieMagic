import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { product, signedInServer, store } from "@/test/server";
import { renderApp } from "@/test/render";

const reading = (id: number, store_id: number, price: number, observed_on: string, unit_price = price, can_delete = true) => ({ id, store_id, price, observed_on, source: "manual", unit_price, unit_label: "/L", can_delete });
const stores = [store({ id: 1, name: "Marché du Centre" }), store({ id: 2, name: "Supermarché Nord" })];
const readings = [reading(1, 1, 1.05, "2026-07-01"), reading(2, 2, 1.02, "2026-08-01"), reading(3, 1, 1.15, "2026-10-30")];

function setup(extra: Parameters<typeof signedInServer>[0] = {}) {
  return signedInServer({
    "GET /api/products/1": { body: product() },
    "GET /api/products/1/prices": ({ query }) => ({ body: query.get("store_id") ? readings.filter((r) => String(r.store_id) === query.get("store_id")) : readings }),
    "GET /api/stores": { body: stores },
    ...extra,
  });
}

describe("Historique des prix", () => {
  it("affiche le graphique, la légende et les relevés du plus récent au plus ancien", async () => {
    setup();
    renderApp("/products/1/prices");
    expect(await screen.findByRole("img", { name: "Price history chart" })).toBeInTheDocument();
    const rows = await screen.findAllByRole("row");
    expect(within(rows[1]).getByText("Marché du Centre")).toBeInTheDocument();
    expect(within(rows[1]).getByText("€1.15")).toBeInTheDocument();
    expect(within(rows.at(-1)!).getByText("€1.05")).toBeInTheDocument();
    expect(screen.getByText(/Semi-skimmed milk/)).toBeInTheDocument();
  });

  it("indique l'évolution depuis le premier relevé", async () => {
    setup();
    renderApp("/products/1/prices");
    expect(await screen.findByText("since the first reading")).toBeInTheDocument();
    expect(screen.getByText("+10%")).toBeInTheDocument(); // 1,05 → 1,15
  });

  it("filtre par magasin en interrogeant le serveur", async () => {
    const s = setup();
    renderApp("/products/1/prices");
    await userEvent.click(await screen.findByRole("radio", { name: "Supermarché Nord" }));
    await waitFor(() => expect(s.called("GET /api/products/1/prices").some((c) => c.path.includes("store_id=2"))).toBe(true));
    await waitFor(() => expect(screen.queryByText("€1.15")).not.toBeInTheDocument());
    expect(screen.getByText("€1.02")).toBeInTheDocument();
  });

  it("enregistre un nouveau prix puis actualise la liste", async () => {
    let list = [...readings];
    const s = setup({
      "GET /api/products/1/prices": () => ({ body: list }),
      "POST /api/products/1/prices": ({ body }) => { list = [...list, reading(9, body.store_id, body.price, body.observed_on)]; return { status: 201, body: list.at(-1) }; },
    });
    renderApp("/products/1/prices");
    await userEvent.click(await screen.findByRole("button", { name: "Add a price" }));
    const dialog = await screen.findByRole("dialog", { name: "Add a price" });
    await userEvent.selectOptions(within(dialog).getByLabelText("Store"), "2");
    await userEvent.type(within(dialog).getByLabelText("Price (€)"), "1,19");
    await userEvent.clear(within(dialog).getByLabelText("Date"));
    await userEvent.type(within(dialog).getByLabelText("Date"), "2026-11-02");
    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(s.called("POST /api/products/1/prices")[0].body).toEqual({ store_id: 2, price: 1.19, observed_on: "2026-11-02" }));
    expect(await screen.findByText("€1.19")).toBeInTheDocument();
  });

  it("valide le prix et la date avant d'appeler le serveur", async () => {
    const s = setup();
    renderApp("/products/1/prices");
    await userEvent.click(await screen.findByRole("button", { name: "Add a price" }));
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(await within(dialog).findByText("Enter a price greater than 0")).toBeInTheDocument();
    await userEvent.type(within(dialog).getByLabelText("Price (€)"), "1,999");
    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(await within(dialog).findByText("A price has at most 2 decimals")).toBeInTheDocument();
    const tomorrow = new Date(Date.now() + 86_400_000).toLocaleDateString("sv-SE");
    await userEvent.clear(within(dialog).getByLabelText("Price (€)"));
    await userEvent.type(within(dialog).getByLabelText("Price (€)"), "1.2");
    await userEvent.clear(within(dialog).getByLabelText("Date"));
    await userEvent.type(within(dialog).getByLabelText("Date"), tomorrow);
    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(await within(dialog).findByText("The date can't be in the future")).toBeInTheDocument();
    expect(s.called("POST /api/products/1/prices")).toHaveLength(0);
  });

  it("affiche l'erreur du serveur dans la feuille", async () => {
    setup({ "POST /api/products/1/prices": { status: 404, body: { detail: "Store not found." } } });
    renderApp("/products/1/prices");
    await userEvent.click(await screen.findByRole("button", { name: "Add a price" }));
    const dialog = await screen.findByRole("dialog");
    await userEvent.type(within(dialog).getByLabelText("Price (€)"), "1.2");
    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Store not found.");
  });

  it("invite à créer un magasin quand il n'y en a aucun", async () => {
    setup({ "GET /api/stores": { body: [] } });
    renderApp("/products/1/prices");
    await userEvent.click(await screen.findByRole("button", { name: "Add a price" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Add a store first to record prices.")).toBeInTheDocument();
    expect(within(dialog).getByRole("link", { name: "Add a store" })).toHaveAttribute("href", "/stores");
  });

  it("affiche un état vide quand aucun prix n'est relevé", async () => {
    setup({ "GET /api/products/1/prices": { body: [] } });
    renderApp("/products/1/prices");
    expect(await screen.findByText("No price yet")).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: "Price history chart" })).not.toBeInTheDocument();
  });

  it("affiche une erreur avec Réessayer si le chargement échoue", async () => {
    setup({ "GET /api/products/1/prices": { status: 500, body: { detail: "Server error" } } });
    renderApp("/products/1/prices");
    expect(await screen.findByRole("alert")).toHaveTextContent("We couldn't load the price history");
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  describe("Suppression d'un relevé", () => {
    it("demande confirmation puis supprime, et actualise la liste", async () => {
      let list = [...readings];
      const s = setup({
        "GET /api/products/1/prices": () => ({ body: list }),
        "DELETE /api/products/1/prices/3": () => { list = list.filter((r) => r.id !== 3); return { status: 204 }; },
      });
      renderApp("/products/1/prices");
      await userEvent.click(await screen.findByRole("button", { name: "Delete the price of 30 Oct" }));
      const d = await screen.findByRole("dialog", { name: "Delete this price?" });
      expect(s.called("DELETE /api/products/1/prices/3")).toHaveLength(0);
      await userEvent.click(within(d).getByRole("button", { name: "Delete" }));
      await waitFor(() => expect(screen.queryByText("€1.15")).not.toBeInTheDocument());
      expect(s.called("DELETE /api/products/1/prices/3")).toHaveLength(1);
    });

    it("ne propose pas la suppression des relevés d'un autre membre", async () => {
      setup({ "GET /api/products/1/prices": { body: [reading(1, 1, 1.05, "2026-07-01", 1.05, false), reading(3, 1, 1.15, "2026-10-30", 1.15, true)] } });
      renderApp("/products/1/prices");
      await screen.findByText("€1.05");
      expect(screen.getAllByRole("button", { name: /^Delete the price of/ })).toHaveLength(1);
    });

    it("affiche l'erreur du serveur", async () => {
      setup({ "DELETE /api/products/1/prices/3": { status: 403, body: { detail: "Admins only." } } });
      renderApp("/products/1/prices");
      await userEvent.click(await screen.findByRole("button", { name: "Delete the price of 30 Oct" }));
      await userEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Delete" }));
      expect(await screen.findByRole("alert")).toHaveTextContent("Admins only.");
    });
  });
});
