import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ChooseListSheet } from "@/components/ChooseList";
import { useToast } from "@/components/ui";
import { addItem, listsKey } from "@/lib/shopping";

/** Feuille « Ajouter à une liste » : choisir une liste active, ou en créer une sur place. */
export function AddToListSheet({ productId, quantity = 1, open, onClose }: { productId: number; quantity?: number; open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const toast = useToast();

  async function add(list: { id: number; name: string }) {
    await addItem(list.id, { product_id: productId, quantity });
    await Promise.all([qc.invalidateQueries({ queryKey: listsKey }), qc.invalidateQueries({ queryKey: ["list", String(list.id)] })]);
    toast(t("Added to {{name}}", { name: list.name }));
    onClose();
  }

  return <ChooseListSheet open={open} onClose={onClose} onChoose={add} />;
}
