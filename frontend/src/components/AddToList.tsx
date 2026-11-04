import { useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Plus } from "@phosphor-icons/react";
import { Button, Field, Sheet, Skeleton, useToast } from "@/components/ui";
import { useErrorText } from "@/lib/errors";
import { addItem, createList, listsKey, useLists } from "@/lib/shopping";

/** Feuille « Ajouter à une liste » : choisir une liste active, ou en créer une sur place. */
export function AddToListSheet({ productId, open, onClose }: { productId: number; open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const toast = useToast();
  const errorText = useErrorText();
  const lists = useLists(false);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function add(listId: number, listName: string) {
    if (pending) return;
    setPending(true);
    setError("");
    try {
      await addItem(listId, { product_id: productId, quantity: 1 });
      await Promise.all([qc.invalidateQueries({ queryKey: listsKey }), qc.invalidateQueries({ queryKey: ["list", String(listId)] })]);
      toast(t("Added to {{name}}", { name: listName }));
      onClose();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setPending(false);
    }
  }

  async function createAndAdd(e: FormEvent) {
    e.preventDefault();
    const n = name.trim();
    if (!n || pending) return;
    setError("");
    try {
      const l = await createList(n);
      setName("");
      await add(l.id, l.name);
    } catch (err) {
      setError(errorText(err));
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title={t("Add to a list")}>
      <div className="grid gap-4">
        {error && <p role="alert" className="rounded-field bg-clay-soft p-3 text-sm font-semibold text-up">{error}</p>}
        {lists.isPending ? <Skeleton className="h-12" /> : (
          <ul className="grid gap-2">
            {lists.data?.map((l) => (
              <li key={l.id}><Button variant="secondary" className="w-full justify-between" disabled={pending} onClick={() => void add(l.id, l.name)}>{l.name}<span className="text-sm font-normal text-ink-2">{l.item_count === 1 ? t("1 item") : t("{{n}} items", { n: l.item_count })}</span></Button></li>
            ))}
          </ul>
        )}
        <form className="flex items-start gap-2" onSubmit={createAndAdd} noValidate>
          <div className="min-w-0 flex-1"><Field label={t("New list name")} value={name} onChange={(e) => setName(e.target.value)} /></div>
          <Button type="submit" className="mt-[1.65rem]" disabled={pending || !name.trim()}><Plus size={18} aria-hidden />{t("Create and add")}</Button>
        </form>
      </div>
    </Sheet>
  );
}
