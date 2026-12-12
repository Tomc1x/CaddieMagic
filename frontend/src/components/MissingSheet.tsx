import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, ProductThumb, Sheet, Skeleton, cx } from "@/components/ui";
import { amountLabel, qtyLabel, unitPriceText } from "@/lib/format";
import { useRecipeMissing, type MissingIngredient } from "@/lib/recipes";

export type Choices = { name: string; product_id: number | null }[];

/** Pour chaque ingrédient manquant : un produit déjà acheté, ou juste l'aliment, à préciser en magasin. */
export function MissingSheet({ recipeId, people, open, onClose, onDone }: { recipeId: number; people: number; open: boolean; onClose: () => void; onDone: (choices: Choices) => void }) {
  const { t } = useTranslation();
  return <Sheet open={open} onClose={onClose} title={t("What do you want to buy?")}><Content recipeId={recipeId} people={people} onDone={onDone} /></Sheet>;
}

function needText(i: MissingIngredient) {
  return i.amount !== null && i.unit ? amountLabel(i.amount, i.unit) : i.note;
}

function Content({ recipeId, people, onDone }: { recipeId: number; people: number; onDone: (choices: Choices) => void }) {
  const { t } = useTranslation();
  const missing = useRecipeMissing(recipeId, people);
  const [picked, setPicked] = useState<Record<string, number | null>>({});
  if (missing.isPending) return <Skeleton className="h-32" />;
  const rows = missing.data ?? [];
  const chosen = (i: MissingIngredient) => (i.name in picked ? picked[i.name] : (i.products[0]?.id ?? null));
  const generic = (i: MissingIngredient) => i.food?.name ?? i.name;

  return (
    <div className="grid gap-5">
      {rows.map((i) => (
        <fieldset key={i.name} className="grid gap-2">
          <legend className="mb-1 font-semibold">{generic(i)}{needText(i) ? <span className="ml-2 font-normal text-ink-2">{needText(i)}</span> : null}</legend>
          {i.products.map((p) => {
            const on = chosen(i) === p.id;
            return (
              <button key={p.id} type="button" aria-pressed={on} onClick={() => setPicked({ ...picked, [i.name]: p.id })} className={cx("flex items-center gap-3 rounded-field border-2 p-2 text-left", on ? "border-sage bg-sage-soft" : "border-line bg-surface")}>
                <ProductThumb src={p.image_url} size={40} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{p.name}</span>
                  <span className="block truncate text-sm text-ink-2">{[`${p.packs} × ${qtyLabel(p.quantity, p.unit)}`, p.unit_price !== null && p.unit_label ? unitPriceText(p.unit_price, p.unit_label) : ""].filter(Boolean).join(" · ")}</span>
                  {p.uncertain && <span className="block text-xs text-up">{t("To check")}</span>}
                </span>
              </button>
            );
          })}
          <button type="button" aria-pressed={chosen(i) === null} onClick={() => setPicked({ ...picked, [i.name]: null })} className={cx("min-h-11 rounded-field border-2 px-3 text-left text-sm font-semibold", chosen(i) === null ? "border-sage bg-sage-soft" : "border-line bg-surface")}>{t("Just “{{name}}”, I'll choose in store", { name: generic(i) })}</button>
        </fieldset>
      ))}
      <Button onClick={() => onDone(rows.map((i) => ({ name: i.name, product_id: chosen(i) })))}>{t("Continue")}</Button>
    </div>
  );
}
