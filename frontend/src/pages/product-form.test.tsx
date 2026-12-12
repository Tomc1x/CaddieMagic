import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { product, signedInServer } from "@/test/server";
import { renderApp } from "@/test/render";

const fill = async (label: string, value: string) => {
  const el = await screen.findByLabelText(label);
  await userEvent.clear(el);
  if (value) await userEvent.type(el, value);
};
const submit = () => userEvent.click(screen.getByRole("button", { name: "Save product" }));

describe("Création depuis un ticket", () => {
  it("associe le nouveau produit à la ligne du ticket et reprend le scan", async () => {
    const s = signedInServer({ "POST /api/products": ({ body }) => ({ status: 201, body: product({ id: 9, ...body }) }), "PUT /api/receipts/7/lines/4": { body: {} }, "GET /api/receipts/7": { body: { id: 7, list_id: 1, list_name: "x", store_id: null, store_name: null, purchased_on: "2026-11-06", status: "draft", total: null, lines_total: 0, amount: 0, lines: [], checked_not_on_receipt: [] } }, "GET /api/stores": { body: [] } });
    renderApp("/products/new?barcode=3017620422003&receipt=7&line=4");
    await userEvent.type(await screen.findByLabelText("Name"), "Snickers");
    await userEvent.click(screen.getByRole("button", { name: "Save product" }));
    await waitFor(() => expect(s.called("PUT /api/receipts/7/lines/4")[0].body).toEqual({ product_id: 9 }));
    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("/receipts/7"));
  });
});

describe("Nouveau produit", () => {
  it("envoie les champs convertis (nombres, virgule décimale, code-barres vide, allergènes) puis ouvre la fiche", async () => {
    const s = signedInServer({
      "POST /api/products": ({ body }) => ({ status: 201, body: product({ id: 7, ...body }) }),
      "GET /api/products/7": { body: product({ id: 7, name: "Skyr" }) },
    });
    renderApp("/products/new");
    await fill("Name", "  Skyr ");
    await fill("Brand", "Arla");
    await fill("Package quantity", "0,5");
    await userEvent.selectOptions(screen.getByLabelText("Unit"), "kg");
    await fill("Energy (kcal)", "63");
    await fill("Protein (g)", "11,5");
    await userEvent.selectOptions(screen.getByLabelText("Nutri-Score"), "A");
    await fill("Allergens", "Milk, ,  Nuts ");
    await submit();
    expect(await screen.findByRole("heading", { name: "Skyr" })).toBeInTheDocument();
    expect(s.called("POST /api/products")[0].body).toEqual({
      name: "Skyr", brand: "Arla", quantity: 0.5, unit: "kg", pack_count: 1, bulk: false, barcode: null,
      kcal: 63, fat: null, sugars: null, protein: 11.5, salt: null, nutri_score: "A", allergens: ["Milk", "Nuts"], image_url: "",
    });
  });

  it("préremplit le nom et le code-barres venus de la recherche ou du scan", async () => {
    signedInServer();
    renderApp("/products/new?name=Skyr&barcode=5000000000007");
    expect(await screen.findByLabelText("Name")).toHaveValue("Skyr");
    expect(screen.getByLabelText("Barcode")).toHaveValue("5000000000007");
  });

  it("valide les champs avant d'appeler le serveur", async () => {
    const s = signedInServer();
    renderApp("/products/new");
    await fill("Name", "");
    await fill("Package quantity", "0");
    await fill("Barcode", "12ab");
    await fill("Energy (kcal)", "-4");
    await submit();
    expect(await screen.findByText("A name is required")).toBeInTheDocument();
    expect(screen.getByText("Enter a quantity greater than 0")).toBeInTheDocument();
    expect(screen.getByText("A barcode has 4 to 14 digits")).toBeInTheDocument();
    expect(screen.getByText("Enter a number, 0 or more")).toBeInTheDocument();
    expect(s.called("POST /api/products")).toHaveLength(0);
  });

  it("refuse une quantité non numérique", async () => {
    const s = signedInServer();
    renderApp("/products/new");
    await fill("Name", "X");
    await fill("Package quantity", "abc");
    await submit();
    expect(await screen.findByText("Enter a quantity greater than 0")).toBeInTheDocument();
    expect(s.called("POST /api/products")).toHaveLength(0);
  });

  it("affiche le message du serveur si le code-barres existe déjà", async () => {
    signedInServer({ "POST /api/products": { status: 409, body: { detail: "A product with this barcode already exists." } } });
    renderApp("/products/new");
    await fill("Name", "X");
    await fill("Package quantity", "1");
    await fill("Barcode", "5000000000007");
    await submit();
    expect(await screen.findByRole("alert")).toHaveTextContent("A product with this barcode already exists.");
  });

  it("empêche le double envoi", async () => {
    let release: (v: unknown) => void = () => {};
    const s = signedInServer({ "POST /api/products": () => new Promise((r) => (release = r)) as never });
    renderApp("/products/new");
    await fill("Name", "X");
    await fill("Package quantity", "1");
    const btn = screen.getByRole("button", { name: "Save product" });
    await userEvent.click(btn);
    await waitFor(() => expect(btn).toBeDisabled());
    await userEvent.click(btn);
    expect(s.called("POST /api/products")).toHaveLength(1);
    release({ status: 500, body: { detail: "x" } });
  });
});

describe("Correction d'un produit", () => {
  it("charge la fiche, envoie les modifications puis revient à la fiche", async () => {
    const s = signedInServer({
      "GET /api/products/1": () => ({ body: product({ confidence: 0.5, quantity: 1, unit: "pc", barcode: null }) }),
      "PUT /api/products/1": ({ body }) => ({ body: product({ ...body, confidence: 1 }) }),
    });
    renderApp("/products/1/edit");
    expect(await screen.findByRole("heading", { name: "Correct product" })).toBeInTheDocument();
    expect(screen.getByLabelText("Name")).toHaveValue("Semi-skimmed milk");
    await userEvent.selectOptions(screen.getByLabelText("Unit"), "L");
    await submit();
    await waitFor(() => expect(s.called("PUT /api/products/1")).toHaveLength(1));
    expect(s.called("PUT /api/products/1")[0].body).toMatchObject({ name: "Semi-skimmed milk", unit: "L", quantity: 1, barcode: null, nutri_score: "B", allergens: ["Milk"] });
    expect(await screen.findByRole("heading", { name: "Semi-skimmed milk" })).toBeInTheDocument();
  });

  it("garde la photo existante en corrigeant la fiche", async () => {
    const s = signedInServer({
      "GET /api/products/1": { body: product({ image_url: "https://images.openfoodfacts.org/milk.jpg" }) },
      "PUT /api/products/1": ({ body }) => ({ body: product(body) }),
    });
    renderApp("/products/1/edit");
    await screen.findByRole("heading", { name: "Correct product" });
    await submit();
    await waitFor(() => expect(s.called("PUT /api/products/1")[0].body.image_url).toBe("https://images.openfoodfacts.org/milk.jpg"));
  });

  it("envoie la photo choisie après l'enregistrement", async () => {
    const s = signedInServer({
      "GET /api/products/1": { body: product() },
      "PUT /api/products/1": ({ body }) => ({ body: product(body) }),
      "POST /api/products/1/photo": { body: product({ image_url: "/media/products/abc.jpg" }) },
    });
    renderApp("/products/1/edit");
    await screen.findByRole("heading", { name: "Correct product" });
    const file = new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], "milk.jpg", { type: "image/jpeg" });
    await userEvent.upload(screen.getByLabelText("Add a photo"), file);
    await submit();
    await waitFor(() => expect(s.called("POST /api/products/1/photo")).toHaveLength(1));
    expect(s.called("POST /api/products/1/photo")[0].body).toBeInstanceOf(FormData);
    expect((s.called("POST /api/products/1/photo")[0].body as FormData).get("image")).toBeTruthy();
  });

  it("indique si le produit à corriger n'existe pas", async () => {
    signedInServer({ "GET /api/products/9": { status: 404, body: { detail: "Product not found." } } });
    renderApp("/products/9/edit");
    expect(await screen.findByText("Product not found")).toBeInTheDocument();
  });
});

describe("Lots de plusieurs portions et vrac", () => {
  it("3 briques de 200 ml : envoie le total et le nombre de portions", async () => {
    const s = signedInServer({
      "POST /api/products": ({ body }) => ({ status: 201, body: product({ id: 8, ...body }) }),
      "GET /api/products/8": { body: product({ id: 8, name: "Sauce tomate", quantity: 600, unit: "ml", pack_count: 3 }) },
    });
    renderApp("/products/new");
    await fill("Name", "Sauce tomate");
    await fill("Portions", "3");
    await fill("Per portion", "200");
    await userEvent.selectOptions(screen.getByLabelText("Unit"), "ml");
    await submit();
    await waitFor(() => expect(s.called("POST /api/products")[0].body).toMatchObject({ quantity: 600, unit: "ml", pack_count: 3, bulk: false }));
    expect(await screen.findByText(/3 × 200 ml/)).toBeInTheDocument();
  });

  it("à la modification, affiche le contenu d'une portion et la case vrac", async () => {
    const s = signedInServer({
      "GET /api/products/8": { body: product({ id: 8, name: "Crème fraîche", quantity: 80, unit: "ml", pack_count: 4 }) },
      "PUT /api/products/8": ({ body }) => ({ body: product({ id: 8, ...body }) }),
    });
    renderApp("/products/8/edit");
    expect(await screen.findByLabelText("Per portion")).toHaveValue("20");
    expect(screen.getByLabelText("Portions")).toHaveValue("4");
    await userEvent.click(screen.getByRole("switch", { name: /Sold loose/ }));
    await fill("Portions", "0");
    await submit();
    expect(await screen.findByText("Enter a whole number from 1 to 99")).toBeInTheDocument();
    await fill("Portions", "4");
    await submit();
    await waitFor(() => expect(s.called("PUT /api/products/8")[0].body).toMatchObject({ quantity: 80, pack_count: 4, bulk: true }));
  });
});
