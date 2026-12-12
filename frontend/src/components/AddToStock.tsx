import { useId, useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { Barcode, Check, Scales } from "@phosphor-icons/react";
import { Button, Chip, Field, LinkButton, ProductThumb, Row, Select, Sheet, Skeleton, useToast } from "@/components/ui";
import { useProductSearch, type ProductListItem } from "@/lib/catalog";
import { useErrorText } from "@/lib/errors";
import { useFoods } from "@/lib/foods";
import { amount, qtyLabel } from "@/lib/format";
import { addBulkToStock, addToStock, baseUnitOf, parseAmount, parseQuantity, stockKey, useStock, type BulkInput } from "@/lib/stock";
import { useDebounced } from "@/lib/useDebounced";

type Target = Pick<ProductListItem, "id" | "name" | "brand" | "quantity" | "unit" | "image_url" | "pack_count" | "bulk">;
const packText = (p: Target, t: TFunction) =>
  [p.brand, p.bulk ? t("Bulk") : p.quantity ? qtyLabel(p.quantity, p.unit, p.pack_count) : ""].filter(Boolean).join(" · ");

function usePlaces() {
  const { t } = useTranslation();
  const stock = useStock();
  return [...new Set([...(stock.data ?? []).map((s) => s.place).filter(Boolean), t("Fridge"), t("Freezer"), t("Pantry")])];
}

/** Feuille « Ajouter au stock » : pour un produit donné, ou après l'avoir cherché dans le catalogue. */
export function AddToStockSheet({ product, quantity = 1, open, onClose }: { product?: Target | null; quantity?: number; open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  // Le contenu n'existe que feuille ouverte : chaque ouverture repart d'un formulaire vierge.
  return <Sheet open={open} onClose={onClose} title={t("Add to stock")}><Content preset={product ?? null} initial={quantity} onClose={onClose} /></Sheet>;
}

function Content({ preset, initial, onClose }: { preset: Target | null; initial: number; onClose: () => void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const toast = useToast();
  const errorText = useErrorText();
  const placesId = useId();
  const places = usePlaces();
  const [picked, setPicked] = useState<Target | null>(preset);
  const [loose, setLoose] = useState(false);
  const [quantity, setQuantity] = useState(preset?.bulk ? "" : amount(initial));
  const [place, setPlace] = useState("");
  const [expires, setExpires] = useState("");
  const [quantityError, setQuantityError] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  if (loose) return <BulkForm onBack={() => setLoose(false)} onDone={onClose} />;
  if (!picked) return <ProductPicker onPick={(p) => { setPicked(p); if (p.bulk) setQuantity(""); }} onLoose={() => setLoose(true)} />;
  // vrac : on saisit directement le poids ou le nombre de pièces ; sinon, un nombre de paquets
  const base = baseUnitOf(picked.unit);
  const byAmount = !!picked.bulk;

  async function submit(e: FormEvent) {
    e.preventDefault();
    const n = byAmount ? parseAmount(quantity) : parseQuantity(quantity);
    if (!n) return setQuantityError(byAmount ? t("Enter a quantity above 0, with at most 3 decimals") : t("Enter a quantity above 0 and below 1000, with at most 3 decimals"));
    setQuantityError("");
    setError("");
    setPending(true);
    try {
      const where = { product_id: picked!.id, place: place.trim(), expires_on: expires || null };
      await addToStock(byAmount ? { ...where, quantity: 1, amount: n } : { ...where, quantity: n });
      await qc.invalidateQueries({ queryKey: stockKey });
      toast(t("Added to stock"));
      onClose();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="grid gap-4" onSubmit={submit} noValidate>
      {error && <p role="alert" className="rounded-field bg-clay-soft p-3 text-sm font-semibold text-up">{error}</p>}
      <div className="flex items-center gap-3">
        <ProductThumb src={picked.image_url} size={48} />
        <div className="min-w-0 flex-1"><p className="truncate font-semibold">{picked.name}</p><p className="truncate text-sm text-ink-2">{packText(picked, t)}</p></div>
        {!preset && <Button variant="ghost" className="min-h-11 px-4 text-sm" onClick={() => setPicked(null)}>{t("Change")}</Button>}
      </div>
      <div className="grid items-start gap-3 sm:grid-cols-2">
        <Field label={byAmount ? t("Quantity ({{unit}})", { unit: base === "pc" ? t("pieces") : base }) : t("Quantity")} inputMode="decimal" value={quantity}
          onChange={(e) => setQuantity(e.target.value)} error={quantityError} />
        <Field label={t("Expiry date")} type="date" value={expires} onChange={(e) => setExpires(e.target.value)} />
      </div>
      <Field label={t("Location")} list={placesId} maxLength={60} placeholder={t("e.g. Fridge")} value={place} onChange={(e) => setPlace(e.target.value)} />
      <datalist id={placesId}>{places.map((p) => <option key={p} value={p} />)}</datalist>
      <Button type="submit" disabled={pending}>{t("Add")}</Button>
    </form>
  );
}

function ProductPicker({ onPick, onLoose }: { onPick: (p: Target) => void; onLoose: () => void }) {
  const { t } = useTranslation();
  const [text, setText] = useState("");
  const results = useProductSearch(useDebounced(text.trim()), "");
  return (
    <div className="grid gap-4">
      <div className="grid gap-2 sm:grid-cols-2">
        <LinkButton to="/scan" variant="spark"><Barcode size={20} aria-hidden />{t("Scan a product")}</LinkButton>
        <Button variant="secondary" onClick={onLoose}><Scales size={20} aria-hidden />{t("Without barcode")}</Button>
      </div>
      <p className="-mt-2 text-sm text-ink-2">{t("Rice or pasta in a jar, loose almonds, tomatoes: enter the weight or the number of pieces.")}</p>
      <Field label={t("Search products")} type="search" value={text} onChange={(e) => setText(e.target.value)} />
      {results.isPending ? <Skeleton className="h-14" /> : results.isError ? (
        <p role="alert" className="rounded-field bg-clay-soft p-3 text-sm font-semibold text-up">{t("We couldn't load the products")}</p>
      ) : results.data.items.length === 0 ? <p className="text-center text-ink-2">{t("No product found")}</p> : (
        <ul>
          {results.data.items.map((p) => (
            <li key={p.id}>
              <Row onClick={() => onPick(p)}>
                <ProductThumb src={p.image_url} size={44} />
                <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{p.name}</span><span className="block truncate text-sm text-ink-2">{packText(p, t)}</span></span>
              </Row>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ───────── Vrac ou sans emballage : un nom, un poids (ou des pièces), sans code-barres ───────── */
const LOOSE_UNITS: BulkInput["unit"][] = ["g", "kg", "ml", "L", "pc"];

function BulkForm({ onBack, onDone }: { onBack: () => void; onDone: () => void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const toast = useToast();
  const errorText = useErrorText();
  const placesId = useId();
  const places = usePlaces();
  const [name, setName] = useState("");
  const [food, setFood] = useState<{ id: number; name: string } | null>(null);
  const [quantity, setQuantity] = useState("");
  const [unit, setUnit] = useState<BulkInput["unit"]>("g");
  const [place, setPlace] = useState("");
  const [expires, setExpires] = useState("");
  const [errors, setErrors] = useState<{ name?: string; quantity?: string }>({});
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const q = useDebounced(name.trim());
  const foods = useFoods(q, q.length >= 2);
  const suggestions = (foods.data ?? []).slice(0, 5);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const n = parseAmount(quantity);
    const next = { name: name.trim() ? undefined : t("A name is required"), quantity: n ? undefined : t("Enter a quantity above 0, with at most 3 decimals") };
    setErrors(next);
    if (next.name || next.quantity) return;
    setError("");
    setPending(true);
    try {
      await addBulkToStock({ name: name.trim(), food_id: food?.id ?? null, amount: n!, unit, place: place.trim(), expires_on: expires || null });
      await qc.invalidateQueries({ queryKey: stockKey });
      toast(t("Added to stock"));
      onDone();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="grid gap-4" onSubmit={submit} noValidate>
      {error && <p role="alert" className="rounded-field bg-clay-soft p-3 text-sm font-semibold text-up">{error}</p>}
      <Field label={t("What is it?")} value={name} onChange={(e) => { setName(e.target.value); setFood(null); }} error={errors.name} placeholder={t("e.g. Basmati rice, caramelised almonds")} />
      {suggestions.length > 0 && (
        <div className="grid gap-2">
          <p className="text-sm text-ink-2">{t("Link it to a food, so recipes find it:")}</p>
          <ul className="flex flex-wrap gap-2">
            {suggestions.map((f) => (
              <li key={f.id}>
                <button type="button" aria-pressed={food?.id === f.id} onClick={() => setFood(food?.id === f.id ? null : { id: f.id, name: f.name })}>
                  <Chip tone={food?.id === f.id ? "sage" : "neutral"}>{food?.id === f.id && <Check size={14} aria-hidden />}{f.name}</Chip>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="grid grid-cols-[1fr_auto] items-start gap-3">
        <Field label={t("Quantity")} inputMode="decimal" value={quantity} onChange={(e) => setQuantity(e.target.value)} error={errors.quantity} />
        <Select label={t("Unit")} value={unit} onChange={(e) => setUnit(e.target.value as BulkInput["unit"])}>
          {LOOSE_UNITS.map((u) => <option key={u} value={u}>{u === "pc" ? t("pieces") : u}</option>)}
        </Select>
      </div>
      <div className="grid items-start gap-3 sm:grid-cols-2">
        <Field label={t("Location")} list={placesId} maxLength={60} placeholder={t("e.g. Fridge")} value={place} onChange={(e) => setPlace(e.target.value)} />
        <Field label={t("Expiry date")} type="date" value={expires} onChange={(e) => setExpires(e.target.value)} />
      </div>
      <datalist id={placesId}>{places.map((p) => <option key={p} value={p} />)}</datalist>
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={pending}>{t("Add")}</Button>
        <Button variant="ghost" onClick={onBack}>{t("Back")}</Button>
      </div>
    </form>
  );
}
