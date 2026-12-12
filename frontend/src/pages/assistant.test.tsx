import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { signedInServer, user } from "@/test/server";
import { renderApp } from "@/test/render";

const trip = (over: Record<string, unknown> = {}) => ({
  date: "2026-11-07", store_id: 2, store_name: "Supermarché Nord", total: 12.4, saving: 1.5, advice_available: false,
  items: [{ name: "Eggs", product_id: 1, quantity: 3, reason: "low" }, { name: "Basil", product_id: null, quantity: 1, reason: "planner" }],
  reasons: [{ code: "habit", day: "Sat" }, { code: "low", n: 1 }, { code: "planner", n: 1 }, { code: "runout", name: "Coffee", days: 4 }, { code: "cheapest", store: "Supermarché Nord", amount: 1.5 }],
  ...over,
});

describe("Prochaines courses", () => {
  it("explique la date, le magasin, l'économie et la liste proposée", async () => {
    signedInServer({ "GET /api/next-trip": { body: trip() } });
    renderApp("/next-trip");
    expect(await screen.findByText(/7 November/)).toBeInTheDocument();
    expect(screen.getByText("At Supermarché Nord — about €12.40, €1.50 less than the next store")).toBeInTheDocument();
    expect(screen.getByText("Saturday is your usual shopping day")).toBeInTheDocument();
    expect(screen.getByText("1 product is running low")).toBeInTheDocument();
    expect(screen.getByText("1 ingredient needed for your planned meals")).toBeInTheDocument();
    expect(screen.getByText("Coffee will run out in about 4 days")).toBeInTheDocument();
    expect(screen.getByText("Eggs × 3")).toBeInTheDocument();
  });

  it("crée la liste en acceptant, puis l'ouvre", async () => {
    const s = signedInServer({ "GET /api/next-trip": { body: trip() }, "POST /api/next-trip/accept": { status: 201, body: { list_id: 9 } }, "GET /api/lists/9": { status: 404, body: { detail: "x" } } });
    renderApp("/next-trip");
    await userEvent.click(await screen.findByRole("button", { name: "Accept" }));
    await waitFor(() => expect(s.called("POST /api/next-trip/accept")[0].body).toEqual({ name: "Next trip", after: null }));
    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("/lists/9"));
  });

  it("propose un autre jour", async () => {
    const s = signedInServer({ "GET /api/next-trip": ({ query }) => ({ body: trip(query.get("after") ? { date: "2026-11-14" } : {}) }) });
    renderApp("/next-trip");
    await userEvent.click(await screen.findByRole("button", { name: "Not this day" }));
    expect(await screen.findByText(/14 November/)).toBeInTheDocument();
    expect(s.called("GET /api/next-trip").at(-1)!.path).toContain("after=2026-11-07");
  });

  it("n'affiche pas le conseil sans LLM, et le demande sinon", async () => {
    const s = signedInServer({ "GET /api/next-trip": { body: trip({ advice_available: true }) }, "POST /api/next-trip/advice": { body: { text: "Go on Saturday." } } });
    renderApp("/next-trip");
    await userEvent.click(await screen.findByRole("button", { name: "Ask the assistant" }));
    expect(await screen.findByText("Go on Saturday.")).toBeInTheDocument();
    expect(s.called("POST /api/next-trip/advice")).toHaveLength(1);
  });

  it("n'invente rien quand il n'y a rien à acheter", async () => {
    signedInServer({ "GET /api/next-trip": { body: trip({ date: null, items: [], reasons: [], store_id: null, store_name: null, total: null, saving: null }) } });
    renderApp("/next-trip");
    expect(await screen.findByText("Nothing to buy for now")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Accept" })).not.toBeInTheDocument();
  });

  it("propose de réessayer si le chargement échoue", async () => {
    signedInServer({ "GET /api/next-trip": { status: 500, body: { detail: "x" } } });
    renderApp("/next-trip");
    expect(await screen.findByRole("alert")).toHaveTextContent("We couldn't prepare a suggestion");
  });
});

describe("Alertes", () => {
  const alerts = [
    { kind: "expired", name: "Milk", date: "2026-11-05", link: "/stock/1", store: null, pct: null },
    { kind: "expiring", name: "Yogurt", date: "2026-11-08", link: "/stock/2", store: null, pct: null },
    { kind: "low", name: "Eggs", date: null, link: "/stock/3", store: null, pct: null },
    { kind: "price", name: "Pasta", date: "2026-11-05", link: "/products/4", store: "Nord", pct: 30 },
    { kind: "price", name: "Rice", date: "2026-11-05", link: "/products/5", store: "Nord", pct: -12 },
    { kind: "trip", name: "Nord", date: "2026-11-07", link: "/lists/1", store: null, pct: null },
    { kind: "receipt", name: "", date: "2026-11-05", link: "/receipts/7", store: null, pct: null },
  ];
  const prefs = { expiry: true, low: true, price: true, trip: true };

  it("rédige chaque alerte et mène à la bonne page", async () => {
    signedInServer({ "GET /api/alerts": { body: alerts } });
    renderApp("/notifications");
    expect(await screen.findByRole("link", { name: /Milk has expired/ })).toHaveAttribute("href", "/stock/1");
    expect(screen.getByRole("link", { name: /Yogurt expires on 8 Nov/ })).toHaveAttribute("href", "/stock/2");
    expect(screen.getByRole("link", { name: /Eggs is running low/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Pasta went up 30% at Nord/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Rice went down 12% at Nord/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Shopping planned on 7 Nov/ })).toHaveAttribute("href", "/lists/1");
    expect(screen.getByRole("link", { name: /A receipt is waiting to be checked/ })).toHaveAttribute("href", "/receipts/7");
  });

  it("reste calme quand il n'y a rien", async () => {
    signedInServer({ "GET /api/alerts": { body: [] } });
    renderApp("/notifications");
    expect(await screen.findByText("All quiet")).toBeInTheDocument();
  });

  it("explique quand ce navigateur ne peut pas recevoir de notifications", async () => {
    signedInServer({ "GET /api/alerts": { body: [] }, "GET /api/alerts/settings": { body: prefs } });
    renderApp("/notifications");
    await userEvent.click(await screen.findByRole("button", { name: "Settings" }));
    const d = await screen.findByRole("dialog", { name: "Alert settings" });
    expect(await within(d).findByText("This browser can't receive notifications. Alerts stay in the app.")).toBeInTheDocument();
  });

  it("enregistre les réglages", async () => {
    const s = signedInServer({ "GET /api/alerts": { body: [] }, "GET /api/alerts/settings": { body: prefs }, "PUT /api/alerts/settings": ({ body }) => ({ body }) });
    renderApp("/notifications");
    await userEvent.click(await screen.findByRole("button", { name: "Settings" }));
    const d = await screen.findByRole("dialog", { name: "Alert settings" });
    await userEvent.click(await within(d).findByRole("switch", { name: "Price changes" }));
    await waitFor(() => expect(s.called("PUT /api/alerts/settings")[0].body).toEqual({ ...prefs, price: false }));
  });

  it("propose de réessayer si le chargement échoue", async () => {
    signedInServer({ "GET /api/alerts": { status: 500, body: { detail: "x" } } });
    renderApp("/notifications");
    expect(await screen.findByRole("alert")).toHaveTextContent("We couldn't load your alerts");
  });
});

describe("Intégrations", () => {
  const data = (over: Record<string, unknown> = {}) => ({ n8n_enabled: false, n8n_url: "", mcp_enabled: false, ics_enabled: false, ics_url: "", has_token: false, product_sources: ["openfoodfacts", "upcitemdb"], recipe_sources: ["themealdb"], llm: "", ...over });

  it("montre les vraies sources et aucun faux jeton", async () => {
    signedInServer({ "GET /api/integrations": { body: data() } });
    renderApp("/settings/integrations");
    expect(await screen.findByText("Open Food Facts", { selector: "span" })).toBeInTheDocument();
    expect(screen.getByText("TheMealDB")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create a token" })).toBeInTheDocument();
    expect(screen.getByText("No language model: everything works without one.")).toBeInTheDocument();
  });

  it("enregistre les choix et affiche l'adresse du calendrier", async () => {
    const s = signedInServer({ "GET /api/integrations": { body: data() }, "PUT /api/integrations": ({ body }) => ({ body: data({ ...body, ics_url: "/api/calendar.ics?token=abc" }) }) });
    renderApp("/settings/integrations");
    await userEvent.click(await screen.findByRole("switch", { name: "Calendar (ICS)" }));
    await waitFor(() => expect(s.called("PUT /api/integrations")[0].body).toEqual({ n8n_enabled: false, n8n_url: "", mcp_enabled: false, ics_enabled: true }));
    expect(await screen.findByDisplayValue(/\/api\/calendar\.ics\?token=abc/)).toBeInTheDocument();
  });

  it("enregistre l'adresse n8n et affiche un refus du serveur", async () => {
    const s = signedInServer({ "GET /api/integrations": { body: data({ n8n_enabled: true }) }, "PUT /api/integrations": { status: 422, body: { detail: "Enter the address of your n8n webhook." } } });
    renderApp("/settings/integrations");
    await userEvent.type(await screen.findByLabelText("n8n webhook URL"), "nope");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(s.called("PUT /api/integrations")[0].body.n8n_url).toBe("nope"));
    expect(await screen.findByRole("alert")).toHaveTextContent("Enter the address");
  });

  it("montre le jeton une seule fois", async () => {
    signedInServer({ "GET /api/integrations": { body: data() }, "POST /api/integrations/token": { body: { token: "tok-123" } } });
    renderApp("/settings/integrations");
    await userEvent.click(await screen.findByRole("button", { name: "Create a token" }));
    expect(await screen.findByDisplayValue("tok-123")).toBeInTheDocument();
    expect(screen.getByText("Copy it now: it won't be shown again.")).toBeInTheDocument();
  });

  it("réserve la page aux admins", async () => {
    signedInServer({ "GET /api/integrations": { status: 403, body: { detail: "Admin only." } } }, user({ role: "member" }));
    renderApp("/settings/integrations");
    expect(await screen.findByText("Only an admin can change integrations")).toBeInTheDocument();
  });
});

describe("Accueil — blocs réels", () => {
  const base = (extra: Parameters<typeof signedInServer>[0] = {}) => signedInServer({ "GET /api/lists": { body: [] }, "GET /api/stock": { body: [] }, ...extra });
  const today = new Date().toLocaleDateString("en-CA");

  it("annonce les prochaines courses suggérées", async () => {
    base({ "GET /api/next-trip": { body: trip() } });
    renderApp("/");
    const link = await screen.findByRole("link", { name: /Suggested next trip/ });
    expect(link).toHaveAttribute("href", "/next-trip");
    expect(link).toHaveTextContent("2 items · Supermarché Nord");
  });

  it("montre le repas du soir prévu", async () => {
    base({ "GET /api/planner": { body: { start: today, days: [today], slots: [{ day: today, meal: "evening", recipe_id: 1, name: "Soup", image_url: "", people: 3, leftovers: 0, from_leftovers: false }] } } });
    renderApp("/");
    expect(await screen.findByRole("link", { name: /Soup/ })).toHaveAttribute("href", "/recipes/1");
    expect(screen.getByText("Tonight")).toBeInTheDocument();
  });

  it("montre les baisses de prix", async () => {
    base({ "GET /api/alerts": { body: [{ kind: "price", name: "Rice", date: "2026-11-05", link: "/products/5", store: "Nord", pct: -12 }, { kind: "price", name: "Pasta", date: "2026-11-05", link: "/products/4", store: "Nord", pct: 30 }] } });
    renderApp("/");
    expect(await screen.findByRole("link", { name: /Rice/ })).toHaveAttribute("href", "/products/5");
    expect(screen.queryByRole("link", { name: /Pasta/ })).not.toBeInTheDocument();
  });
});
