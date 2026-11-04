import { useMemo, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Plus, Trash } from "@phosphor-icons/react";
import { Button, Card, Chip, EmptyState, Field, IconButton, PageHeader, PriceChart, SectionTitle, Segmented, Select, Sheet, Skeleton, Trend, useToast } from "@/components/ui";
import { addPrice, deletePrice, pricesKey, productKey, usePriceHistory, useProduct, useStores, type Store } from "@/lib/catalog";
import { useErrorText } from "@/lib/errors";
import { money, qtyLabel, shortDate, unitPriceText } from "@/lib/format";

const today = () => new Date().toLocaleDateString("sv-SE"); // AAAA-MM-JJ, fuseau local

export function PriceHistoryPage() {
  const { t } = useTranslation();
  const { id } = useParams();
  const [storeId, setStoreId] = useState<number | undefined>();
  const [open, setOpen] = useState(false);
  const [toDelete, setToDelete] = useState<{ id: number; date: string } | null>(null);
  const [deleteError, setDeleteError] = useState("");
  const qc = useQueryClient();
  const errorText = useErrorText();
  const product = useProduct(id);
  const stores = useStores();
  const history = usePriceHistory(id, storeId);

  const names = useMemo(() => Object.fromEntries((stores.data ?? []).map((s) => [String(s.id), s.name])), [stores.data]);
  const readings = history.data ?? [];
  const newestFirst = useMemo(() => [...readings].sort((a, b) => (a.observed_on < b.observed_on ? 1 : a.observed_on > b.observed_on ? -1 : b.id - a.id)), [readings]);
  const delta = readings.length > 1 ? ((readings.at(-1)!.price - readings[0].price) / readings[0].price) * 100 : null;
  const p = product.data;

  if (product.isError || history.isError) {
    return (
      <div>
        <PageHeader back={`/products/${id}`} title={t("Price history")} />
        <div role="alert" className="grid justify-items-start gap-3 rounded-card bg-clay-soft p-4">
          <p className="font-semibold">{t("We couldn't load the price history")}</p>
          <Button onClick={() => { void product.refetch(); void history.refetch(); }}>{t("Try again")}</Button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <PageHeader back={`/products/${id}`} title={t("Price history")} subtitle={p ? `${p.name} · ${qtyLabel(p.quantity, p.unit)}` : undefined}
        actions={<Button onClick={() => setOpen(true)}><Plus size={18} aria-hidden />{t("Add a price")}</Button>} />

      {history.isPending ? (
        <div role="status" aria-label={t("Loading")} className="grid gap-3"><Skeleton className="h-48" /><Skeleton className="h-10" /></div>
      ) : readings.length === 0 && storeId === undefined ? (
        <EmptyState emoji="🏷️" title={t("No price yet")} text={t("Record the price you see in store to follow how it changes.")} action={<Button onClick={() => setOpen(true)}>{t("Add a price")}</Button>} />
      ) : (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <Segmented label={t("Store")} value={storeId === undefined ? "all" : String(storeId)} onChange={(v) => setStoreId(v === "all" ? undefined : Number(v))}
              options={[{ value: "all", label: t("All stores") }, ...(stores.data ?? []).map((s) => ({ value: String(s.id), label: s.name }))]} />
            {delta !== null && (
              <Chip tone={delta > 0.5 ? "up" : "sage"}>
                <Trend dir={Math.abs(delta) < 0.5 ? "flat" : delta > 0 ? "up" : "down"} pct={delta} /> {t("since the first reading")}
              </Chip>
            )}
          </div>
          {readings.length > 0 && <Card><PriceChart points={readings.map((r) => ({ date: r.observed_on, storeId: r.store_id, price: r.price }))} names={names} height={220} /></Card>}

          <SectionTitle>{t("Readings")}</SectionTitle>
          <Card className="overflow-x-auto py-1">
            <table className="w-full text-left">
              <caption className="sr-only">{t("Price readings")}</caption>
              <thead className="text-sm text-ink-2"><tr><th className="py-2 font-semibold">{t("Date")}</th><th className="font-semibold">{t("Store")}</th><th className="text-right font-semibold">{t("Price")}</th><th className="text-right font-semibold">{t("Unit price")}</th><th><span className="sr-only">{t("Actions")}</span></th></tr></thead>
              <tbody>
                {newestFirst.map((r) => (
                  <tr key={r.id} className="border-t border-dashed border-line">
                    <td className="py-3">{shortDate(r.observed_on)}</td>
                    <td>{names[String(r.store_id)] ?? "—"}</td>
                    <td className="tnum text-right font-semibold">{money(r.price)}</td>
                    <td className="tnum text-right text-ink-2">{unitPriceText(r.unit_price, r.unit_label)}</td>
                    <td className="w-12 text-right">{r.can_delete && <IconButton label={t("Delete the price of {{date}}", { date: shortDate(r.observed_on) })} className="size-11" onClick={() => { setDeleteError(""); setToDelete({ id: r.id, date: shortDate(r.observed_on) }); }}><Trash size={18} /></IconButton>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </>
      )}

      {deleteError && !toDelete && <p role="alert" className="mt-3 rounded-field bg-clay-soft p-3 text-sm font-semibold text-up">{deleteError}</p>}
      <Sheet open={!!toDelete} onClose={() => setToDelete(null)} title={t("Delete this price?")}>
        <p className="mb-4 text-ink-2">{t("The reading of {{date}} will be removed from the history.", { date: toDelete?.date ?? "" })}</p>
        {deleteError && <p role="alert" className="mb-3 rounded-field bg-clay-soft p-3 text-sm font-semibold text-up">{deleteError}</p>}
        <div className="flex justify-end gap-3"><Button variant="ghost" onClick={() => setToDelete(null)}>{t("Cancel")}</Button><Button variant="danger" onClick={async () => { try { await deletePrice(id!, toDelete!.id); await Promise.all([qc.invalidateQueries({ queryKey: productKey(id!) }), qc.invalidateQueries({ queryKey: pricesKey(id!) })]); setToDelete(null); } catch (e) { setDeleteError(errorText(e)); } }}>{t("Delete")}</Button></div>
      </Sheet>

      <AddPriceSheet open={open} onClose={() => setOpen(false)} productId={id!} stores={stores.data ?? []} defaultStore={storeId} />
    </div>
  );
}

function AddPriceSheet({ open, onClose, productId, stores, defaultStore }: { open: boolean; onClose: () => void; productId: string; stores: Store[]; defaultStore?: number }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const toast = useToast();
  const errorText = useErrorText();
  const [store, setStore] = useState<string>("");
  const [value, setValue] = useState("");
  const [date, setDate] = useState(today());
  const [errors, setErrors] = useState<{ price?: string; date?: string }>({});
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  const chosen = store || String(defaultStore ?? stores[0]?.id ?? "");

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (pending) return;
    setError("");
    const text = value.trim().replace(",", ".");
    const n = Number(text);
    const errs: typeof errors = {};
    if (!text || Number.isNaN(n) || n <= 0) errs.price = t("Enter a price greater than 0");
    else if (!/^\d+(\.\d{1,2})?$/.test(text)) errs.price = t("A price has at most 2 decimals");
    if (date > today()) errs.date = t("The date can't be in the future");
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setPending(true);
    try {
      await addPrice(productId, { store_id: Number(chosen), price: n, observed_on: date });
      await Promise.all([
        qc.invalidateQueries({ queryKey: productKey(productId) }), // inclut l'historique et le résumé par magasin
        qc.invalidateQueries({ queryKey: pricesKey(productId) }),
      ]);
      setValue("");
      toast(t("Price saved"));
      onClose();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title={t("Add a price")}>
      {stores.length === 0 ? (
        <div className="grid gap-3">
          <p>{t("Add a store first to record prices.")}</p>
          <Link to="/stores" className="inline-flex min-h-12 items-center justify-center rounded-full bg-clay px-5 font-semibold text-on-clay">{t("Add a store")}</Link>
        </div>
      ) : (
        <form className="grid gap-4" onSubmit={submit} noValidate>
          {error && <p role="alert" className="rounded-field bg-clay-soft p-3 text-sm font-semibold text-up">{error}</p>}
          <Select label={t("Store")} value={chosen} onChange={(e) => setStore(e.target.value)}>{stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>
          <Field label={t("Price (€)")} inputMode="decimal" placeholder="1,89" value={value} onChange={(e) => setValue(e.target.value)} error={errors.price} />
          <Field label={t("Date")} type="date" value={date} max={today()} onChange={(e) => setDate(e.target.value)} error={errors.date} />
          <Button type="submit" disabled={pending}>{t("Save")}</Button>
        </form>
      )}
    </Sheet>
  );
}
