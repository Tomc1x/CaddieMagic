import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { signedInServer, store } from "@/test/server";
import { renderApp } from "@/test/render";

const line = (over: Record<string, unknown> = {}) => ({
  id: 1, raw: "NUTELLA 400G 3,19 A", label: "NUTELLA 400G", quantity: 1, price: 3.19, product: { id: 1, name: "Nutella", brand: "Ferrero", image_url: "" },
  list_item_id: 10, list_item_name: "Nutella", decision: "accepted", state: "on_list", ...over,
});
const toCheck = (over = {}) => line({ id: 2, label: "LAIT 1/2 ECR", price: 1.15, product: { id: 2, name: "Lait", brand: "", image_url: "" }, list_item_id: 11, list_item_name: "Lait demi-écrémé", decision: "pending", state: "to_check", ...over });
const known = (over = {}) => line({ id: 3, label: "BEURRE DOUX", price: 2.45, product: { id: 3, name: "Beurre doux", brand: "", image_url: "" }, list_item_id: null, list_item_name: null, decision: "pending", state: "known", ...over });
const unknown = (over = {}) => line({ id: 4, label: "SNICKERS 50G", price: 0.95, product: null, list_item_id: null, list_item_name: null, decision: "pending", state: "unknown", ...over });
const receipt = (over: Record<string, unknown> = {}) => ({
  id: 7, list_id: 1, list_name: "Saturday shop", store_id: 1, store_name: "Marché du Centre", purchased_on: "2026-11-06", status: "draft", total: 7.74, lines_total: 7.74, amount: 0,
  lines: [line(), toCheck(), known(), unknown()], checked_not_on_receipt: [{ id: 12, name: "Chips" }], ...over,
});
const photo = new File(["x"], "ticket.png", { type: "image/png" });

describe("Fin des courses : le ticket", () => {
  const base = (extra: Parameters<typeof signedInServer>[0] = {}) => signedInServer({ "GET /api/lists/1": { body: { id: 1, name: "Saturday shop", store_id: 1, archived: false, items: [], estimate: null } }, ...extra });

  it("envoie la photo et ouvre la comparaison", async () => {
    const s = base({ "POST /api/lists/1/receipts": { status: 201, body: receipt() }, "GET /api/receipts/7": { body: receipt() }, "GET /api/stores": { body: [store()] } });
    renderApp("/lists/1/receipt");
    await userEvent.upload(await screen.findByLabelText("Take a photo"), photo);
    await waitFor(() => expect(s.called("POST /api/lists/1/receipts")).toHaveLength(1));
    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("/receipts/7"));
  });

  it("permet de terminer sans ticket : les cochés vont au stock", async () => {
    const s = base({ "POST /api/lists/1/checked-to-stock": { body: { moved: 2, kept_free_items: 0 } }, "GET /api/stores": { body: [] } });
    renderApp("/lists/1/receipt");
    await userEvent.click(await screen.findByRole("button", { name: "Finish without a receipt" }));
    await waitFor(() => expect(s.called("POST /api/lists/1/checked-to-stock")).toHaveLength(1));
    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent(/^\/lists\/1$/));
    expect(await screen.findByText("2 products added to stock")).toBeInTheDocument();
  });

  it("propose la saisie à la main si la lecture n'est pas disponible", async () => {
    const s = base({ "POST /api/lists/1/receipts": { status: 503, body: { detail: "Receipt reading isn't available on this server." } }, "POST /api/lists/1/receipts/manual": { status: 201, body: receipt({ lines: [] }) }, "GET /api/receipts/7": { body: receipt({ lines: [] }) }, "GET /api/stores": { body: [] } });
    renderApp("/lists/1/receipt");
    await userEvent.upload(await screen.findByLabelText("Import an image"), photo);
    expect(await screen.findByRole("alert")).toHaveTextContent("Receipt reading isn't available");
    await userEvent.click(screen.getByRole("button", { name: "Enter it by hand" }));
    await waitFor(() => expect(s.called("POST /api/lists/1/receipts/manual")).toHaveLength(1));
    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("/receipts/7"));
  });
});

describe("Recadrage de la photo du ticket", () => {
  it("propose de recadrer, puis envoie la photo entière si on le demande", async () => {
    const created = vi.fn(() => "blob:receipt");
    Object.defineProperty(URL, "createObjectURL", { value: created, configurable: true });
    Object.defineProperty(URL, "revokeObjectURL", { value: vi.fn(), configurable: true });
    const s = signedInServer({
      "GET /api/lists/1": { body: { id: 1, name: "Courses", store_id: null, archived: false, item_count: 0, checked_count: 0, updated_at: "2026-11-05T10:00:00Z", items: [] } },
      "POST /api/lists/1/receipts": { status: 201, body: receipt() }, "GET /api/receipts/7": { body: receipt() }, "GET /api/stores": { body: [] },
    });
    renderApp("/lists/1/receipt");
    const photo = new File([new Uint8Array([0xff, 0xd8, 0xff])], "ticket.jpg", { type: "image/jpeg" });
    await userEvent.upload(await screen.findByLabelText("Take a photo"), photo);
    expect(await screen.findByText("Frame only the receipt: drag the corners, or move the frame.")).toBeInTheDocument();
    expect(s.called("POST /api/lists/1/receipts")).toHaveLength(0);
    await userEvent.click(screen.getByRole("button", { name: "Use the whole photo" }));
    await waitFor(() => expect(s.called("POST /api/lists/1/receipts")).toHaveLength(1));
    expect((s.called("POST /api/lists/1/receipts")[0].body as FormData).get("image")).toBeInstanceOf(File);
    Reflect.deleteProperty(URL, "createObjectURL");
    Reflect.deleteProperty(URL, "revokeObjectURL");
  });
});

describe("Comparaison du ticket et de la liste", () => {
  const base = (extra: Parameters<typeof signedInServer>[0] = {}, r = receipt()) =>
    signedInServer({ "GET /api/receipts/7": { body: r }, "GET /api/stores": { body: [store()] }, "GET /api/lists/1": { body: { id: 1, name: "Saturday shop", store_id: 1, archived: false, estimate: null, items: [{ id: 11, name: "Lait demi-écrémé" }] } }, "PUT /api/receipts/7/lines/2": { body: toCheck({ state: "on_list" }) }, "PUT /api/receipts/7/lines/3": { body: known({ state: "added" }) }, "PUT /api/receipts/7/lines/4": { body: unknown({ state: "secondary" }) }, ...extra });

  it("répartit les lignes selon ce qu'elles demandent", async () => {
    base();
    renderApp("/receipts/7");
    const check = (await screen.findByRole("heading", { name: "On the receipt, not checked" })).closest("section")!;
    expect(within(check).getByText("LAIT 1/2 ECR")).toBeInTheDocument();
    expect(within(check).getByText("Lait demi-écrémé")).toBeInTheDocument();
    const outside = screen.getByRole("heading", { name: "Not on your list" }).closest("section")!;
    expect(within(outside).getByText("BEURRE DOUX")).toBeInTheDocument();
    expect(within(outside).getByText("SNICKERS 50G")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Checked but not on the receipt" }).closest("section")).toHaveTextContent("Chips");
    expect(screen.getByRole("heading", { name: "All good" }).closest("section")).toHaveTextContent("NUTELLA 400G");
  });

  it("propose de cocher un article présent sur le ticket", async () => {
    const s = base();
    renderApp("/receipts/7");
    await userEvent.click(await screen.findByRole("button", { name: "Check LAIT 1/2 ECR" }));
    await waitFor(() => expect(s.called("PUT /api/receipts/7/lines/2")[0].body).toEqual({ decision: "accepted" }));
  });

  it("coche tout d'un coup", async () => {
    const s = base({}, receipt({ lines: [toCheck(), toCheck({ id: 5, label: "EAU" })] }));
    s.set("PUT /api/receipts/7/lines/5", { body: {} });
    renderApp("/receipts/7");
    await userEvent.click(await screen.findByRole("button", { name: "Check all" }));
    await waitFor(() => expect(s.called("PUT /api/receipts/7/lines/5")).toHaveLength(1));
    expect(s.called("PUT /api/receipts/7/lines/2")).toHaveLength(1);
  });

  it("ajoute au stock un produit connu hors liste", async () => {
    const s = base();
    renderApp("/receipts/7");
    await userEvent.click(await screen.findByRole("button", { name: "Add BEURRE DOUX to stock" }));
    await waitFor(() => expect(s.called("PUT /api/receipts/7/lines/3")[0].body).toEqual({ decision: "accepted" }));
  });

  it("demande de scanner les produits inconnus, ou de les passer en secondaire", async () => {
    const s = base();
    renderApp("/receipts/7");
    expect(await screen.findByRole("link", { name: "Scan the missing products (1)" })).toHaveAttribute("href", "/scan?receipt=7");
    await userEvent.click(screen.getByRole("button", { name: "Mark SNICKERS 50G as secondary" }));
    await waitFor(() => expect(s.called("PUT /api/receipts/7/lines/4")[0].body).toEqual({ decision: "secondary" }));
  });

  it("annule un classement en secondaire", async () => {
    const s = base({}, receipt({ lines: [unknown({ decision: "secondary", state: "secondary" })] }));
    renderApp("/receipts/7");
    await userEvent.click(await screen.findByRole("button", { name: "Undo SNICKERS 50G" }));
    await waitFor(() => expect(s.called("PUT /api/receipts/7/lines/4")[0].body).toEqual({ decision: "pending" }));
  });

  it("décoche un article finalement pas acheté", async () => {
    const s = base({ "PUT /api/lists/1/items/12": { body: {} } });
    renderApp("/receipts/7");
    await userEvent.click(await screen.findByRole("button", { name: "Not bought: Chips" }));
    await waitFor(() => expect(s.called("PUT /api/lists/1/items/12")[0].body).toEqual({ checked: false }));
  });

  it("signale un écart entre le total du ticket et les lignes", async () => {
    base({}, receipt({ total: 9.5 }));
    renderApp("/receipts/7");
    expect(await screen.findByText(/The receipt says €9.50 but the lines add up to €7.74/)).toBeInTheDocument();
  });

  it("corrige une ligne mal lue", async () => {
    const s = base();
    renderApp("/receipts/7");
    await userEvent.click(await screen.findByRole("button", { name: "Edit SNICKERS 50G" }));
    const d = await screen.findByRole("dialog", { name: "Edit the line" });
    const label = within(d).getByLabelText("Label");
    await userEvent.clear(label);
    await userEvent.type(label, "TWIX");
    await userEvent.clear(within(d).getByLabelText("Amount (€)"));
    await userEvent.type(within(d).getByLabelText("Amount (€)"), "1,20");
    await userEvent.selectOptions(within(d).getByLabelText("Item on the list"), "11");
    await userEvent.click(within(d).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(s.called("PUT /api/receipts/7/lines/4")[0].body).toEqual({ label: "TWIX", quantity: 1, price: 1.2, list_item_id: 11 }));
  });

  it("ajoute une ligne oubliée et valide les nombres", async () => {
    const s = base({ "POST /api/receipts/7/lines": { status: 201, body: {} } });
    renderApp("/receipts/7");
    await userEvent.click(await screen.findByRole("button", { name: "Add a line" }));
    const d = await screen.findByRole("dialog", { name: "Add a line" });
    await userEvent.type(within(d).getByLabelText("Label"), "PAIN");
    await userEvent.type(within(d).getByLabelText("Amount (€)"), "abc");
    await userEvent.click(within(d).getByRole("button", { name: "Save" }));
    expect(await within(d).findByText("Enter an amount, like 1.20")).toBeInTheDocument();
    await userEvent.clear(within(d).getByLabelText("Amount (€)"));
    await userEvent.type(within(d).getByLabelText("Amount (€)"), "1,10");
    await userEvent.click(within(d).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(s.called("POST /api/receipts/7/lines")[0].body).toEqual({ label: "PAIN", quantity: 1, price: 1.1 }));
  });

  it("change le magasin et la date du ticket", async () => {
    const s = base({ "PUT /api/receipts/7": { body: receipt() } });
    renderApp("/receipts/7");
    const date = await screen.findByLabelText("Date");
    await userEvent.clear(date);
    await userEvent.type(date, "2026-11-01");
    await waitFor(() => expect(s.called("PUT /api/receipts/7").at(-1)!.body).toEqual({ purchased_on: "2026-11-01" }));
  });

  it("annonce ce qui restera hors stock, valide et revient à la liste", async () => {
    const s = base({ "POST /api/receipts/7/confirm": { body: { moved: 2, added: 1, prices: 3, secondary: 1 } } });
    renderApp("/receipts/7");
    expect(await screen.findByText("3 lines without an answer will stay out of the stock.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Confirm" }));
    await waitFor(() => expect(s.called("POST /api/receipts/7/confirm")).toHaveLength(1));
    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent(/^\/lists\/1$/));
    expect(await screen.findByText("Receipt saved")).toBeInTheDocument();
  });

  it("abandonne un brouillon", async () => {
    const s = base({ "DELETE /api/receipts/7": { status: 204 } });
    renderApp("/receipts/7");
    await userEvent.click(await screen.findByRole("button", { name: "Discard" }));
    await waitFor(() => expect(s.called("DELETE /api/receipts/7")).toHaveLength(1));
    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent(/^\/lists\/1$/));
  });

  it("montre un ticket validé en lecture seule", async () => {
    base({}, receipt({ status: "confirmed", amount: 7.74, checked_not_on_receipt: [] }));
    renderApp("/receipts/7");
    expect(await screen.findByText("NUTELLA 400G")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Confirm" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Edit/ })).not.toBeInTheDocument();
  });

  it("indique quand le ticket n'existe pas", async () => {
    signedInServer({ "GET /api/receipts/7": { status: 404, body: { detail: "Receipt not found." } }, "GET /api/stores": { body: [] } });
    renderApp("/receipts/7");
    expect(await screen.findByText("Receipt not found")).toBeInTheDocument();
  });
});

describe("Dépenses", () => {
  const months = [["2026-06", 0], ["2026-07", 120], ["2026-08", 95], ["2026-09", 210], ["2026-10", 150], ["2026-11", 80.5]].map(([month, total]) => ({ month, total }));
  const spending = (over: Record<string, unknown> = {}) => ({ month: "2026-11", total: 80.5, previous_total: 150, secondary_total: 4.2, budget: 300, months, by_store: [{ store_id: 1, name: "Marché du Centre", total: 60 }, { store_id: null, name: null, total: 20.5 }], ...over });
  const base = (extra: Parameters<typeof signedInServer>[0] = {}) => signedInServer({ "GET /api/spending": ({ query }) => ({ body: spending(query.get("month") ? { month: query.get("month"), total: 150 } : {}) }), "GET /api/receipts": { body: [{ id: 7, store_name: "Marché du Centre", purchased_on: "2026-11-02", status: "confirmed", amount: 80.5 }, { id: 8, store_name: null, purchased_on: "2026-11-03", status: "draft", amount: 0 }] }, ...extra });

  it("montre les économies et la répartition par rayon", async () => {
    signedInServer({
      "GET /api/spending": { body: spending({ savings: 4.2, savings_lines: 3, by_category: [{ name: "Crèmerie", total: 30 }, { name: null, total: 5 }] }) },
      "GET /api/receipts": { body: [] },
    });
    renderApp("/spending");
    expect(await screen.findByText(/you saved .*4[.,]20/)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "By aisle" })).toBeInTheDocument();
    expect(screen.getByText("Crèmerie")).toBeInTheDocument();
    expect(screen.getByText("Other")).toBeInTheDocument();
  });

  it("montre le mois, le budget, les produits secondaires et les magasins", async () => {
    base();
    renderApp("/spending");
    expect(await screen.findByRole("heading", { name: "Spending" })).toBeInTheDocument();
    expect(await screen.findAllByText("€80.50")).not.toHaveLength(0);
    expect(screen.getByText("of €300.00 budget")).toBeInTheDocument();
    expect(screen.getByText("€4.20")).toBeInTheDocument();
    expect(screen.getByText("Marché du Centre", { selector: "span" })).toBeInTheDocument();
    expect(screen.getByText("Unknown store", { selector: "span" })).toBeInTheDocument();
  });

  it("n'affiche rien d'inventé", async () => {
    base();
    renderApp("/spending");
    await screen.findByRole("heading", { name: "Spending" });
    expect(screen.queryByText("Saved by choosing the right store")).not.toBeInTheDocument();
  });

  it("change de mois en touchant une barre, avec un tableau équivalent", async () => {
    const s = base();
    renderApp("/spending");
    await userEvent.click(await screen.findByRole("button", { name: "Oct: €150.00" }));
    await waitFor(() => expect(s.called("GET /api/spending").some((c) => c.path.includes("month=2026-10"))).toBe(true));
    expect(screen.getByRole("table", { name: "Monthly spending" })).toHaveTextContent("€210.00");
  });

  it("liste les tickets et signale ceux à vérifier", async () => {
    base();
    renderApp("/spending");
    expect(await screen.findByRole("link", { name: /To check/ })).toHaveAttribute("href", "/receipts/8");
  });

  it("définit le budget", async () => {
    const s = base({ "PUT /api/spending/budget": { body: { amount: 250 } } });
    renderApp("/spending");
    await userEvent.click(await screen.findByRole("button", { name: "Set the budget" }));
    const d = await screen.findByRole("dialog", { name: "Monthly budget" });
    const f = within(d).getByLabelText("Amount (€)");
    await userEvent.clear(f);
    await userEvent.type(f, "250");
    await userEvent.click(within(d).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(s.called("PUT /api/spending/budget")[0].body).toEqual({ amount: 250 }));
  });

  it("explique comment commencer quand il n'y a encore rien", async () => {
    signedInServer({ "GET /api/spending": { body: spending({ total: 0, previous_total: 0, secondary_total: 0, budget: null, months: months.map((m) => ({ ...m, total: 0 })), by_store: [] }) }, "GET /api/receipts": { body: [] } });
    renderApp("/spending");
    expect(await screen.findByText("No spending yet")).toBeInTheDocument();
  });

  it("propose de réessayer si le chargement échoue", async () => {
    signedInServer({ "GET /api/spending": { status: 500, body: { detail: "x" } }, "GET /api/receipts": { body: [] } });
    renderApp("/spending");
    expect(await screen.findByRole("alert")).toHaveTextContent("We couldn't load your spending");
  });
});
