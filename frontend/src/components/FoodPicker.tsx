import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Plus } from "@phosphor-icons/react";
import { Button, Field, Sheet, Skeleton } from "@/components/ui";
import { useErrorText } from "@/lib/errors";
import { createFood, useFoods, type FoodRef } from "@/lib/foods";
import { useDebounced } from "@/lib/useDebounced";

/** Choisir un aliment : recherche dans toute la base, et création si on ne le trouve pas. */
export function FoodPicker({ open, title, onClose, onPick }: { open: boolean; title?: string; onClose: () => void; onPick: (food: FoodRef) => Promise<unknown> | void }) {
  const { t } = useTranslation();
  return <Sheet open={open} onClose={onClose} title={title ?? t("Choose the food")}><FoodSearch onPick={onPick} /></Sheet>;
}

/** Recherche d'aliment, sans la feuille (pour l'intégrer ailleurs). */
export function FoodSearch({ onPick }: { onPick: (food: FoodRef) => Promise<unknown> | void }) {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const q = useDebounced(text.trim());
  const foods = useFoods(q);

  async function pick(fn: () => Promise<FoodRef> | FoodRef) {
    setError("");
    try {
      await onPick(await fn());
    } catch (e) {
      setError(errorText(e));
    }
  }
  const exact = foods.data?.some((f) => f.name.toLowerCase() === q.toLowerCase());

  return (
    <div className="grid gap-3">
      {error && <p role="alert" className="rounded-field bg-clay-soft p-3 text-sm font-semibold text-up">{error}</p>}
      <Field label={t("Search foods")} type="search" value={text} onChange={(e) => setText(e.target.value)} />
      {foods.isPending ? <Skeleton className="h-12" /> : (
        <ul className="grid gap-2">
          {foods.data?.map((f) => <li key={f.id}><Button variant="secondary" className="w-full justify-start" onClick={() => void pick(() => f)}>{f.name}</Button></li>)}
        </ul>
      )}
      {q && !exact && <Button variant="ghost" onClick={() => void pick(() => createFood(q))}><Plus size={18} aria-hidden />{t("Create “{{name}}”", { name: q })}</Button>}
    </div>
  );
}
