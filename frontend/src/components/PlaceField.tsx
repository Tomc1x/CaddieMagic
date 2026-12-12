import { useTranslation } from "react-i18next";
import { Chip, Field } from "@/components/ui";
import { useStock } from "@/lib/stock";

/** Les emplacements déjà utilisés par le foyer (les plus fréquents d'abord), puis les habituels. */
function usePlaces(): string[] {
  const { t } = useTranslation();
  const stock = useStock();
  const count = new Map<string, number>();
  for (const s of stock.data ?? []) if (s.place) count.set(s.place, (count.get(s.place) ?? 0) + 1);
  const mine = [...count.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([p]) => p);
  const known = new Set(mine.map((p) => p.toLocaleLowerCase()));
  return [...mine, ...[t("Fridge"), t("Freezer"), t("Pantry")].filter((p) => !known.has(p.toLocaleLowerCase()))];
}

/** Champ « Emplacement » : propose, en un appui, ceux déjà écrits (filtrés pendant la saisie). */
export function PlaceField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { t } = useTranslation();
  const places = usePlaces();
  const typed = value.trim().toLocaleLowerCase();
  const shown = places.filter((p) => p.toLocaleLowerCase() !== typed && (!typed || p.toLocaleLowerCase().includes(typed))).slice(0, 8);
  return (
    <div className="grid gap-2">
      <Field label={t("Location")} maxLength={60} placeholder={t("e.g. Fridge")} value={value} onChange={(e) => onChange(e.target.value)} autoComplete="off" />
      {shown.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label={t("Places already used")}>
          {shown.map((p) => (
            <li key={p}>
              <button type="button" className="tap rounded-full" onClick={() => onChange(p)}><Chip>{p}</Chip></button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
