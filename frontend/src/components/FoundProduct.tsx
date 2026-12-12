import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Minus, Package, Plus } from "@phosphor-icons/react";
import { FoodPicker } from "@/components/FoodPicker";
import { Button, Chip, Field, IconButton, LinkButton, NutriScore, ProductThumb, Skeleton, useToast } from "@/components/ui";
import { LOW_CONFIDENCE, useExternalPrices, type Product } from "@/lib/catalog";
import { useErrorText } from "@/lib/errors";
import { replaceItem, setProductFood, useFoodGuess, useListNeeds, type FoodRef } from "@/lib/foods";
import { amount, amountLabel, money, qtyLabel, unitPriceText } from "@/lib/format";
import { listKey, listsKey } from "@/lib/shopping";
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
  const qc = useQueryClient();
  const toast = useToast();
  const errorText = useErrorText();
  const [food, setFood] = useState<FoodRef | null>(p.food ?? null);
  const [picking, setPicking] = useState(false);
  const [touched, setTouched] = useState(false);
  const guess = useFoodGuess(p.name, !food);
  const needs = useListNeeds(p.id);
  const need = needs.data?.[0];

  // Sur la liste il faut 2 plaquettes : la quantité le dit d'elle-même, tant qu'on n'y a pas touché.
  useEffect(() => {
    if (need && !touched) setQuantity(amount(need.packs));
  }, [need, touched]);

  async function chooseFood(f: FoodRef) {
    await setProductFood(p.id, f.id);
    setFood(f);
    setPicking(false);
    await qc.invalidateQueries({ queryKey: ["product", String(p.id)] });
  }
  async function replace() {
    if (!n) return setError(t("Enter a quantity above 0 and below 1000, with at most 3 decimals"));
    setError("");
    try {
      await replaceItem(need!.list_id, need!.item_id, { product_id: p.id, quantity: n });
      await Promise.all([qc.invalidateQueries({ queryKey: listKey(need!.list_id) }), qc.invalidateQueries({ queryKey: listsKey }), qc.invalidateQueries({ queryKey: ["product", String(p.id), "list-needs"] })]);
      toast(t("{{name}} replaced", { name: need!.item_name }));
      onClose();
    } catch (e) {
      setError(errorText(e));
    }
  }
  const covers = need?.needed_amount != null && need.needed_unit ? amountLabel(need.needed_amount, need.needed_unit) : null;

  const step = (delta: number) => {
    setError("");
    setTouched(true);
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
          <p className="text-ink-2">{[p.brand, (p.bulk ? t("Bulk") : qtyLabel(p.quantity, p.unit, p.pack_count))].filter(Boolean).join(" · ")}</p>
          {p.nutri_score && <div className="mt-1"><NutriScore grade={p.nutri_score} /></div>}
        </div>
      </div>
      {food ? <p className="text-sm text-ink-2">{t("Food")} : <b className="text-ink">{food.name}</b></p> : (
        <div className="grid gap-2 rounded-field bg-surface-2 p-3">
          <p className="font-semibold">{t("Which food is this?")}</p>
          <div className="flex flex-wrap gap-2">
            {guess.data?.candidates.map((c) => <Button key={c.id} variant="secondary" className="min-h-11 px-4 text-sm" onClick={() => void chooseFood(c)}>{c.name}</Button>)}
            <Button variant="ghost" className="min-h-11 px-4 text-sm" onClick={() => setPicking(true)}>{t("Another food")}</Button>
          </div>
        </div>
      )}
      {need && (
        <div className="grid gap-1 rounded-field border-2 border-saffron p-3">
          <p className="text-sm text-ink-2">{t("On “{{list}}”: {{item}}", { list: need.list_name, item: need.item_name })}</p>
          {covers && <p className="text-lg font-semibold">{need.packs > 1 ? t("Take {{n}} to cover the {{amount}}", { n: need.packs, amount: covers }) : need.leftover_amount !== null && need.leftover_unit ? t("1 is enough, {{amount}} will remain", { amount: amountLabel(need.leftover_amount, need.leftover_unit) }) : t("1 covers the {{amount}}", { amount: covers })}</p>}
          {need.uncertain && <Chip tone="clay" className="w-fit text-xs">{t("To check")}</Chip>}
        </div>
      )}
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
        <div className="min-w-0 flex-1"><Field label={t("Quantity")} inputMode="decimal" value={quantity} onChange={(e) => { setTouched(true); setQuantity(e.target.value); setError(""); }} error={error} /></div>
        <IconButton label={t("Fewer")} className="size-12 border border-line" disabled={(n ?? 0) <= 1} onClick={() => step(-1)}><Minus size={18} /></IconButton>
        <IconButton label={t("More")} className="size-12 border border-line" onClick={() => step(1)}><Plus size={18} /></IconButton>
      </div>

      <div className="flex flex-wrap gap-2">
        {need && <Button onClick={() => void replace()}>{t("Replace {{item}} on {{list}}", { item: need.item_name, list: need.list_name })}</Button>}
        <Button variant={need ? "secondary" : "primary"} onClick={withQuantity(onList)}><Plus size={18} aria-hidden />{t("Add to list")}</Button>
        <Button variant="secondary" onClick={withQuantity(onStock)}><Package size={18} aria-hidden />{t("Add to stock")}</Button>
        <LinkButton to={`/products/${p.id}`} variant="secondary">{t("View details")}</LinkButton>
        <LinkButton to={`/products/${p.id}/prices`} variant="ghost">{t("Add a price")}</LinkButton>
        <Button variant="ghost" onClick={onClose}>{t("Scan another")}</Button>
      </div>
      <FoodPicker open={picking} onClose={() => setPicking(false)} onPick={chooseFood} />
    </div>
  );
}
