import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, Field, ProductThumb, Segmented, Sheet, Skeleton } from "@/components/ui";
import { FoodSearch } from "@/components/FoodPicker";
import { useProductSearch } from "@/lib/catalog";
import { qtyLabel } from "@/lib/format";
import type { FoodRef } from "@/lib/foods";
import { useDebounced } from "@/lib/useDebounced";

export type LinkedProduct = { id: number; name: string };
export type IngredientTarget = { food: FoodRef | null; product: LinkedProduct | null };

/**
 * Relier un ingrédient de recette à un aliment (« Beurre », toutes marques) ou à un produit précis (« Président 250 g »).
 * Un aliment suffit pour savoir ce qu'on a à la maison ; un produit fixe ce qu'on achètera.
 */
export function IngredientLinkSheet({ open, ingredient, onClose, onPick }: { open: boolean; ingredient: string; onClose: () => void; onPick: (target: IngredientTarget) => void }) {
  const { t } = useTranslation();
  const [kind, setKind] = useState<"food" | "product">("food");
  return (
    <Sheet open={open} onClose={onClose} title={t("Link “{{name}}”", { name: ingredient || t("ingredient") })}>
      <div className="grid gap-4">
        <Segmented label={t("Link to")} value={kind} onChange={setKind} options={[{ value: "food", label: t("A food") }, { value: "product", label: t("A product") }]} />
        <p className="text-sm text-ink-2">
          {kind === "food" ? t("Any brand will do: the stock of every product of this food counts.") : t("This exact product will be added to your lists.")}
        </p>
        {kind === "food" ? (
          <FoodSearch onPick={(food) => onPick({ food, product: null })} />
        ) : (
          <ProductSearch onPick={(product) => onPick({ food: null, product })} />
        )}
      </div>
    </Sheet>
  );
}

function ProductSearch({ onPick }: { onPick: (p: LinkedProduct) => void }) {
  const { t } = useTranslation();
  const [text, setText] = useState("");
  const q = useDebounced(text.trim());
  const found = useProductSearch(q, "");
  return (
    <div className="grid gap-3">
      <Field label={t("Search products")} type="search" value={text} onChange={(e) => setText(e.target.value)} />
      {found.isPending ? (
        <Skeleton className="h-12" />
      ) : found.data?.items.length ? (
        <ul className="grid gap-2">
          {found.data.items.slice(0, 20).map((p) => (
            <li key={p.id}>
              <Button variant="secondary" className="w-full justify-start text-left" onClick={() => onPick({ id: p.id, name: p.name })}>
                <ProductThumb src={p.image_url} size={32} />
                <span className="min-w-0 flex-1 truncate">{p.name}</span>
                <span className="shrink-0 text-sm text-ink-2">{[p.brand, qtyLabel(p.quantity, p.unit)].filter(Boolean).join(" · ")}</span>
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-ink-2">{t("No product found. Scan it first to add it to the catalogue.")}</p>
      )}
    </div>
  );
}
