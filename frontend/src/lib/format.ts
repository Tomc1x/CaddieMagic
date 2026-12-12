import i18n from "@/i18n";

const loc = () => (i18n.language === "fr" ? "fr-FR" : "en-GB");
export const money = (n: number) => new Intl.NumberFormat(loc(), { style: "currency", currency: "EUR" }).format(n);
/** Prix au kilo / au litre / à la pièce : « 8,23 €/kg » (fr) ou « €8.23/kg » (en). */
export const unitPriceText = (value: number, label: string) => `${money(value)}${label}`;
/** Quantité lisible selon la langue : « 1,5 » (fr) ou « 1.5 » (en). */
export const amount = (n: number) => new Intl.NumberFormat(loc(), { maximumFractionDigits: 3 }).format(n);
/** Nombre à placer dans un champ de saisie : sans séparateur de milliers (« 1500 », pas « 1 500 » relu comme 1,5). */
export const inputNumber = (n: number) => new Intl.NumberFormat(loc(), { maximumFractionDigits: 3, useGrouping: false }).format(n);
/** Mois « 2026-11 » : « nov. » ou « novembre 2026 ». */
export const monthLabel = (key: string, style: "short" | "long") =>
  new Intl.DateTimeFormat(loc(), style === "short" ? { month: "short", timeZone: "UTC" } : { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${key}-01`));
/** Aujourd'hui sur le fuseau de l'appareil (et non en UTC, décalé en début de nuit). */
export const todayIso = () => new Date().toLocaleDateString("en-CA");
export const addDays = (iso: string, days: number) => new Date(Date.parse(iso) + days * 86_400_000).toISOString().slice(0, 10);
export const weekdayLabel = (iso: string) => new Intl.DateTimeFormat(loc(), { weekday: "short", day: "numeric", timeZone: "UTC" }).format(new Date(iso));
/** Quantité en unité de base, lisible : 1500 g → « 1.5 kg ». */
export const amountLabel = (value: number, unit: Unit) => {
  if (unit === "pc") return amount(value);
  if ((unit === "g" || unit === "ml") && value >= 1000) return `${amount(value / 1000)} ${unit === "g" ? "kg" : "L"}`;
  return `${amount(Math.round(value * 10) / 10)} ${unit}`;
};
export const shortDate = (iso: string) => new Intl.DateTimeFormat(loc(), { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(iso));
export const longDate = (iso: string) => new Intl.DateTimeFormat(loc(), { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(iso));

export type Unit = "g" | "kg" | "ml" | "L" | "pc";
/** Prix au kg / au L / à la pièce, pour comparer des conditionnements différents. */
export function unitPrice(price: number, qty: number, unit: Unit): { value: number; label: string } {
  if (unit === "g") return { value: (price / qty) * 1000, label: "/kg" };
  if (unit === "kg") return { value: price / qty, label: "/kg" };
  if (unit === "ml") return { value: (price / qty) * 1000, label: "/L" };
  if (unit === "L") return { value: price / qty, label: "/L" };
  return { value: price / qty, label: "/pc" };
}
/** Contenu d'un conditionnement : « 500 g », « 1.5 L » ; lot de plusieurs portions : « 3 × 200 ml ». */
export const qtyLabel = (qty: number, unit: Unit, packCount = 1): string => {
  if (packCount > 1) return `${packCount} × ${qtyLabel(Math.round((qty / packCount) * 100) / 100, unit)}`;
  if (unit === "ml" && qty >= 1000) return `${qty / 1000} L`;
  if (unit === "g" && qty >= 1000) return `${qty / 1000} kg`;
  return `${qty} ${unit}`;
};
