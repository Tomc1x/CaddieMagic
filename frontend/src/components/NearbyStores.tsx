import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Check, MapPin, Plus } from "@phosphor-icons/react";
import { Button, Card, Chip, Skeleton } from "@/components/ui";
import { addNearbyStore, storesKey, useNearbyStores, type NearbyStore } from "@/lib/catalog";
import { useErrorText } from "@/lib/errors";
import type { Position } from "@/lib/geo";

/** Les magasins d'alimentation autour de l'utilisateur (base commune + OpenStreetMap), à ajouter en un geste. */
export function NearbyStores({ position, limit = 8, onAdded }: { position: Position; limit?: number; onAdded?: () => void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const msg = useErrorText();
  const found = useNearbyStores(position);
  const [added, setAdded] = useState<string[]>([]);
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  const [all, setAll] = useState(false);

  const key = (s: NearbyStore) => (s.id !== null ? `id:${s.id}` : s.osm_id);

  async function add(s: NearbyStore) {
    if (pending) return;
    setError("");
    setPending(key(s));
    try {
      await addNearbyStore(s);
      setAdded((a) => [...a, key(s)]);
      await qc.invalidateQueries({ queryKey: storesKey, refetchType: "active", predicate: (q) => q.queryKey[1] !== "nearby" });
      onAdded?.();
    } catch (e) {
      setError(msg(e));
    } finally {
      setPending("");
    }
  }

  if (found.isPending) return <div role="status" aria-label={t("Looking for stores nearby")} className="grid gap-2"><Skeleton className="h-12" /><Skeleton className="h-12" /></div>;
  if (found.isError) {
    return (
      <div role="alert" className="grid justify-items-start gap-2 rounded-card bg-clay-soft p-3">
        <p className="text-sm font-semibold">{t("We couldn't look for stores nearby")}</p>
        <Button variant="secondary" onClick={() => void found.refetch()}>{t("Try again")}</Button>
      </div>
    );
  }
  if (found.data.length === 0) return <p role="status" className="text-sm text-ink-2">{t("No store found nearby. You can create it.")}</p>;

  const shown = all ? found.data : found.data.slice(0, limit);
  return (
    <div className="grid gap-2">
      {error && <p role="alert" className="rounded-field bg-clay-soft p-3 text-sm font-semibold text-up">{error}</p>}
      <Card className="py-1">
        <ul aria-label={t("Stores nearby")}>
          {shown.map((s) => {
            const done = added.includes(key(s));
            return (
              <li key={key(s)} className="flex items-center gap-3 border-b border-dashed border-line py-2 last:border-0">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{s.name}</p>
                  {s.address && <p className="truncate text-sm text-ink-2">{s.address}</p>}
                </div>
                <Chip><MapPin size={14} aria-hidden />{s.distance_km} km</Chip>
                {done ? (
                  <Chip tone="sage"><Check size={14} aria-hidden />{t("Added")}</Chip>
                ) : (
                  <Button variant="secondary" disabled={!!pending} onClick={() => void add(s)} aria-label={`${t("Add")} ${s.name}`}><Plus size={18} aria-hidden />{t("Add")}</Button>
                )}
              </li>
            );
          })}
        </ul>
      </Card>
      {!all && found.data.length > limit && (
        <Button variant="ghost" onClick={() => setAll(true)}>{t("Show {{count}} more", { count: found.data.length - limit })}</Button>
      )}
      <p className="text-xs text-ink-2">{t("Nearby stores come from OpenStreetMap.")}</p>
    </div>
  );
}
