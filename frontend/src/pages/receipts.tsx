import { useState, type ChangeEvent, type FormEvent, type ReactNode } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Barcode, Camera, Check, PencilSimple, Plus, Trash, UploadSimple, Warning } from "@phosphor-icons/react";
import { Button, Card, Chip, EmptyState, Field, IconButton, LinkButton, Money, PageHeader, ProductThumb, Row, SectionTitle, Select, Sheet, Skeleton, Stat, cx, useToast } from "@/components/ui";
import { ReceiptCropper } from "@/components/ReceiptCropper";
import { ApiError } from "@/lib/api";
import { useStores } from "@/lib/catalog";
import { useErrorText } from "@/lib/errors";
import { amount, longDate, money, monthLabel, shortDate } from "@/lib/format";
import { addLine, confirmReceipt, deleteLine, discardReceipt, manualReceipt, receiptKey, receiptsKey, scanReceipt, setBudget, spendingKey, updateLine, updateReceipt, useReceipt, useReceipts, useSpending, type Receipt, type ReceiptLine, type Spending as SpendingData } from "@/lib/receipts";
import { listKey, listsKey, patchItem, useList } from "@/lib/shopping";
import { checkedToStock, parseQuantity, stockKey } from "@/lib/stock";

const Alert = ({ children }: { children: ReactNode }) => <p role="alert" className="rounded-field bg-clay-soft p-3 text-sm font-semibold text-up">{children}</p>;
const smallBtn = "min-h-11 px-4 text-sm";

/** Montant saisi (virgule acceptée) ; `null` s'il est invalide. */
function parseAmount(text: string): number | null {
  const s = text.trim().replace(",", ".");
  return /^\d{1,6}(\.\d{1,2})?$/.test(s) ? Number(s) : null;
}

/* ───────── Fin des courses : photo du ticket ───────── */
export function ScanReceipt() {
  const { t } = useTranslation();
  const { id } = useParams();
  const nav = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const errorText = useErrorText();
  const list = useList(id);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState("");
  const [canType, setCanType] = useState(false);
  const [framing, setFraming] = useState<File | null>(null);

  function pickPhoto(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ""; // pour pouvoir reprendre la même photo après une erreur
    if (!file) return;
    setError("");
    // Recadrer d'abord (si le navigateur sait afficher l'image), puis lire.
    if (typeof URL.createObjectURL === "function") setFraming(file);
    else void upload(file);
  }

  async function upload(file: Blob) {
    setFraming(null);
    setError("");
    setCanType(false);
    setReading(true);
    try {
      const r = await scanReceipt(id!, file);
      qc.setQueryData(receiptKey(r.id), r);
      nav(`/receipts/${r.id}`, { replace: true });
    } catch (err) {
      setError(errorText(err));
      setCanType(err instanceof ApiError && err.status === 503);
      setReading(false);
    }
  }
  async function byHand() {
    setError("");
    try {
      const r = await manualReceipt(id!);
      qc.setQueryData(receiptKey(r.id), r);
      nav(`/receipts/${r.id}`, { replace: true });
    } catch (err) {
      setError(errorText(err));
    }
  }
  async function noReceipt() {
    setError("");
    try {
      const { moved } = await checkedToStock(Number(id));
      await Promise.all([qc.invalidateQueries({ queryKey: listKey(id!) }), qc.invalidateQueries({ queryKey: listsKey }), qc.invalidateQueries({ queryKey: stockKey })]);
      if (moved) toast(moved === 1 ? t("1 product added to stock") : t("{{n}} products added to stock", { n: moved }));
      nav(`/lists/${id}`);
    } catch (err) {
      setError(errorText(err));
    }
  }
  const pick = "inline-flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-full px-6 font-semibold transition focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-focus active:scale-[0.98]";

  return (
    <div className="mx-auto max-w-xl">
      <PageHeader back={`/lists/${id}/shop`} title={t("Your receipt")} subtitle={t("We compare it with your list: what you bought, what you forgot to check, what wasn't planned.")} />
      {error && <div className="mb-4"><Alert>{error}</Alert></div>}
      {framing ? <Card><ReceiptCropper file={framing} onDone={(image) => void upload(image)} onCancel={() => setFraming(null)} /></Card> : (
      <Card className="grid justify-items-center gap-4 py-8 text-center">
        <div aria-hidden className="grid h-32 w-24 place-items-center rounded-soft border-2 border-dashed border-line bg-surface-2 text-4xl">🧾</div>
        {reading ? (
          <div role="status" className="grid justify-items-center gap-2"><span aria-hidden className="size-8 animate-spin rounded-full border-4 border-line border-t-clay" /><p className="font-semibold">{t("Reading your receipt…")}</p></div>
        ) : (
          <>
            <div className="flex flex-wrap justify-center gap-3">
              <label className={cx(pick, "bg-clay text-on-clay")}><Camera size={20} aria-hidden />{t("Take a photo")}<input type="file" accept="image/*" capture="environment" className="sr-only" onChange={pickPhoto} /></label>
              <label className={cx(pick, "border-2 border-line")}><UploadSimple size={20} aria-hidden />{t("Import an image")}<input type="file" accept="image/*" className="sr-only" onChange={pickPhoto} /></label>
            </div>
            <p className="max-w-sm text-sm text-ink-2">{t("Lay the receipt flat, in good light, with the whole length visible.")}</p>
            {canType && <Button variant="secondary" onClick={() => void byHand()}>{t("Enter it by hand")}</Button>}
          </>
        )}
      </Card>
      )}
      {!reading && !framing && <Button variant="ghost" className="mt-3 w-full" disabled={list.isPending} onClick={() => void noReceipt()}>{t("Finish without a receipt")}</Button>}
    </div>
  );
}

/* ───────── Comparaison du ticket et de la liste ───────── */
function LineRow({ line, onEdit, children }: { line: ReceiptLine; onEdit?: () => void; children?: ReactNode }) {
  const { t } = useTranslation();
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-dashed border-line py-2 last:border-0">
      <ProductThumb src={line.product?.image_url} size={44} emoji={line.product ? "🛒" : "🧾"} />
      <div className="min-w-0 flex-1 basis-0">
        <p className="truncate font-semibold">{line.label}</p>
        {(line.list_item_name ?? line.product?.name) && <p className="truncate text-sm text-ink-2">{line.list_item_name ?? line.product?.name}</p>}
      </div>
      <div className="text-right"><Money value={line.price} className="font-semibold" />{line.quantity !== 1 && <span className="block text-sm text-ink-2">× {amount(line.quantity)}</span>}</div>
      {onEdit && <IconButton label={t("Edit {{label}}", { label: line.label })} className="size-11" onClick={onEdit}><PencilSimple size={18} /></IconButton>}
      {children && <div className="flex w-full flex-wrap justify-end gap-2">{children}</div>}
    </li>
  );
}

const Group = ({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) => (
  <section><SectionTitle action={action}>{title}</SectionTitle><Card className="py-1"><ul>{children}</ul></Card></section>
);

function LineSheet({ receipt, line, open, onClose, onDone }: { receipt: Receipt; line: ReceiptLine | null; open: boolean; onClose: () => void; onDone: () => Promise<unknown> }) {
  const { t } = useTranslation();
  return <Sheet open={open} onClose={onClose} title={line ? t("Edit the line") : t("Add a line")}><LineForm receipt={receipt} line={line} onClose={onClose} onDone={onDone} /></Sheet>;
}

function LineForm({ receipt, line, onClose, onDone }: { receipt: Receipt; line: ReceiptLine | null; onClose: () => void; onDone: () => Promise<unknown> }) {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const list = useList(line && receipt.list_id ? String(receipt.list_id) : undefined);
  const [label, setLabel] = useState(line?.label ?? "");
  const [quantity, setQuantity] = useState(amount(line?.quantity ?? 1));
  const [price, setPrice] = useState(line ? amount(line.price) : "");
  const [item, setItem] = useState(line?.list_item_id ? String(line.list_item_id) : "");
  const [errors, setErrors] = useState<{ label?: string; quantity?: string; price?: string }>({});
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const items = [...(list.data?.items ?? [])];
  if (line?.list_item_id && !items.some((i) => i.id === line.list_item_id)) items.unshift({ id: line.list_item_id, name: line.list_item_name ?? "" } as (typeof items)[number]);

  async function run(fn: () => Promise<unknown>) {
    setError("");
    setPending(true);
    try {
      await fn();
      await onDone();
      onClose();
    } catch (err) {
      setError(errorText(err));
      setPending(false);
    }
  }
  function submit(e: FormEvent) {
    e.preventDefault();
    const q = parseQuantity(quantity);
    const p = parseAmount(price);
    const next = { label: label.trim() ? undefined : t("A name is required"), quantity: q ? undefined : t("Enter a quantity above 0 and below 1000, with at most 3 decimals"), price: p === null ? t("Enter an amount, like 1.20") : undefined };
    setErrors(next);
    if (!q || p === null || next.label) return;
    const values = { label: label.trim(), quantity: q, price: p };
    const before = line?.list_item_id ? String(line.list_item_id) : "";
    void run(() => (line ? updateLine(receipt.id, line.id, item === before ? values : { ...values, list_item_id: item ? Number(item) : null }) : addLine(receipt.id, values)));
  }

  return (
    <form className="grid gap-4" onSubmit={submit} noValidate>
      {error && <Alert>{error}</Alert>}
      {line?.raw && <p className="truncate font-mono text-xs text-ink-2">{line.raw}</p>}
      <Field label={t("Label")} maxLength={200} value={label} onChange={(e) => setLabel(e.target.value)} error={errors.label} />
      <div className="grid grid-cols-2 items-start gap-3">
        <Field label={t("Quantity")} inputMode="decimal" value={quantity} onChange={(e) => setQuantity(e.target.value)} error={errors.quantity} />
        <Field label={t("Amount (€)")} inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} error={errors.price} />
      </div>
      {line && receipt.list_id && (
        <Select label={t("Item on the list")} value={item} onChange={(e) => setItem(e.target.value)}>
          <option value="">{t("Not on the list")}</option>
          {items.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
        </Select>
      )}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={pending}>{t("Save")}</Button>
        {line && <Button variant="ghost" disabled={pending} onClick={() => void run(() => deleteLine(receipt.id, line.id))}><Trash size={18} aria-hidden />{t("Delete this line")}</Button>}
      </div>
    </form>
  );
}

export function ReceiptReview() {
  const { t } = useTranslation();
  const { id } = useParams();
  const receipt = useReceipt(id);

  if (receipt.isPending) return <div role="status" aria-label={t("Loading")} className="grid gap-3"><Skeleton className="h-10 w-1/2" /><Skeleton className="h-16" /><Skeleton className="h-16" /></div>;
  if (receipt.isError) {
    if (receipt.error instanceof ApiError && receipt.error.status === 404) return <EmptyState emoji="🧾" title={t("Receipt not found")} text={t("It may have been discarded.")} action={<LinkButton to="/spending">{t("Back to spending")}</LinkButton>} />;
    return <div role="alert" className="grid justify-items-start gap-3 rounded-card bg-clay-soft p-4"><p className="font-semibold">{t("We couldn't load this receipt")}</p><Button onClick={() => void receipt.refetch()}>{t("Try again")}</Button></div>;
  }
  return receipt.data.status === "draft" ? <Draft receipt={receipt.data} /> : <Confirmed receipt={receipt.data} />;
}

function Confirmed({ receipt: r }: { receipt: Receipt }) {
  const { t } = useTranslation();
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader back="/spending" title={r.store_name ?? t("Receipt")} subtitle={longDate(r.purchased_on)} />
      <Card className="py-1"><ul>{r.lines.map((l) => <LineRow key={l.id} line={l}>{l.state === "secondary" && <Chip className="text-xs">{t("Secondary")}</Chip>}</LineRow>)}</ul></Card>
      <p className="mt-4 flex items-baseline justify-between"><span className="text-ink-2">{t("Total")}</span><Money value={r.amount} className="font-heading text-3xl font-semibold" /></p>
    </div>
  );
}

function Draft({ receipt: r }: { receipt: Receipt }) {
  const { t } = useTranslation();
  const nav = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const errorText = useErrorText();
  const stores = useStores();
  const [date, setDate] = useState(r.purchased_on);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [editing, setEditing] = useState<ReceiptLine | null>(null);
  const [adding, setAdding] = useState(false);

  const refresh = () => qc.invalidateQueries({ queryKey: receiptKey(r.id) });
  const act = async (fn: () => Promise<unknown>) => {
    setError("");
    try {
      await fn();
      await refresh();
    } catch (e) {
      setError(errorText(e));
    }
  };
  const decide = (l: ReceiptLine, decision: ReceiptLine["decision"]) => void act(() => updateLine(r.id, l.id, { decision }));
  const back = r.list_id ? `/lists/${r.list_id}` : "/spending";

  const byState = (...states: ReceiptLine["state"][]) => r.lines.filter((l) => states.includes(l.state));
  const toCheck = byState("to_check");
  const outside = byState("known", "unknown");
  const unknown = byState("unknown");
  const good = byState("on_list", "added");
  const secondary = byState("secondary");
  const unanswered = r.lines.filter((l) => l.decision === "pending").length;
  const gap = r.total !== null && Math.abs(r.total - r.lines_total) > 0.01;

  async function confirm() {
    setError("");
    setPending(true);
    try {
      await confirmReceipt(r.id);
      await Promise.all([qc.invalidateQueries({ queryKey: stockKey }), qc.invalidateQueries({ queryKey: listsKey }), qc.invalidateQueries({ queryKey: ["list"] }), qc.invalidateQueries({ queryKey: spendingKey }), qc.invalidateQueries({ queryKey: receiptsKey })]);
      toast(t("Receipt saved"));
      nav(back);
    } catch (e) {
      setError(errorText(e));
      setPending(false);
    }
  }
  async function discard() {
    setError("");
    try {
      await discardReceipt(r.id);
      qc.removeQueries({ queryKey: receiptKey(r.id) });
      void qc.invalidateQueries({ queryKey: receiptsKey });
      nav(back);
    } catch (e) {
      setError(errorText(e));
    }
  }

  return (
    <div className="mx-auto grid max-w-2xl gap-5">
      <PageHeader back={back} title={t("Check your receipt")} subtitle={r.list_name ? t("Compared with “{{name}}”", { name: r.list_name }) : undefined} />
      {error && <Alert>{error}</Alert>}
      <Card className="grid grid-cols-2 items-start gap-3 max-sm:grid-cols-1">
        <Select label={t("Store")} value={r.store_id ?? ""} onChange={(e) => void act(() => updateReceipt(r.id, { store_id: e.target.value ? Number(e.target.value) : null }))}>
          <option value="">{t("Unknown store")}</option>
          {stores.data?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </Select>
        <Field label={t("Date")} type="date" value={date} onChange={(e) => { setDate(e.target.value); if (e.target.value) void act(() => updateReceipt(r.id, { purchased_on: e.target.value })); }} />
      </Card>
      {gap && <p className="flex items-start gap-2 rounded-field bg-clay-soft p-3 text-sm"><Warning size={18} className="mt-0.5 shrink-0 text-up" aria-hidden />{t("The receipt says {{a}} but the lines add up to {{b}}. A line may be missing or misread.", { a: money(r.total!), b: money(r.lines_total) })}</p>}
      {r.lines.length === 0 && <EmptyState emoji="🧾" title={t("No line could be read")} text={t("Add the lines by hand, or discard it and take a clearer photo.")} />}

      {toCheck.length > 0 && (
        <Group title={t("On the receipt, not checked")} action={toCheck.length > 1 ? <Button variant="ghost" className={cx(smallBtn, "shrink-0 whitespace-nowrap")} onClick={() => void act(() => Promise.all(toCheck.map((l) => updateLine(r.id, l.id, { decision: "accepted" }))))}>{t("Check all")}</Button> : undefined}>
          {toCheck.map((l) => <LineRow key={l.id} line={l} onEdit={() => setEditing(l)}><Button variant="secondary" className={smallBtn} aria-label={t("Check {{label}}", { label: l.label })} onClick={() => decide(l, "accepted")}><Check size={16} aria-hidden />{t("Check it")}</Button></LineRow>)}
        </Group>
      )}

      {outside.length > 0 && (
        <Group title={t("Not on your list")}>
          {outside.map((l) => (
            <LineRow key={l.id} line={l} onEdit={() => setEditing(l)}>
              {l.state === "known" && <Button variant="secondary" className={smallBtn} aria-label={t("Add {{label}} to stock", { label: l.label })} onClick={() => decide(l, "accepted")}>{t("Add to stock")}</Button>}
              <Button variant="ghost" className={smallBtn} aria-label={t("Mark {{label}} as secondary", { label: l.label })} onClick={() => decide(l, "secondary")}>{t("Secondary")}</Button>
            </LineRow>
          ))}
        </Group>
      )}
      {unknown.length > 0 && (
        <div className="grid gap-2">
          <LinkButton to={`/scan?receipt=${r.id}`} variant="spark"><Barcode size={20} aria-hidden />{t("Scan the missing products ({{n}})", { n: unknown.length })}</LinkButton>
          <p className="text-sm text-ink-2">{t("A product you don't scan stays out of the stock: it only counts as a secondary purchase.")}</p>
        </div>
      )}

      {r.checked_not_on_receipt.length > 0 && (
        <section>
          <SectionTitle>{t("Checked but not on the receipt")}</SectionTitle>
          <Card className="py-1"><ul>{r.checked_not_on_receipt.map((i) => (
            <li key={i.id} className="flex min-h-14 flex-wrap items-center gap-2 border-b border-dashed border-line py-2 last:border-0">
              <span className="min-w-0 flex-1 font-semibold">{i.name}</span>
              <Button variant="ghost" className={smallBtn} aria-label={t("Not bought: {{name}}", { name: i.name })} onClick={() => void act(() => patchItem(r.list_id!, i.id, { checked: false }))}>{t("Not bought")}</Button>
            </li>
          ))}</ul></Card>
        </section>
      )}

      {!!r.raw_text?.trim() && (
        <details className="rounded-card border border-line bg-surface p-3">
          <summary className="tap cursor-pointer font-semibold">{t("Text read on the photo")}</summary>
          <p className="mt-2 text-sm text-ink-2">{t("A line is missing? Compare with what was read, then add it by hand.")}</p>
          <pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap rounded-field bg-surface-2 p-3 font-mono text-sm">{r.raw_text}</pre>
        </details>
      )}

      {good.length > 0 && <Group title={t("All good")}>{good.map((l) => <LineRow key={l.id} line={l} onEdit={() => setEditing(l)} />)}</Group>}

      {secondary.length > 0 && (
        <Group title={t("Secondary products")}>
          {secondary.map((l) => <LineRow key={l.id} line={l} onEdit={() => setEditing(l)}><Button variant="ghost" className={smallBtn} aria-label={t("Undo {{label}}", { label: l.label })} onClick={() => decide(l, "pending")}>{t("Undo")}</Button></LineRow>)}
        </Group>
      )}

      <Button variant="secondary" onClick={() => setAdding(true)}><Plus size={18} aria-hidden />{t("Add a line")}</Button>
      <div className="flex items-baseline justify-between"><span className="text-ink-2">{t("Total")}</span><Money value={r.lines_total} className="font-heading text-3xl font-semibold" /></div>
      {unanswered > 0 && <p className="text-sm text-ink-2">{unanswered === 1 ? t("1 line without an answer will stay out of the stock.") : t("{{n}} lines without an answer will stay out of the stock.", { n: unanswered })}</p>}
      <div className="flex flex-wrap justify-end gap-3">
        <Button variant="ghost" onClick={() => void discard()}>{t("Discard")}</Button>
        <Button disabled={pending} onClick={() => void confirm()}><Check size={18} weight="bold" aria-hidden />{t("Confirm")}</Button>
      </div>

      <LineSheet receipt={r} line={editing} open={!!editing || adding} onClose={() => { setEditing(null); setAdding(false); }} onDone={refresh} />
    </div>
  );
}

/* ───────── Dépenses ───────── */
const BAR_HEIGHT = 130;

/** Une série, une teinte : le mois choisi ressort, seul à porter sa valeur. Chaque barre se touche, le survol n'existant pas sur téléphone. */
function MonthBars({ data, onSelect }: { data: SpendingData; onSelect: (month: string) => void }) {
  const { t } = useTranslation();
  const max = Math.max(...data.months.map((m) => m.total), data.budget ?? 0, 1);
  return (
    <>
      <div className="relative" style={{ height: BAR_HEIGHT + 48 }}>
        {data.budget !== null && (
          <div aria-hidden className="pointer-events-none absolute inset-x-0 border-t border-dashed border-ink-2" style={{ bottom: 28 + (data.budget / max) * BAR_HEIGHT }}>
            <span className="absolute -top-5 right-0 text-xs text-ink-2">{t("Budget")}</span>
          </div>
        )}
        <div className="absolute inset-0 grid grid-cols-6 gap-1">
          {data.months.map((m) => {
            const selected = m.month === data.month;
            return (
              <button key={m.month} type="button" aria-pressed={selected} aria-label={`${monthLabel(m.month, "short")}: ${money(m.total)}`} title={money(m.total)} onClick={() => onSelect(m.month)} className="flex min-w-0 flex-col items-center justify-end rounded-field">
                {selected && <span className="tnum mb-1 text-xs font-semibold">{Math.round(m.total)}</span>}
                <span aria-hidden className={cx("w-full max-w-9 rounded-t transition-[height]", selected ? "bg-clay" : "bg-clay-soft")} style={{ height: m.total > 0 ? Math.max(3, (m.total / max) * BAR_HEIGHT) : 0 }} />
                <span aria-hidden className={cx("mt-1 flex h-6 items-center text-xs", selected ? "font-semibold" : "text-ink-2")}>{monthLabel(m.month, "short")}</span>
              </button>
            );
          })}
        </div>
      </div>
      <table aria-label={t("Monthly spending")} className="sr-only">
        <tbody>{data.months.map((m) => <tr key={m.month}><th scope="row">{monthLabel(m.month, "long")}</th><td>{money(m.total)}</td></tr>)}</tbody>
      </table>
    </>
  );
}

export function Spending() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const toast = useToast();
  const errorText = useErrorText();
  const [month, setMonth] = useState<string | undefined>();
  const spending = useSpending(month);
  const receipts = useReceipts();
  const [budgetOpen, setBudgetOpen] = useState(false);
  const [budget, setBudgetText] = useState("");
  const [budgetError, setBudgetError] = useState("");

  async function saveBudget(e: FormEvent) {
    e.preventDefault();
    const n = budget.trim() ? parseAmount(budget) : null;
    if (budget.trim() && n === null) return setBudgetError(t("Enter an amount, like 1.20"));
    setBudgetError("");
    try {
      await setBudget(n);
      await qc.invalidateQueries({ queryKey: spendingKey });
      setBudgetOpen(false);
      toast(t("Saved"));
    } catch (err) {
      setBudgetError(errorText(err));
    }
  }

  const header = <PageHeader title={t("Spending")} subtitle={spending.data ? monthLabel(spending.data.month, "long") : undefined} />;
  if (spending.isPending) return <div>{header}<div role="status" aria-label={t("Loading")} className="grid gap-3"><Skeleton className="h-24" /><Skeleton className="h-44" /></div></div>;
  if (spending.isError) return <div>{header}<div role="alert" className="grid justify-items-start gap-3 rounded-card bg-clay-soft p-4"><p className="font-semibold">{t("We couldn't load your spending")}</p><Button onClick={() => void spending.refetch()}>{t("Try again")}</Button></div></div>;
  const d = spending.data;
  const hasAny = d.months.some((m) => m.total > 0);
  const storeMax = Math.max(...d.by_store.map((s) => s.total), 1);
  const categories = d.by_category ?? [];
  const categoryMax = Math.max(...categories.map((c) => c.total), 1);

  return (
    <div>
      {header}
      {!hasAny ? <EmptyState emoji="🧾" title={t("No spending yet")} text={t("Scan your receipt at the end of a shopping trip: it lands here.")} /> : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <Stat label={t("This month")} value={<Money value={d.total} />} hint={d.budget !== null ? <span className="text-ink-2">{t("of {{amount}} budget", { amount: money(d.budget) })}</span> : undefined} />
            <Stat label={t("Previous month")} value={<Money value={d.previous_total} />} />
            <Stat label={t("Secondary products")} value={<Money value={d.secondary_total} />} hint={<span className="text-ink-2">{t("outside your stock")}</span>} />
          </div>
          {!!d.savings_lines && (
            <p className="mt-3 rounded-card bg-sage-soft p-3 text-sm">
              {d.savings
                ? t("By choosing your stores, you saved {{amount}} this month compared with your other stores.", { amount: money(d.savings) })
                : t("This month, you didn't pay less than in your other stores.")}
            </p>
          )}
          <SectionTitle>{t("Monthly spending")}</SectionTitle>
          <Card><MonthBars data={d} onSelect={setMonth} /></Card>
          {d.by_store.length > 0 && (
            <>
              <SectionTitle>{t("By store")}</SectionTitle>
              <Card className="grid gap-3">
                {d.by_store.map((s) => (
                  <div key={s.store_id ?? "none"}>
                    <div className="mb-1 flex justify-between gap-3"><span className="min-w-0 truncate font-semibold">{s.name ?? t("Unknown store")}</span><Money value={s.total} /></div>
                    <div aria-hidden className="h-3 rounded-full bg-surface-2"><div className="h-full rounded-full bg-sage" style={{ width: `${(s.total / storeMax) * 100}%` }} /></div>
                  </div>
                ))}
              </Card>
            </>
          )}
          {categories.length > 0 && (
            <>
              <SectionTitle>{t("By aisle")}</SectionTitle>
              <Card className="grid gap-3">
                {categories.map((c) => (
                  <div key={c.name ?? "none"}>
                    <div className="mb-1 flex justify-between gap-3"><span className="min-w-0 truncate font-semibold">{c.name ?? t("Other")}</span><Money value={c.total} /></div>
                    <div aria-hidden className="h-3 rounded-full bg-surface-2"><div className="h-full rounded-full bg-clay" style={{ width: `${(c.total / categoryMax) * 100}%` }} /></div>
                  </div>
                ))}
              </Card>
            </>
          )}
        </>
      )}
      <Button variant="ghost" className="mt-3" onClick={() => { setBudgetText(d.budget !== null ? amount(d.budget) : ""); setBudgetError(""); setBudgetOpen(true); }}>{t("Set the budget")}</Button>
      {!!receipts.data?.length && (
        <>
          <SectionTitle>{t("Receipts")}</SectionTitle>
          <Card className="py-1">
            {receipts.data.map((r) => (
              <Row key={r.id} to={`/receipts/${r.id}`}>
                <div className="min-w-0 flex-1"><p className="truncate font-semibold">{r.store_name ?? t("Unknown store")}</p><p className="text-sm text-ink-2">{shortDate(r.purchased_on)}</p></div>
                {r.status === "draft" ? <Chip tone="clay">{t("To check")}</Chip> : <Money value={r.amount} className="font-semibold" />}
              </Row>
            ))}
          </Card>
        </>
      )}
      <Sheet open={budgetOpen} onClose={() => setBudgetOpen(false)} title={t("Monthly budget")}>
        <form className="grid gap-4" onSubmit={saveBudget} noValidate>
          <Field label={t("Amount (€)")} inputMode="decimal" hint={t("Leave empty for no budget.")} value={budget} onChange={(e) => setBudgetText(e.target.value)} error={budgetError} />
          <Button type="submit">{t("Save")}</Button>
        </form>
      </Sheet>
    </div>
  );
}
