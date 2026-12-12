import { useEffect, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Camera, Trash } from "@phosphor-icons/react";
import { Button, ProductThumb } from "@/components/ui";

/**
 * Choisir une photo (appareil photo sur téléphone, fichier sur ordinateur). Rien n'est envoyé ici :
 * le formulaire envoie la photo choisie après l'enregistrement de la fiche.
 */
export function PhotoField({ current, picked, removed, onPick, onRemove, emoji = "🛒" }: {
  current: string; picked: File | null; removed: boolean; onPick: (f: File) => void; onRemove: () => void; emoji?: string;
}) {
  const { t } = useTranslation();
  // Aperçu local de la photo choisie (sans aperçu si le navigateur ne sait pas le faire : elle sera quand même envoyée).
  const canPreview = typeof URL.createObjectURL === "function";
  const preview = useMemo(() => (picked && canPreview ? URL.createObjectURL(picked) : null), [picked, canPreview]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  const shown = preview ?? (removed ? "" : current);
  return (
    <div className="flex flex-wrap items-center gap-3">
      <ProductThumb src={shown} size={72} emoji={emoji} />
      <label className="tap inline-flex min-h-12 cursor-pointer items-center gap-2 rounded-full bg-surface-2 px-4 font-semibold focus-within:outline focus-within:outline-2 focus-within:outline-focus">
        <Camera size={20} aria-hidden />{shown || picked ? t("Change the photo") : t("Add a photo")}
        <input type="file" accept="image/*" capture="environment" className="sr-only"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) onPick(f); e.target.value = ""; }} />
      </label>
      {picked && !preview && <span className="text-sm font-semibold text-sage">{t("Photo ready to send")}</span>}
      {(shown || picked) && <Button variant="ghost" onClick={onRemove}><Trash size={18} aria-hidden />{t("Remove the photo")}</Button>}
    </div>
  );
}
