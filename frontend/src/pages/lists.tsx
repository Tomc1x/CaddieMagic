import { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Plus, ShoppingBag, Users, Barcode, MagnifyingGlass, X, Archive, Copy, CheckCircle, Storefront, Trophy, Warning } from "@phosphor-icons/react";
import { Button, Card, Checkbox, Chip, EmptyState, Field, IconButton, LinkButton, Money, PageHeader, Segmented, Sheet, useToast, cx } from "@/components/ui";
import { GoButton } from "@/components/GoButton";
import { lists as seed, listTotalFor, stores, latestPrice, type ShoppingList } from "@/data/mock";
import { shortDate } from "@/lib/format";

export const aisleOrder = ["Fruit & veg", "Bakery", "Dairy", "Pantry", "Sweets", "Cleaning"];
const groupByAisle = (list: ShoppingList) => aisleOrder.map((a) => ({ aisle: a, items: list.items.filter((i) => i.aisle === a) })).filter((g) => g.items.length);

/* ───────── Mes listes ───────── */
export function Lists() {
  const { t } = useTranslation();
  const toast = useToast();
  const [tab, setTab] = useState<"active" | "archived">("active");
  const [open, setOpen] = useState(false);
  const shown = seed.filter((l) => !!l.archived === (tab === "archived"));
  return (
    <div>
      <PageHeader title={t("Shopping lists")} actions={<Button onClick={() => setOpen(true)}><Plus size={18} />{t("New list")}</Button>} />
      <Segmented label={t("Show")} value={tab} onChange={setTab} options={[{ value: "active", label: t("Active") }, { value: "archived", label: t("Archived") }]} />
      <div className="mt-4 grid gap-3 md:grid-cols-2">
        {shown.length === 0 && <div className="md:col-span-2"><EmptyState emoji="🧺" title={t("No lists here")} text={t("Create a list to start planning your next trip.")} action={<Button onClick={() => setOpen(true)}>{t("New list")}</Button>} /></div>}
        {shown.map((l) => {
          const est = l.storeId ? listTotalFor(l, l.storeId) : null;
          return (
            <Card key={l.id} className="grid gap-3">
              <Link to={`/lists/${l.id}`} className="grid gap-1">
                <div className="flex items-start justify-between gap-2"><h2 className="text-xl">{l.name}</h2>{l.shared && <Chip tone="sage"><Users size={14} />{t("Shared")}</Chip>}</div>
                <p className="text-ink-2">{t("{{n}} items", { n: l.items.length })} · {t("Updated {{d}}", { d: shortDate(l.updated) })}</p>
                {est && <p className="font-semibold">≈ <Money value={est.total} /> <span className="font-normal text-ink-2">· {stores.find((s) => s.id === l.storeId)?.name}</span></p>}
              </Link>
              <div className="flex gap-2">
                <Button variant="secondary" className="min-h-11 px-4 text-sm" onClick={() => toast(t("List duplicated"))}><Copy size={16} />{t("Duplicate")}</Button>
                <Button variant="ghost" className="min-h-11 px-4 text-sm" onClick={() => toast(l.archived ? t("List restored") : t("List archived"))}><Archive size={16} />{l.archived ? t("Restore") : t("Archive")}</Button>
              </div>
            </Card>
          );
        })}
      </div>
      <Sheet open={open} onClose={() => setOpen(false)} title={t("New list")}>
        <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); setOpen(false); toast(t("List created")); }}>
          <Field label={t("Name")} placeholder={t("e.g. Saturday shop")} />
          <label className="flex min-h-12 items-center gap-3"><input type="checkbox" defaultChecked className="size-5 accent-[var(--clay)]" />{t("Share with my household")}</label>
          <Button type="submit">{t("Create")}</Button>
        </form>
      </Sheet>
    </div>
  );
}

/* ───────── Détail d'une liste ───────── */
export function ListDetail() {
  const { t } = useTranslation();
  const { id } = useParams();
  const base = seed.find((l) => l.id === id) ?? seed[0];
  const [items, setItems] = useState(base.items);
  const [draft, setDraft] = useState("");
  const list = { ...base, items };
  const store = stores.find((s) => s.id === list.storeId);
  const est = store ? listTotalFor(list, store.id) : null;
  const toggle = (iid: string, v: boolean) => setItems(items.map((i) => (i.id === iid ? { ...i, checked: v } : i)));
  const groups = useMemo(() => groupByAisle(list), [items]); // eslint-disable-line react-hooks/exhaustive-deps
  const add = (e: React.FormEvent) => { e.preventDefault(); if (!draft.trim()) return; setItems([...items, { id: "n" + items.length, label: draft, qty: "1", checked: false, aisle: "Pantry" }]); setDraft(""); };
  return (
    <div>
      <PageHeader back="/lists" title={list.name} subtitle={list.shared ? t("Shared with your household · live") : undefined}
        actions={<><LinkButton variant="secondary" to="scan" className="hidden sm:inline-flex"><Barcode size={18} />{t("Scan")}</LinkButton><LinkButton to={`/lists/${list.id}/shop`}><ShoppingBag size={18} />{t("Start shopping")}</LinkButton></>} />
      <form onSubmit={add} className="relative mb-4"><MagnifyingGlass size={20} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-2" />
        <input aria-label={t("Add an item")} placeholder={t("Add an item…")} value={draft} onChange={(e) => setDraft(e.target.value)}
          className="min-h-14 w-full rounded-full border-2 border-transparent bg-surface-2 pl-12 pr-4 focus-visible:border-focus focus-visible:bg-surface focus-visible:outline-none" /></form>
      <div className="grid gap-5 md:grid-cols-[1fr_20rem]">
        <div>
          {groups.map((g) => (
            <section key={g.aisle} aria-label={t(g.aisle)}>
              <h2 className="mb-1 mt-4 text-xs font-semibold uppercase tracking-widest text-ink-2 font-body">{t(g.aisle)}</h2>
              {g.items.map((it) => {
                const price = store && it.productId ? latestPrice(it.productId, store.id) : undefined;
                return (
                  <div key={it.id} className="flex min-h-14 items-center gap-3 border-b border-dashed border-line py-2">
                    <Checkbox checked={it.checked} onChange={(v) => toggle(it.id, v)} label={it.label} />
                    <Link to={it.productId ? `/products/${it.productId}` : "#"} className={cx("tap flex-1 font-medium", it.checked && "text-ink-2 line-through")}>{t(it.label)}</Link>
                    {store && !it.checked && <span className="max-[359px]:hidden">{price !== undefined ? <Money value={price} className="text-sm text-ink-2" /> : <Chip className="text-xs">{t("No price")}</Chip>}</span>}
                    <span className="tnum shrink-0 text-right text-ink-2">{it.qty}</span>
                    <IconButton label={t("Remove")} className="size-11" onClick={() => setItems(items.filter((x) => x.id !== it.id))}><X size={18} /></IconButton>
                  </div>
                );
              })}
            </section>
          ))}
          {items.length === 0 && <EmptyState emoji="🛒" title={t("This list is empty")} text={t("Add items by name, or scan products as you go.")} />}
        </div>
        <aside className="order-first grid content-start gap-3 md:order-none">
          <Card>
            <p className="text-sm text-ink-2">{t("Estimated total")}</p>
            <p className="font-heading text-4xl font-semibold">{est ? <>≈ <Money value={est.total} /></> : "—"}</p>
            {est && <Chip tone="sage" className="mt-2"><CheckCircle size={14} />{t("{{a}}/{{b}} items priced", { a: est.priced, b: est.count })}</Chip>}
            <p className="mt-3 text-sm text-ink-2">{store ? <>{t("At")} <b>{store.name}</b></> : t("Choose a store to see an estimate.")}</p>
            <LinkButton to={`/lists/${list.id}/stores`} variant="secondary" className="mt-3 w-full"><Storefront size={18} />{store ? t("Compare stores") : t("Choose a store")}</LinkButton>
          </Card>
        </aside>
      </div>
    </div>
  );
}

/* ───────── Mode courses en magasin ───────── */
export function ShopMode() {
  const { t } = useTranslation();
  const { id } = useParams();
  const nav = useNavigate();
  const toast = useToast();
  const base = seed.find((l) => l.id === id) ?? seed[0];
  const [items, setItems] = useState(base.items);
  const store = stores.find((s) => s.id === base.storeId) ?? stores[0];
  const [editing, setEditing] = useState<string | null>(null);
  const done = items.filter((i) => i.checked).length;
  const spent = items.filter((i) => i.checked && i.productId).reduce((s, i) => s + (latestPrice(i.productId!, store.id) ?? 0), 0);
  const groups = groupByAisle({ ...base, items });
  return (
    <div className="pb-24">
      <header className="sticky top-0 z-20 -mx-4 mb-4 border-b border-line bg-paper/95 px-4 py-3 backdrop-blur">
        <div className="flex items-center gap-2">
          <IconButton label={t("Exit shopping mode")} onClick={() => nav(`/lists/${base.id}`)}><X size={24} /></IconButton>
          <div className="flex-1"><h1 className="text-xl">{store.name}</h1><p className="text-sm text-ink-2">{t("{{done}} of {{total}} in the basket", { done, total: items.length })}</p></div>
          <div className="text-right"><p className="text-xs text-ink-2">{t("In basket")}</p><Money value={spent} className="font-heading text-2xl font-semibold" /></div>
        </div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-2"><div className="h-full rounded-full bg-sage transition-all" style={{ width: `${(done / items.length) * 100}%` }} /></div>
      </header>
      {groups.map((g) => (
        <section key={g.aisle} className="mb-5">
          <h2 className="mb-2 font-heading text-2xl">{t(g.aisle)}</h2>
          <div className="grid gap-2">
            {g.items.map((it) => (
              <div key={it.id} className={cx("flex min-h-16 items-center gap-4 rounded-card border border-line bg-surface px-4 transition", it.checked && "opacity-60")}>
                <Checkbox checked={it.checked} onChange={(v) => setItems(items.map((x) => (x.id === it.id ? { ...x, checked: v } : x)))} label={it.label} />
                <button className="flex-1 py-3 text-left" onClick={() => setEditing(it.id)}>
                  <span className={cx("block text-lg font-semibold", it.checked && "line-through")}>{t(it.label)}</span>
                  <span className="text-sm text-ink-2">{it.qty}{it.productId && latestPrice(it.productId, store.id) !== undefined ? ` · ${latestPrice(it.productId, store.id)!.toFixed(2)} €` : ""}</span>
                </button>
              </div>
            ))}
          </div>
        </section>
      ))}
      <div className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 p-3 backdrop-blur">
        <div className="mx-auto flex max-w-5xl gap-3"><LinkButton variant="spark" to="/scan" className="flex-1"><Barcode size={20} />{t("Scan")}</LinkButton><Button className="flex-1" onClick={() => { toast(t("Trip finished")); nav("/receipts/scan"); }}>{t("Finish & scan receipt")}</Button></div>
      </div>
      <Sheet open={!!editing} onClose={() => setEditing(null)} title={t("Update the price")}>
        <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); setEditing(null); toast(t("Price updated")); }}>
          <p className="text-ink-2">{t("Seen a different price on the shelf? Update it in one tap.")}</p>
          <Field label={t("Shelf price (€)")} inputMode="decimal" autoFocus /><Button type="submit">{t("Save")}</Button>
        </form>
      </Sheet>
    </div>
  );
}

/* ───────── Choisir le magasin ───────── */
export function ChooseStore() {
  const { t } = useTranslation();
  const { id } = useParams();
  const list = seed.find((l) => l.id === id) ?? seed[0];
  const [mode, setMode] = useState<"price" | "balance">("price");
  const ranked = useMemo(() => stores.map((s) => ({ s, ...listTotalFor(list, s.id) })).map((r) => ({ ...r, score: mode === "price" ? r.total : r.total + r.s.distanceKm * 1.6 })).sort((a, b) => a.score - b.score), [list, mode]);
  const [chosen, setChosen] = useState<string>(ranked[0].s.id);
  const cheapest = Math.min(...ranked.map((r) => r.total));
  const sel = ranked.find((r) => r.s.id === chosen)!;
  return (
    <div>
      <PageHeader back={`/lists/${list.id}`} title={t("Where should you shop?")} subtitle={t("Ranked by the final cost of “{{name}}”", { name: list.name })} />
      <Segmented label={t("Rank by")} value={mode} onChange={setMode} options={[{ value: "price", label: t("Lowest price") }, { value: "balance", label: t("Price + distance") }]} />
      <div role="radiogroup" aria-label={t("Stores")} className="mt-4 grid gap-3">
        {ranked.map((r, i) => (
          <button key={r.s.id} role="radio" aria-checked={chosen === r.s.id} onClick={() => setChosen(r.s.id)}
            className={cx("grid grid-cols-[auto_1fr_auto] items-center gap-4 rounded-card border-2 bg-surface p-4 text-left transition active:scale-[0.99]", chosen === r.s.id ? "border-sage bg-sage-soft" : "border-line")}>
            <span className={cx("grid size-10 place-items-center rounded-full font-heading text-lg font-semibold", i === 0 ? "bg-sage text-paper" : "bg-surface-2")}>{i === 0 ? <Trophy weight="fill" size={20} /> : i + 1}</span>
            <span><span className="block text-lg font-semibold">{r.s.name}</span><span className="text-sm text-ink-2">{r.s.distanceKm} km · {r.s.open}</span>
              <span className="mt-1 flex flex-wrap gap-2"><Chip tone={r.estimated === 0 ? "sage" : "neutral"}>{t("{{a}}/{{b}} priced", { a: r.priced, b: r.count })}</Chip>{r.estimated > 0 && <Chip>{t("{{n}} estimated", { n: r.estimated })}</Chip>}
                {r.total > cheapest + 0.001 && <Chip tone="clay">+{(r.total - cheapest).toFixed(2)} €</Chip>}</span></span>
            <span className="text-right"><span className="tnum font-heading text-2xl font-semibold">{r.total.toFixed(2)} €</span></span>
          </button>
        ))}
      </div>
      {(sel.estimated > 0 || sel.unknown > 0) && <p className="mt-3 flex items-start gap-2 text-sm text-ink-2"><Warning size={18} className="mt-0.5 shrink-0 text-up" />{t("{{n}} items have no price at this store yet: we estimated them from your other stores. Scan or enter prices to make it exact.", { n: sel.estimated + sel.unknown })}</p>}
      <div className="mt-5 flex flex-wrap gap-3"><LinkButton to={`/lists/${list.id}/shop`} variant="secondary">{t("Use this store")}</LinkButton><GoButton store={sel.s} /></div>
    </div>
  );
}
