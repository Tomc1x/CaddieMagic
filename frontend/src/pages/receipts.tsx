import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Camera, UploadSimple, Check, Warning, Trash } from "@phosphor-icons/react";
import { Button, Card, Chip, IconButton, Money, PageHeader, ProductPic, Row, SectionTitle, Segmented, Select, Stat, Trend, useToast, cx } from "@/components/ui";
import { receipt, productById, products, spending, stores } from "@/data/mock";
import { longDate } from "@/lib/format";

/* ───────── Scanner un ticket ───────── */
export function ScanReceipt() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const [state, setState] = useState<"idle" | "reading">("idle");
  const go = () => { setState("reading"); window.setTimeout(() => nav("/receipts/r1"), 1400); };
  return (
    <div className="mx-auto max-w-xl">
      <PageHeader title={t("Scan a receipt")} subtitle={t("Prices and stock update automatically. You can correct anything before saving.")} />
      <Card className="grid justify-items-center gap-4 py-10 text-center">
        <div aria-hidden className="grid h-40 w-32 place-items-center rounded-soft border-2 border-dashed border-line bg-surface-2 text-5xl">🧾</div>
        {state === "idle" ? (
          <>
            <div className="flex flex-wrap justify-center gap-3"><Button onClick={go}><Camera size={20} />{t("Take a photo")}</Button><Button variant="secondary" onClick={go}><UploadSimple size={20} />{t("Import an image")}</Button></div>
            <p className="max-w-sm text-sm text-ink-2">{t("Lay the receipt flat, in good light, with the whole length visible.")}</p>
          </>
        ) : (
          <div role="status" className="grid justify-items-center gap-2"><span className="size-8 animate-spin rounded-full border-4 border-line border-t-clay" /><p className="font-semibold">{t("Reading your receipt…")}</p></div>
        )}
      </Card>
    </div>
  );
}

/* ───────── Corriger un ticket ───────── */
export function ReceiptReview() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const toast = useToast();
  const [lines, setLines] = useState(receipt.lines);
  const store = stores.find((s) => s.id === receipt.storeId)!;
  const total = lines.reduce((s, l) => s + l.price * l.qty, 0);
  const doubtful = lines.filter((l) => l.confidence < 0.8).length;
  return (
    <div>
      <PageHeader back="/receipts/scan" title={t("Check your receipt")} subtitle={`${store.name} · ${longDate(receipt.date)}`} />
      {doubtful > 0 && <p role="status" className="mb-4 flex items-center gap-2 rounded-field bg-clay-soft p-3"><Warning size={20} className="shrink-0 text-up" />{t("{{n}} lines need a quick look.", { n: doubtful })}</p>}
      <Card className="py-1">
        {lines.map((l) => {
          const p = l.productId ? productById(l.productId) : undefined; const low = l.confidence < 0.8;
          return (
            <Row key={l.id} className={cx("flex-wrap", low && "rounded-field bg-clay-soft/50 px-2")}>
              {p ? <ProductPic emoji={p.emoji} size={44} /> : <div aria-hidden className="grid size-11 place-items-center rounded-galet bg-surface-2">?</div>}
              <div className="min-w-[9rem] flex-1"><p className="truncate font-mono text-xs text-ink-2">{l.raw}</p>
                <Select label="" aria-label={t("Matched product")} value={l.productId ?? ""} onChange={(e) => setLines(lines.map((x) => (x.id === l.id ? { ...x, productId: e.target.value || undefined, confidence: 1 } : x)))}>
                  <option value="">{t("— Ignore this line —")}</option>{products.map((pp) => <option key={pp.id} value={pp.id}>{t(pp.name)}</option>)}</Select></div>
              <div className="text-right"><span className="tnum block text-sm text-ink-2">× {l.qty}</span><Money value={l.price * l.qty} className="font-semibold" />{low && <Chip tone="clay" className="mt-1 text-xs">{Math.round(l.confidence * 100)}%</Chip>}</div>
              <IconButton label={t("Remove line")} className="size-11" onClick={() => setLines(lines.filter((x) => x.id !== l.id))}><Trash size={18} /></IconButton>
            </Row>
          );
        })}
        <div className="flex items-baseline justify-between px-2 pt-3"><span className="text-ink-2">{t("Total")}</span><Money value={total} className="font-heading text-3xl font-semibold" /></div>
      </Card>
      <div className="mt-5 flex flex-wrap justify-end gap-3">
        <Button variant="ghost" onClick={() => nav("/")}>{t("Discard")}</Button>
        <Button onClick={() => { toast(t("Prices and stock updated")); nav("/spending"); }}><Check size={18} weight="bold" />{t("Confirm & update stock and prices")}</Button>
      </div>
    </div>
  );
}

/* ───────── Dépenses ───────── */
export function Spending() {
  const { t } = useTranslation();
  const [view, setView] = useState<"store" | "category">("store");
  const max = Math.max(...spending.months.map((m) => m.v), spending.budget);
  const cur = spending.months.at(-1)!;
  const rows = view === "store" ? spending.byStore.map((r) => ({ k: stores.find((s) => s.id === r.id)!.name, v: r.v })) : spending.byCategory.map((r) => ({ k: t(r.c), v: r.v }));
  const rmax = Math.max(...rows.map((r) => r.v));
  return (
    <div>
      <PageHeader title={t("Spending")} subtitle={t("November so far")} />
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label={t("This month")} value={<Money value={cur.v} />} hint={<span className="text-ink-2">{t("of {{b}} € budget", { b: spending.budget })}</span>} />
        <Stat label={t("Last month")} value={<Money value={spending.months.at(-2)!.v} />} hint={<Trend dir="down" pct={-8} />} />
        <Stat label={t("Saved by choosing the right store")} value={<Money value={spending.saved} />} hint={<Chip tone="sage">{t("this quarter")}</Chip>} />
      </div>
      <SectionTitle>{t("Monthly spending")}</SectionTitle>
      <Card>
        <svg viewBox="0 0 400 180" className="w-full" role="img" aria-label={t("Monthly spending chart")}>
          <line x1="0" x2="400" y1={160 - (spending.budget / max) * 140} y2={160 - (spending.budget / max) * 140} stroke="var(--ink-2)" strokeDasharray="5 5" />
          <text x="396" y={152 - (spending.budget / max) * 140} textAnchor="end" fontSize="11" fill="var(--ink-2)">{t("Budget")}</text>
          {spending.months.map((m, i) => { const h = (m.v / max) * 140; return (<g key={m.m}><rect x={30 + i * 74} y={160 - h} width="46" height={h} rx="8" fill={i === spending.months.length - 1 ? "var(--clay)" : "var(--clay-soft)"} />
            <text x={53 + i * 74} y="176" textAnchor="middle" fontSize="12" fill="var(--ink-2)">{m.m}</text><text x={53 + i * 74} y={154 - h} textAnchor="middle" fontSize="11" fontWeight="600" fill="var(--ink)">{m.v}</text></g>); })}
        </svg>
      </Card>
      <SectionTitle action={<Segmented label={t("Group by")} value={view} onChange={setView} options={[{ value: "store", label: t("Store") }, { value: "category", label: t("Category") }]} />}>{t("Breakdown")}</SectionTitle>
      <Card className="grid gap-3">{rows.map((r) => (
        <div key={r.k}><div className="mb-1 flex justify-between"><span className="font-semibold">{r.k}</span><Money value={r.v} /></div><div className="h-3 rounded-full bg-surface-2"><div className="h-full rounded-full bg-sage" style={{ width: `${(r.v / rmax) * 100}%` }} /></div></div>))}</Card>
    </div>
  );
}
