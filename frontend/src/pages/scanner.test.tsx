import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { product, signedInServer } from "@/test/server";
import { renderApp } from "@/test/render";

const zxing = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock("@/lib/zxingDetector", () => ({ createZxingDetector: zxing.create }));

const CODE = "3017620422003";

function stubCamera(opts: { code?: string; denied?: boolean; noDetector?: boolean; insecure?: boolean } = {}) {
  const stop = vi.fn();
  const track = { stop, getCapabilities: () => ({ torch: true }), applyConstraints: vi.fn().mockResolvedValue(undefined) };
  const stream = { getTracks: () => [track], getVideoTracks: () => [track] };
  if (opts.insecure) {
    Object.defineProperty(navigator, "mediaDevices", { value: undefined, configurable: true });
  } else {
    Object.defineProperty(navigator, "mediaDevices", {
      value: { getUserMedia: opts.denied ? vi.fn().mockRejectedValue(new DOMException("denied", "NotAllowedError")) : vi.fn().mockResolvedValue(stream) },
      configurable: true,
    });
  }
  if (opts.noDetector) {
    delete (window as unknown as { BarcodeDetector?: unknown }).BarcodeDetector;
  } else {
    (window as unknown as { BarcodeDetector: unknown }).BarcodeDetector = class {
      static getSupportedFormats = async () => ["ean_13"];
      detect = vi.fn().mockResolvedValue(opts.code ? [{ rawValue: opts.code }] : []);
    };
  }
  return { stop, track };
}

beforeEach(() => {
  zxing.create.mockReset();
  HTMLMediaElement.prototype.play = vi.fn().mockResolvedValue(undefined);
  stubCamera();
});
afterEach(() => {
  delete (window as unknown as { BarcodeDetector?: unknown }).BarcodeDetector;
});

const openManual = async () => {
  await userEvent.click(await screen.findByRole("button", { name: "Enter the code manually" }));
  return screen.findByRole("dialog", { name: "Enter a barcode" });
};
const typeCode = async (dialog: HTMLElement, code: string) => {
  await userEvent.type(within(dialog).getByLabelText("Barcode"), code);
  await userEvent.click(within(dialog).getByRole("button", { name: "Look up" }));
};

describe("Scanner — ajout au stock", () => {
  it("propose d'ajouter le produit trouvé au stock", async () => {
    const s = signedInServer({ "GET /api/products/lookup": { body: product({ id: 5 }) }, "POST /api/stock": { status: 201, body: {} } });
    renderApp("/scan");
    await typeCode(await openManual(), CODE);
    const found = await screen.findByRole("dialog", { name: "Product found" });
    await userEvent.click(within(found).getByRole("button", { name: "Add to stock" }));
    const d = await screen.findByRole("dialog", { name: "Add to stock" });
    await userEvent.click(within(d).getByRole("button", { name: "Add" }));
    await waitFor(() => expect(s.called("POST /api/stock")[0].body).toMatchObject({ product_id: 5, quantity: 1 }));
  });
});

describe("Scanner — produits manquants d'un ticket", () => {
  const line = (over = {}) => ({ id: 4, raw: "", label: "SNICKERS 50G", quantity: 1, price: 0.95, product: null, list_item_id: null, list_item_name: null, decision: "pending", state: "unknown", ...over });
  const receipt = (lines: unknown[]) => ({ id: 7, list_id: 1, list_name: "x", store_id: null, store_name: null, purchased_on: "2026-11-06", status: "draft", total: null, lines_total: 0, amount: 0, lines, checked_not_on_receipt: [] });

  it("nomme le produit à scanner et l'associe à la ligne du ticket, sans ouvrir la fiche", async () => {
    let lines: unknown[] = [line(), line({ id: 5, label: "TWIX" })];
    const s = signedInServer({
      "GET /api/receipts/7": () => ({ body: receipt(lines) }),
      "GET /api/products/lookup": { body: product({ id: 5 }) },
      "PUT /api/receipts/7/lines/4": () => { lines = [line({ id: 5, label: "TWIX" })]; return { body: {} }; },
    });
    renderApp("/scan?receipt=7");
    expect(await screen.findByText("SNICKERS 50G")).toBeInTheDocument();
    expect(screen.getByText("2 products left")).toBeInTheDocument();
    await typeCode(await openManual(), CODE);
    await waitFor(() => expect(s.called("PUT /api/receipts/7/lines/4")[0].body).toEqual({ product_id: 5 }));
    expect(await screen.findByText("TWIX")).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Product found" })).not.toBeInTheDocument();
  });

  it("laisse passer un produit en secondaire, et revient au ticket quand il n'en reste plus", async () => {
    let lines: unknown[] = [line()];
    const s = signedInServer({ "GET /api/receipts/7": () => ({ body: receipt(lines) }), "PUT /api/receipts/7/lines/4": () => { lines = []; return { body: {} }; }, "GET /api/stores": { body: [] } });
    renderApp("/scan?receipt=7");
    await userEvent.click(await screen.findByRole("button", { name: "Not worth tracking" }));
    await waitFor(() => expect(s.called("PUT /api/receipts/7/lines/4")[0].body).toEqual({ decision: "secondary" }));
    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent(/^\/receipts\/7$/));
  });

  it("garde le lien avec le ticket quand le produit est à créer", async () => {
    signedInServer({ "GET /api/receipts/7": { body: receipt([line()]) }, "GET /api/products/lookup": { status: 404, body: { detail: "Not found" } } });
    renderApp("/scan?receipt=7");
    await screen.findByText("SNICKERS 50G");
    await typeCode(await openManual(), CODE);
    const d = await screen.findByRole("dialog", { name: "We couldn't find it" });
    expect(within(d).getByRole("link", { name: "Create this product" })).toHaveAttribute("href", `/products/new?barcode=${CODE}&receipt=7&line=4`);
  });
});

describe("Scanner — saisie manuelle", () => {
  it("trouve un produit et propose d'ouvrir sa fiche", async () => {
    const s = signedInServer({ "GET /api/products/lookup": { body: product({ id: 5, name: "Hazelnut spread", brand: "Nutella", quantity: 400, unit: "g", nutri_score: "E" }) } });
    renderApp("/scan");
    await typeCode(await openManual(), CODE);
    const found = await screen.findByRole("dialog", { name: "Product found" });
    expect(within(found).getByText("Hazelnut spread")).toBeInTheDocument();
    expect(within(found).getByRole("link", { name: "View details" })).toHaveAttribute("href", "/products/5");
    expect(s.called("GET /api/products/lookup")[0].path).toContain(`barcode=${CODE}`);
  });

  it("signale un produit introuvable et propose de le créer avec le code déjà rempli", async () => {
    signedInServer({ "GET /api/products/lookup": { status: 404, body: { detail: "Product not found." } } });
    renderApp("/scan");
    await typeCode(await openManual(), CODE);
    const d = await screen.findByRole("dialog", { name: "We couldn't find it" });
    expect(within(d).getByRole("link", { name: "Create this product" })).toHaveAttribute("href", `/products/new?barcode=${CODE}`);
  });

  it("explique que les sources sont injoignables et permet de réessayer", async () => {
    const s = signedInServer({ "GET /api/products/lookup": { status: 503, body: { detail: "Product sources are unreachable right now." } } });
    renderApp("/scan");
    await typeCode(await openManual(), CODE);
    const d = await screen.findByRole("dialog", { name: "Sources unreachable" });
    expect(within(d).getByText("Product sources are unreachable right now.")).toBeInTheDocument();
    s.set("GET /api/products/lookup", { body: product({ id: 3 }) });
    await userEvent.click(within(d).getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("dialog", { name: "Product found" })).toBeInTheDocument();
  });

  it("affiche l'erreur du serveur pour un code invalide, dans le champ", async () => {
    signedInServer({ "GET /api/products/lookup": { status: 422, body: { detail: "This barcode looks invalid. Check the digits." } } });
    renderApp("/scan");
    const dialog = await openManual();
    await typeCode(dialog, "3017620422004");
    expect(await within(dialog).findByText("This barcode looks invalid. Check the digits.")).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Product found" })).not.toBeInTheDocument();
  });

  it("refuse un code trop court ou non numérique sans appeler le serveur", async () => {
    const s = signedInServer();
    renderApp("/scan");
    const dialog = await openManual();
    await typeCode(dialog, "12ab");
    expect(await within(dialog).findByText("Enter 8 to 14 digits")).toBeInTheDocument();
    expect(s.called("GET /api/products/lookup")).toHaveLength(0);
  });

  it("lance la recherche tout de suite quand l'adresse contient ?code=", async () => {
    const s = signedInServer({ "GET /api/products/lookup": { body: product({ id: 8 }) } });
    renderApp(`/scan?code=${CODE}`);
    expect(await screen.findByRole("dialog", { name: "Product found" })).toBeInTheDocument();
    expect(s.called("GET /api/products/lookup")).toHaveLength(1);
  });
});

describe("Scanner — ajout à une liste", () => {
  it("propose d'ajouter le produit trouvé à une liste", async () => {
    const lists = [{ id: 3, name: "Saturday shop", store_id: null, archived: false, item_count: 1, checked_count: 0, updated_at: "2026-11-04T10:00:00Z" }];
    const s = signedInServer({
      "GET /api/products/lookup": { body: product({ id: 5 }) },
      "GET /api/lists": { body: lists },
      "POST /api/lists/3/items": { status: 201, body: { id: 1 } },
    });
    renderApp("/scan");
    await typeCode(await openManual(), CODE);
    const found = await screen.findByRole("dialog", { name: "Product found" });
    await userEvent.click(within(found).getByRole("button", { name: "Add to list" }));
    const picker = await screen.findByRole("dialog", { name: "Add to a list" });
    await userEvent.click(await within(picker).findByRole("button", { name: /^Saturday shop/ }));
    await waitFor(() => expect(s.called("POST /api/lists/3/items")[0].body).toEqual({ product_id: 5, quantity: 1 }));
    expect(await screen.findByText("Added to Saturday shop")).toBeInTheDocument(); // retour visible même sans barre de navigation
  });
});

describe("Scanner — caméra", () => {
  it("lit un code-barres avec la caméra et ne le cherche qu'une fois", async () => {
    stubCamera({ code: CODE });
    const s = signedInServer({ "GET /api/products/lookup": { body: product({ id: 6 }) } });
    renderApp("/scan");
    expect(await screen.findByRole("dialog", { name: "Product found" }, { timeout: 3000 })).toBeInTheDocument();
    await act(() => new Promise((r) => setTimeout(r, 700))); // la caméra continue de voir le même code
    expect(s.called("GET /api/products/lookup")).toHaveLength(1);
  });

  it("libère la caméra en quittant la page", async () => {
    const { stop } = stubCamera();
    signedInServer();
    const { unmount } = renderApp("/scan");
    await waitFor(() => expect((navigator.mediaDevices.getUserMedia as ReturnType<typeof vi.fn>).mock.calls.length).toBe(1));
    unmount();
    expect(stop).toHaveBeenCalled();
  });

  it("explique le refus d'accès à la caméra et garde la saisie manuelle", async () => {
    stubCamera({ denied: true });
    signedInServer();
    renderApp("/scan");
    expect(await screen.findByText("Camera access was denied. You can still enter the code manually.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Enter the code manually" })).toBeInTheDocument();
  });

  it("explique qu'une connexion sécurisée est nécessaire quand la caméra est indisponible", async () => {
    stubCamera({ insecure: true });
    signedInServer();
    renderApp("/scan");
    expect(await screen.findByText("The camera needs a secure (https) connection. Enter the code manually for now.")).toBeInTheDocument();
  });

  it("sans API native, lit les codes avec le lecteur de repli", async () => {
    stubCamera({ noDetector: true });
    zxing.create.mockResolvedValue({ detect: vi.fn().mockResolvedValue([{ rawValue: CODE }]) });
    const s = signedInServer({ "GET /api/products/lookup": { body: product({ id: 4 }) } });
    renderApp("/scan");
    expect(await screen.findByRole("dialog", { name: "Product found" }, { timeout: 3000 })).toBeInTheDocument();
    expect(s.called("GET /api/products/lookup")[0].path).toContain(`barcode=${CODE}`);
    expect(zxing.create).toHaveBeenCalledTimes(1);
  });

  it("explique quand ni l'API native ni le lecteur de repli ne sont disponibles", async () => {
    stubCamera({ noDetector: true });
    zxing.create.mockRejectedValue(new Error("wasm failed"));
    signedInServer();
    renderApp("/scan");
    expect(await screen.findByText("This browser can't read barcodes with the camera yet. Enter the code manually.")).toBeInTheDocument();
  });

  it("n'utilise pas le lecteur de repli quand l'API native existe", async () => {
    stubCamera();
    signedInServer();
    renderApp("/scan");
    await screen.findByRole("button", { name: "Enter the code manually" });
    await act(() => new Promise((r) => setTimeout(r, 300)));
    expect(zxing.create).not.toHaveBeenCalled();
  });

  it("propose la lampe torche quand la caméra la prend en charge", async () => {
    const { track } = stubCamera();
    signedInServer();
    renderApp("/scan");
    const torch = await screen.findByRole("button", { name: "Torch" });
    await userEvent.click(torch);
    await waitFor(() => expect(track.applyConstraints).toHaveBeenCalledWith({ advanced: [{ torch: true }] }));
    expect(torch).toHaveAttribute("aria-pressed", "true");
  });
});
