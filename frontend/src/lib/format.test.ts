import { describe, expect, it } from "vitest";
import i18n from "@/i18n";
import { money, qtyLabel, unitPriceText } from "@/lib/format";

describe("format", () => {
  it("écrit les prix avec la décimale de la langue", async () => {
    expect(money(3.89)).toBe("€3.89");
    await i18n.changeLanguage("fr");
    expect(money(3.89).replace(/\s/g, " ")).toBe("3,89 €");
  });

  it("écrit un prix au kilo / au litre / à la pièce avec la décimale de la langue", async () => {
    expect(unitPriceText(8.225, "/kg")).toBe("€8.23/kg");
    await i18n.changeLanguage("fr");
    expect(unitPriceText(8.23, "/L").replace(/\s/g, " ")).toBe("8,23 €/L");
  });

  it("raccourcit les grandes quantités de petites unités", () => {
    expect(qtyLabel(1000, "ml")).toBe("1 L");
    expect(qtyLabel(1500, "g")).toBe("1.5 kg");
    expect(qtyLabel(250, "g")).toBe("250 g");
    expect(qtyLabel(6, "pc")).toBe("6 pc");
    expect(qtyLabel(1, "L")).toBe("1 L");
  });
});

describe("amountLabel", () => {
  it("écrit une quantité nécessaire de façon lisible", async () => {
    const { amountLabel } = await import("@/lib/format");
    expect(amountLabel(1300, "g")).toBe("1.3 kg");
    expect(amountLabel(1500, "ml")).toBe("1.5 L");
    expect(amountLabel(250, "g")).toBe("250 g");
    expect(amountLabel(9, "pc")).toBe("9");
  });
});
