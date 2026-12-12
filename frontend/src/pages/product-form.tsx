import { useState, type FormEvent } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Button, Card, EmptyState, Field, LinkButton, PageHeader, SectionTitle, Select, Skeleton, Switch } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { createProduct, productKey, updateProduct, useProduct, type Product, type ProductInput } from "@/lib/catalog";
import { useErrorText } from "@/lib/errors";
import { receiptKey, updateLine } from "@/lib/receipts";
import { removePhoto, uploadPhoto } from "@/lib/photo";
import { PhotoField } from "@/components/PhotoField";
import type { Unit } from "@/lib/format";

type Values = {
  barcode: string; name: string; brand: string; quantity: string; unit: Unit; portions: string; bulk: boolean;
  kcal: string; fat: string; sugars: string; protein: string; salt: string; nutri_score: Product["nutri_score"]; allergens: string;
  image_url: string;
};
type Errors = Partial<Record<keyof Values, string>>;
const NUTRITION = ["kcal", "fat", "sugars", "protein", "salt"] as const;

const s = (n: number | null | undefined) => (n === null || n === undefined ? "" : String(n));
const fromProduct = (p: Product): Values => ({
  // le formulaire parle de portions : 3 portions de 200 ml (le serveur garde le total, 600 ml)
  barcode: p.barcode ?? "", name: p.name, brand: p.brand, quantity: s(Math.round((p.quantity / (p.pack_count ?? 1)) * 1000) / 1000), unit: p.unit,
  portions: s(p.pack_count ?? 1), bulk: !!p.bulk,
  kcal: s(p.kcal), fat: s(p.fat), sugars: s(p.sugars), protein: s(p.protein), salt: s(p.salt), nutri_score: p.nutri_score, allergens: p.allergens.join(", "),
  image_url: p.image_url ?? "",
});

/** Nombre saisi (virgule ou point) : `null` si vide, `NaN` si illisible. */
const num = (v: string) => (v.trim() === "" ? null : Number(v.trim().replace(",", ".")));

export function ProductForm() {
  const { t } = useTranslation();
  const { id } = useParams();
  const [params] = useSearchParams();
  const existing = useProduct(id);

  if (id) {
    if (existing.isPending) return <div role="status" aria-label={t("Loading")} className="mx-auto grid max-w-2xl gap-3"><Skeleton className="h-10 w-1/2" /><Skeleton className="h-14" /><Skeleton className="h-14" /></div>;
    if (existing.isError) {
      const missing = existing.error instanceof ApiError && existing.error.status === 404;
      return missing
        ? <EmptyState emoji="🔍" title={t("Product not found")} text={t("Try searching again.")} action={<LinkButton to="/search">{t("Search")}</LinkButton>} />
        : <div role="alert" className="rounded-card bg-clay-soft p-4 font-semibold">{t("We couldn't load this product")}</div>;
    }
  }
  const initial: Values = id && existing.data
    ? fromProduct(existing.data)
    : { barcode: params.get("barcode") ?? "", name: params.get("name") ?? "", brand: "", quantity: "1", unit: "pc", portions: "1", bulk: false, kcal: "", fat: "", sugars: "", protein: "", salt: "", nutri_score: "", allergens: "", image_url: "" };
  return <Form key={id ?? "new"} id={id} initial={initial} />;
}

function Form({ id, initial }: { id?: string; initial: Values }) {
  const { t } = useTranslation();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const qc = useQueryClient();
  const errorText = useErrorText();
  const [v, setV] = useState<Values>(initial);
  const [errors, setErrors] = useState<Errors>({});
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoRemoved, setPhotoRemoved] = useState(false);
  const set = <K extends keyof Values>(k: K, val: Values[K]) => setV((x) => ({ ...x, [k]: val }));

  function validate(): { input?: ProductInput; errors: Errors } {
    const e: Errors = {};
    if (!v.name.trim()) e.name = t("A name is required");
    const qty = num(v.quantity);
    if (qty === null || Number.isNaN(qty) || qty <= 0) e.quantity = t("Enter a quantity greater than 0");
    const portions = num(v.portions);
    if (portions === null || !Number.isInteger(portions) || portions < 1 || portions > 99) e.portions = t("Enter a whole number from 1 to 99");
    if (v.barcode.trim() && !/^\d{4,14}$/.test(v.barcode.trim())) e.barcode = t("A barcode has 4 to 14 digits");
    const nutrition: Record<string, number | null> = {};
    for (const k of NUTRITION) {
      const n = num(v[k]);
      if (n !== null && (Number.isNaN(n) || n < 0)) e[k] = t("Enter a number, 0 or more");
      nutrition[k] = n;
    }
    if (Object.keys(e).length) return { errors: e };
    return {
      errors: e,
      input: {
        name: v.name.trim(), brand: v.brand.trim(), quantity: Math.round(qty! * portions! * 1000) / 1000, unit: v.unit, pack_count: portions!, bulk: v.bulk,
        barcode: v.barcode.trim() || null,
        kcal: nutrition.kcal, fat: nutrition.fat, sugars: nutrition.sugars, protein: nutrition.protein, salt: nutrition.salt,
        nutri_score: v.nutri_score, allergens: v.allergens.split(",").map((a) => a.trim()).filter(Boolean), image_url: v.image_url, // garder la photo existante
      },
    };
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (pending) return;
    setError("");
    const r = validate();
    setErrors(r.errors);
    if (!r.input) return;
    setPending(true);
    try {
      let saved = id ? await updateProduct(id, r.input) : await createProduct(r.input);
      if (photo) saved = await uploadPhoto<Product>(`/products/${saved.id}/photo`, photo);
      else if (photoRemoved && saved.image_url) saved = await removePhoto<Product>(`/products/${saved.id}/photo`);
      qc.setQueryData(productKey(saved.id), saved);
      void qc.invalidateQueries({ queryKey: ["products"] });
      const receipt = params.get("receipt");
      const line = params.get("line");
      if (receipt && line) {
        await updateLine(receipt, line, { product_id: saved.id });
        await qc.invalidateQueries({ queryKey: receiptKey(receipt) });
        nav(`/scan?receipt=${receipt}`, { replace: true });
        return;
      }
      nav(`/products/${saved.id}`, { replace: true });
    } catch (err) {
      setError(errorText(err));
      setPending(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader back title={id ? t("Correct product") : t("New product")} subtitle={id ? undefined : t("Saved for your household and reused on the next scan.")} />
      <form className="grid gap-4" onSubmit={submit} noValidate>
        {error && <p role="alert" className="rounded-field bg-clay-soft p-3 text-sm font-semibold text-up">{error}</p>}
        <PhotoField current={v.image_url} picked={photo} removed={photoRemoved}
          onPick={(f) => { setPhoto(f); setPhotoRemoved(false); }} onRemove={() => { setPhoto(null); setPhotoRemoved(true); }} />
        <Field label={t("Barcode")} inputMode="numeric" value={v.barcode} onChange={(e) => set("barcode", e.target.value)} error={errors.barcode} hint={t("Optional. 4 to 14 digits.")} />
        <Field label={t("Name")} value={v.name} onChange={(e) => set("name", e.target.value)} error={errors.name} />
        <Field label={t("Brand")} value={v.brand} onChange={(e) => set("brand", e.target.value)} />
        <div className="grid grid-cols-[minmax(0,7rem)_1fr_auto] items-start gap-3">
          <Field label={t("Portions")} inputMode="numeric" value={v.portions} onChange={(e) => set("portions", e.target.value)} error={errors.portions} hint={t("3 for a pack of 3 cartons")} />
          <Field label={num(v.portions) !== null && num(v.portions)! > 1 ? t("Per portion") : t("Package quantity")} inputMode="decimal" value={v.quantity}
            onChange={(e) => set("quantity", e.target.value)} error={errors.quantity} hint={t("e.g. 200 for 200 ml")} />
          <Select label={t("Unit")} value={v.unit} onChange={(e) => set("unit", e.target.value as Unit)}>{(["g", "kg", "ml", "L", "pc"] as Unit[]).map((u) => <option key={u} value={u}>{u}</option>)}</Select>
        </div>
        <Switch checked={v.bulk} onChange={(b) => set("bulk", b)} label={t("Sold loose or kept without its packaging: the stock follows the weight")} />
        <SectionTitle>{t("Nutrition per 100 g / 100 ml")}</SectionTitle>
        <Card className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Field label={t("Energy (kcal)")} inputMode="decimal" value={v.kcal} onChange={(e) => set("kcal", e.target.value)} error={errors.kcal} />
          <Field label={t("Fat (g)")} inputMode="decimal" value={v.fat} onChange={(e) => set("fat", e.target.value)} error={errors.fat} />
          <Field label={t("Sugars (g)")} inputMode="decimal" value={v.sugars} onChange={(e) => set("sugars", e.target.value)} error={errors.sugars} />
          <Field label={t("Protein (g)")} inputMode="decimal" value={v.protein} onChange={(e) => set("protein", e.target.value)} error={errors.protein} />
          <Field label={t("Salt (g)")} inputMode="decimal" value={v.salt} onChange={(e) => set("salt", e.target.value)} error={errors.salt} />
          <Select label={t("Nutri-Score")} value={v.nutri_score} onChange={(e) => set("nutri_score", e.target.value as Values["nutri_score"])}>
            <option value="">—</option>{["A", "B", "C", "D", "E"].map((g) => <option key={g} value={g}>{g}</option>)}
          </Select>
        </Card>
        <Field label={t("Allergens")} value={v.allergens} onChange={(e) => set("allergens", e.target.value)} hint={t("Separate with commas")} />
        <div className="flex justify-end gap-3">
          <Button variant="ghost" onClick={() => nav(-1)}>{t("Cancel")}</Button>
          <Button type="submit" disabled={pending}>{t("Save product")}</Button>
        </div>
      </form>
    </div>
  );
}
