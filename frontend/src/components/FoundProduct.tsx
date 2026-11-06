import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Minus, Package, Plus } from "@phosphor-icons/react";
import { Button, Field, IconButton, LinkButton, NutriScore, ProductThumb, Skeleton } from "@/components/ui";
import { LOW_CONFIDENCE, useExternalPrices, type Product } from "@/lib/catalog";
import { amount, money, qtyLabel, unitPriceText } from "@/lib/format";
import { parseQuantity } from "@/lib/stock";

/** Contenu de la feuille « Produit trouvé » : le prix connu, puis la quantité à ajouter à la liste ou au stock. */
export function FoundProduct({ product: p, onList, onStock, onClose }: { product: Product; onList: (quantity: number) => void; onStock: (quantity: number) => void; onClose: () => void }) {
  const { t } = useTranslation();
  const [quantity, setQuantity] = useState("1");
  const [error, setError] = useState("");
  const local = p.prices_by_store.find((s) => s.store_id === p.cheapest_store_id) ?? p.prices_by_store[0];
  const external = useExternalPrices(String(p.id), !local && !!p.barcode);
  const median = external.data?.median ?? null;
  const price = local?.price ?? median;
  const n = parseQuantity(quantity);

  const step = (delta: number) => {
    setError("");
    setQuantity(amount(Math.max(1, Math.floor(n ?? 0) + delta)));
  };
  const withQuantity = (next: (q: number) => void) => () => {
    if (!n) return setError(t("Enter a quantity above 0 and below 1000, with at most 3 decimals"));
    setError("");
    next(n);
  };

  return (
    <div className="grid gap-4">
      <div className="flex items-center gap-4">
        <ProductThumb src={p.image_url} size={64} />
        <div className="min-w-0">
          <h3 className="text-lg">{p.name}</h3>
          <p className="text-ink-2">{[p.brand, qtyLabel(p.quantity, p.unit)].filter(Boolean).join(" · ")}</p>
          {p.nutri_score && <div className="mt-1"><NutriScore grade={p.nutri_score} /></div>}
        </div>
      </div>
      {p.confidence < LOW_CONFIDENCE && <p className="rounded-field bg-clay-soft p-3 text-sm">{t("This product came from a less reliable source — check its details.")}</p>}

      <div className="rounded-field bg-surface-2 p-3">
        {local ? (
          <>
            <p className="tnum font-heading text-3xl font-semibold">{money(local.price)}</p>
            <p className="text-sm text-ink-2">{`${p.prices_by_store.length > 1 ? t("Cheapest at {{store}}", { store: local.store_name }) : t("At {{store}}", { store: local.store_name })} · ${unitPriceText(local.unit_price, local.unit_label)}`}</p>
          </>
        ) : median !== null ? (
          <>
            <p className="tnum font-heading text-3xl font-semibold">{`≈ ${money(median)}`}</p>
            <p className="text-sm text-ink-2">{t("Community price (Open Prices)")}</p>
          </>
        ) : external.isFetching ? <Skeleton className="h-10" /> : <p className="font-semibold">{t("No price yet")}</p>}
        {price !== null && n !== null && n !== 1 && n > 0 && <p className="mt-1 text-sm font-semibold">{t("{{total}} for {{n}}", { total: money(price * n), n: amount(n) })}</p>}
      </div>

      <div className="flex items-end gap-2">
        <div className="min-w-0 flex-1"><Field label={t("Quantity")} inputMode="decimal" value={quantity} onChange={(e) => { setQuantity(e.target.value); setError(""); }} error={error} /></div>
        <IconButton label={t("Fewer")} className="size-12 border border-line" disabled={(n ?? 0) <= 1} onClick={() => step(-1)}><Minus size={18} /></IconButton>
        <IconButton label={t("More")} className="size-12 border border-line" onClick={() => step(1)}><Plus size={18} /></IconButton>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button onClick={withQuantity(onList)}><Plus size={18} aria-hidden />{t("Add to list")}</Button>
        <Button variant="secondary" onClick={withQuantity(onStock)}><Package size={18} aria-hidden />{t("Add to stock")}</Button>
        <LinkButton to={`/products/${p.id}`} variant="secondary">{t("View details")}</LinkButton>
        <LinkButton to={`/products/${p.id}/prices`} variant="ghost">{t("Add a price")}</LinkButton>
        <Button variant="ghost" onClick={onClose}>{t("Scan another")}</Button>
      </div>
    </div>
  );
}
