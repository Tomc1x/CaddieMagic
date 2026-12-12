import { useId, useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Barcode } from "@phosphor-icons/react";
import { Button, Field, LinkButton, ProductThumb, Row, Sheet, Skeleton, useToast } from "@/components/ui";
import { useProductSearch, type ProductListItem } from "@/lib/catalog";
import { useErrorText } from "@/lib/errors";
import { amount, qtyLabel } from "@/lib/format";
import { addToStock, parseQuantity, stockKey, useStock } from "@/lib/stock";
import { useDebounced } from "@/lib/useDebounced";

type Target = Pick<ProductListItem, "id" | "name" | "brand" | "quantity" | "unit" | "image_url">;
const packText = (p: Target) => [p.brand, p.quantity ? qtyLabel(p.quantity, p.unit) : ""].filter(Boolean).join(" · ");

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
  const stock = useStock();
  const [picked, setPicked] = useState<Target | null>(preset);
  const [quantity, setQuantity] = useState(amount(initial));
  const [place, setPlace] = useState("");
  const [expires, setExpires] = useState("");
  const [quantityError, setQuantityError] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  if (!picked) return <ProductPicker onPick={setPicked} />;
  const places = [...new Set([...(stock.data ?? []).map((s) => s.place).filter(Boolean), t("Fridge"), t("Freezer"), t("Pantry")])];

  async function submit(e: FormEvent) {
    e.preventDefault();
    const n = parseQuantity(quantity);
    if (!n) return setQuantityError(t("Enter a quantity above 0 and below 1000, with at most 3 decimals"));
    setQuantityError("");
    setError("");
    setPending(true);
    try {
      await addToStock({ product_id: picked!.id, quantity: n, place: place.trim(), expires_on: expires || null });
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
        <div className="min-w-0 flex-1"><p className="truncate font-semibold">{picked.name}</p><p className="truncate text-sm text-ink-2">{packText(picked)}</p></div>
        {!preset && <Button variant="ghost" className="min-h-11 px-4 text-sm" onClick={() => setPicked(null)}>{t("Change")}</Button>}
      </div>
      <div className="grid items-start gap-3 sm:grid-cols-2">
        <Field label={t("Quantity")} inputMode="decimal" value={quantity} onChange={(e) => setQuantity(e.target.value)} error={quantityError} />
        <Field label={t("Expiry date")} type="date" value={expires} onChange={(e) => setExpires(e.target.value)} />
      </div>
      <Field label={t("Location")} list={placesId} maxLength={60} placeholder={t("e.g. Fridge")} value={place} onChange={(e) => setPlace(e.target.value)} />
      <datalist id={placesId}>{places.map((p) => <option key={p} value={p} />)}</datalist>
      <Button type="submit" disabled={pending}>{t("Add")}</Button>
    </form>
  );
}

function ProductPicker({ onPick }: { onPick: (p: Target) => void }) {
  const { t } = useTranslation();
  const [text, setText] = useState("");
  const results = useProductSearch(useDebounced(text.trim()), "");
  return (
    <div className="grid gap-4">
      <LinkButton to="/scan" variant="spark"><Barcode size={20} aria-hidden />{t("Scan a product")}</LinkButton>
      <Field label={t("Search products")} type="search" value={text} onChange={(e) => setText(e.target.value)} />
      {results.isPending ? <Skeleton className="h-14" /> : results.isError ? (
        <p role="alert" className="rounded-field bg-clay-soft p-3 text-sm font-semibold text-up">{t("We couldn't load the products")}</p>
      ) : results.data.items.length === 0 ? <p className="text-center text-ink-2">{t("No product found")}</p> : (
        <ul>
          {results.data.items.map((p) => (
            <li key={p.id}>
              <Row onClick={() => onPick(p)}>
                <ProductThumb src={p.image_url} size={44} />
                <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{p.name}</span><span className="block truncate text-sm text-ink-2">{packText(p)}</span></span>
              </Row>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
