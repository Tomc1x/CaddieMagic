import { useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Archive, ArrowCounterClockwise, Barcode, Copy, MapPin, Minus, Package, Plus, ShoppingBag, Storefront, Trophy, Warning, X } from "@phosphor-icons/react";
import { Button, Card, Checkbox, Chip, EmptyState, Field, IconButton, LinkButton, Money, PageHeader, ProductThumb, Segmented, Sheet, Skeleton, cx, useToast } from "@/components/ui";
import { GoButton } from "@/components/GoButton";
import { addPrice, useStores } from "@/lib/catalog";
import { ApiError } from "@/lib/api";
import { useErrorText } from "@/lib/errors";
import { getPosition, type Position } from "@/lib/geo";
import { amountLabel, money, qtyLabel } from "@/lib/format";
import { checkedToStock, stockKey } from "@/lib/stock";
import { addItem, createList, duplicateList, listKey, listsKey, patchItem, removeItem, updateList, useList, useLists, useStoreRanking, type ListDetail, type ListItem } from "@/lib/shopping";

const retry = (q: { refetch: () => unknown }) => () => void q.refetch();
const Loading = () => {
  const { t } = useTranslation();
  return <div role="status" aria-label={t("Loading")} className="grid gap-3"><Skeleton className="h-10 w-1/2" /><Skeleton className="h-16" /><Skeleton className="h-16" /></div>;
};

/** Regroupe les articles par rayon, dans l'ordre du parcours (le serveur les trie déjà ; « Autres » en dernier). */
function groupByAisle(items: ListItem[], other: string) {
  const groups: { aisle: string; items: ListItem[] }[] = [];
  const sorted = [...items].sort((a, b) => (a.aisle_position ?? Infinity) - (b.aisle_position ?? Infinity) || a.id - b.id);
  for (const it of sorted) {
    const name = it.aisle ?? other;
    const g = groups.at(-1);
    if (g && g.aisle === name) g.items.push(it);
    else groups.push({ aisle: name, items: [it] });
  }
  return groups;
}

/** Ce qu'il faut pour une ligne : « 500 g », « 2 × 250 g · il restera 200 g », ou le texte de la recette. */
function NeedText({ item }: { item: ListItem }) {
  const { t } = useTranslation();
  const needed = item.needed_amount != null && item.needed_unit ? amountLabel(item.needed_amount, item.needed_unit) : item.needed_note;
  if (!needed) return null;
  return (
    <span className="block text-sm text-ink-2">
      {needed}
      {item.leftover_amount != null && item.leftover_unit ? ` · ${t("{{amount}} will remain", { amount: amountLabel(item.leftover_amount, item.leftover_unit) })}` : ""}
      {item.uncertain ? ` · ${t("To check")}` : ""}
    </span>
  );
}

/* ───────── Mes listes ───────── */
export function Lists() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const errorText = useErrorText();
  const [tab, setTab] = useState<"active" | "archived">("active");
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [nameError, setNameError] = useState("");
  const [error, setError] = useState("");
  const nav = useNavigate();
  const lists = useLists(tab === "archived");
  const stores = useStores();
  const storeName = (id: number | null) => stores.data?.find((s) => s.id === id)?.name;
  const refresh = () => qc.invalidateQueries({ queryKey: listsKey });

  async function create(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setNameError(t("A name is required"));
    setNameError("");
    try {
      const l = await createList(name.trim());
      await refresh();
      setOpen(false);
      setName("");
      nav(`/lists/${l.id}`);
    } catch (err) {
      setError(errorText(err));
    }
  }
  const act = (fn: () => Promise<unknown>) => async () => {
    setError("");
    try {
      await fn();
      await refresh();
    } catch (err) {
      setError(errorText(err));
    }
  };

  return (
    <div>
      <PageHeader title={t("Shopping lists")} actions={<Button onClick={() => { setError(""); setOpen(true); }}><Plus size={18} aria-hidden />{t("New list")}</Button>} />
      <Segmented label={t("Show")} value={tab} onChange={setTab} options={[{ value: "active", label: t("Active") }, { value: "archived", label: t("Archived") }]} />
      {error && !open && <p role="alert" className="mt-3 rounded-field bg-clay-soft p-3 text-sm font-semibold text-up">{error}</p>}
      <div className="mt-4 grid gap-3 md:grid-cols-2">
        {lists.isPending ? <div className="md:col-span-2"><Loading /></div> : lists.isError ? (
          <div role="alert" className="grid justify-items-start gap-3 rounded-card bg-clay-soft p-4 md:col-span-2"><p className="font-semibold">{t("We couldn't load your lists")}</p><Button onClick={retry(lists)}>{t("Try again")}</Button></div>
        ) : lists.data.length === 0 ? (
          <div className="md:col-span-2"><EmptyState emoji="🧺" title={t("No lists here")} text={t("Create a list to start planning your next trip.")} action={tab === "active" ? <Button onClick={() => setOpen(true)}>{t("New list")}</Button> : undefined} /></div>
        ) : lists.data.map((l) => (
          <Card key={l.id} className="grid gap-3">
            <Link to={`/lists/${l.id}`} className="grid gap-1">
              <h2 className="text-xl">{l.name}</h2>
              <p className="text-ink-2">{t("{{done}} of {{total}} checked", { done: l.checked_count, total: l.item_count })}{storeName(l.store_id) ? ` · ${storeName(l.store_id)}` : ""}</p>
            </Link>
            <div className="flex gap-2">
              <Button variant="secondary" className="min-h-11 px-4 text-sm" aria-label={t("Duplicate {{name}}", { name: l.name })} onClick={act(() => duplicateList(l.id))}><Copy size={16} aria-hidden />{t("Duplicate")}</Button>
              <Button variant="ghost" className="min-h-11 px-4 text-sm" aria-label={`${l.archived ? t("Restore") : t("Archive")} ${l.name}`} onClick={act(() => updateList(l.id, { name: l.name, store_id: l.store_id, archived: !l.archived }))}>
                {l.archived ? <ArrowCounterClockwise size={16} aria-hidden /> : <Archive size={16} aria-hidden />}{l.archived ? t("Restore") : t("Archive")}
              </Button>
            </div>
          </Card>
        ))}
      </div>
      <Sheet open={open} onClose={() => setOpen(false)} title={t("New list")}>
        <form className="grid gap-4" onSubmit={create} noValidate>
          {error && <p role="alert" className="rounded-field bg-clay-soft p-3 text-sm font-semibold text-up">{error}</p>}
          <Field label={t("Name")} placeholder={t("e.g. Saturday shop")} value={name} onChange={(e) => setName(e.target.value)} error={nameError} />
          <Button type="submit">{t("Create")}</Button>
        </form>
      </Sheet>
    </div>
  );
}

/* ───────── Détail d'une liste ───────── */
export function ListDetailPage() {
  const { t } = useTranslation();
  const { id } = useParams();
  const qc = useQueryClient();
  const errorText = useErrorText();
  const list = useList(id);
  const stores = useStores();
  const toast = useToast();
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const refresh = () => Promise.all([qc.invalidateQueries({ queryKey: listKey(id!) }), qc.invalidateQueries({ queryKey: listsKey })]);
  const act = async (fn: () => Promise<unknown>) => {
    setError("");
    try {
      await fn();
      await refresh();
    } catch (e) {
      setError(errorText(e));
    }
  };

  if (list.isPending) return <Loading />;
  if (list.isError) {
    if (list.error instanceof ApiError && list.error.status === 404) return <EmptyState emoji="🧺" title={t("List not found")} text={t("It may have been deleted.")} action={<LinkButton to="/lists">{t("Back to lists")}</LinkButton>} />;
    return <div role="alert" className="grid justify-items-start gap-3 rounded-card bg-clay-soft p-4"><p className="font-semibold">{t("We couldn't load this list")}</p><Button onClick={retry(list)}>{t("Try again")}</Button></div>;
  }
  const l = list.data;
  const store = stores.data?.find((s) => s.id === l.store_id);
  const groups = groupByAisle(l.items, t("Other items"));
  const canStock = l.items.some((i) => i.checked && i.product_id);
  const moveToStock = () => act(async () => {
    const { moved } = await checkedToStock(l.id);
    await qc.invalidateQueries({ queryKey: stockKey });
    toast(moved === 1 ? t("1 product added to stock") : t("{{n}} products added to stock", { n: moved }));
  });

  return (
    <div>
      <PageHeader back="/lists" title={l.name} subtitle={t("Shared with your household · updates automatically")}
        actions={<><LinkButton variant="secondary" to="/scan" className="hidden sm:inline-flex"><Barcode size={18} aria-hidden />{t("Scan")}</LinkButton><LinkButton to={`/lists/${l.id}/shop`}><ShoppingBag size={18} aria-hidden />{t("Start shopping")}</LinkButton></>} />
      <form className="mb-4" onSubmit={(e) => { e.preventDefault(); const label = draft.trim(); if (label) void act(async () => { await addItem(l.id, { label }); setDraft(""); }); }}>
        <Field label={t("Add an item")} placeholder={t("Add an item…")} value={draft} onChange={(e) => setDraft(e.target.value)} />
      </form>
      {error && <p role="alert" className="mb-3 rounded-field bg-clay-soft p-3 text-sm font-semibold text-up">{error}</p>}

      <div className="grid gap-5 md:grid-cols-[1fr_20rem]">
        <div>
          {l.items.length === 0 && <EmptyState emoji="🛒" title={t("This list is empty")} text={t("Add items by name, or scan products as you go.")} />}
          {groups.map((g) => (
            <section key={g.aisle} className="mb-2">
              <h2 className="mb-1 mt-4 font-body text-xs font-semibold uppercase tracking-widest text-ink-2">{g.aisle}</h2>
              <ul>
                {g.items.map((it) => (
                  <li key={it.id} className="flex min-h-14 flex-wrap items-center gap-x-2 gap-y-1 border-b border-dashed border-line py-1">
                    <Checkbox checked={it.checked} onChange={(v) => void act(() => patchItem(l.id, it.id, { checked: v }))} label={it.name} />
                    <ProductThumb src={it.image_url} size={44} />
                    <div className="min-w-0 flex-1 max-sm:basis-[calc(100%-7rem)]">
                      {it.product_id ? <Link to={`/products/${it.product_id}`} className={cx("tap font-medium", it.checked && "text-ink-2 line-through")}>{it.name}</Link> : <span className={cx("tap font-medium", it.checked && "text-ink-2 line-through")}>{it.name}</span>}
                      <NeedText item={it} />
                      {store && !it.checked && (it.line_total !== null ? <Money value={it.line_total} className="block text-sm text-ink-2" /> : <span className="block"><Chip className="text-xs">{t("No price")}</Chip></span>)}
                    </div>
                    <div className="flex items-center gap-1 max-sm:ml-auto">
                    <IconButton label={t("Remove one {{name}}", { name: it.name })} className="size-11" disabled={it.quantity <= 1} onClick={() => void act(() => patchItem(l.id, it.id, { quantity: it.quantity - 1 }))}><Minus size={16} /></IconButton>
                    <span className="tnum min-w-8 text-center font-semibold">{it.quantity}</span>
                    <IconButton label={t("Add one {{name}}", { name: it.name })} className="size-11" onClick={() => void act(() => patchItem(l.id, it.id, { quantity: it.quantity + 1 }))}><Plus size={16} /></IconButton>
                    <IconButton label={t("Remove {{name}}", { name: it.name })} className="size-11" onClick={() => void act(() => removeItem(l.id, it.id))}><X size={18} /></IconButton>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {canStock && <Button variant="secondary" className="mt-3 w-full" onClick={() => void moveToStock()}><Package size={18} aria-hidden />{t("Put checked items in stock")}</Button>}
        </div>
        <aside className="order-first grid content-start gap-3 md:order-none">
          <Card>
            <p className="text-sm text-ink-2">{t("Estimated total")}</p>
            <p className="font-heading text-4xl font-semibold">{l.estimate ? <>≈ <Money value={l.estimate.total} /></> : "—"}</p>
            {l.estimate && <div className="mt-2 flex flex-wrap gap-2"><Chip tone="sage">{t("{{a}}/{{b}} items priced", { a: l.estimate.priced, b: l.estimate.count })}</Chip>{l.estimate.external > 0 && <Chip>{t("{{n}} from Open Prices", { n: l.estimate.external })}</Chip>}</div>}
            <p className="mt-3 text-sm text-ink-2">{store ? <>{t("At")} <b>{store.name}</b></> : t("Choose a store to see an estimate.")}</p>
            <LinkButton to={`/lists/${l.id}/stores`} variant="secondary" className="mt-3 w-full"><Storefront size={18} aria-hidden />{store ? t("Compare stores") : t("Choose a store")}</LinkButton>
          </Card>
        </aside>
      </div>
    </div>
  );
}

/* ───────── Choisir le magasin ───────── */
export function ChooseStore() {
  const { t } = useTranslation();
  const { id } = useParams();
  const nav = useNavigate();
  const qc = useQueryClient();
  const errorText = useErrorText();
  const [position, setPosition] = useState<Position | null>(null);
  const [mode, setMode] = useState<"price" | "balance">("price");
  const [chosen, setChosen] = useState<number | null>(null);
  const [error, setError] = useState("");
  const list = useList(id);
  const ranking = useStoreRanking(id, position);
  const stores = useStores();

  const rows = useMemo(() => {
    const r = [...(ranking.data ?? [])];
    // « Prix + distance » : chaque km compte ~1,60 € (trajet aller-retour), sans prétendre à un calcul de carburant.
    return mode === "balance" ? r.sort((a, b) => a.total + (a.distance_km ?? 0) * 1.6 - (b.total + (b.distance_km ?? 0) * 1.6)) : r;
  }, [ranking.data, mode]);

  if (list.isPending || ranking.isPending) return <Loading />;
  if (list.isError || ranking.isError) return <div role="alert" className="rounded-card bg-clay-soft p-4 font-semibold">{t("We couldn't compare the stores")}</div>;
  const l = list.data;
  const selectedId = chosen ?? rows[0]?.store_id ?? null;
  const sel = rows.find((r) => r.store_id === selectedId);
  const selStore = stores.data?.find((s) => s.id === selectedId);
  const cheapest = Math.min(...rows.map((r) => r.total));

  async function locate() {
    try {
      setPosition(await getPosition());
    } catch {
      setError(t("We couldn't get your position."));
    }
  }
  async function useStore() {
    if (selectedId === null) return;
    try {
      await updateList(l.id, { name: l.name, store_id: selectedId, archived: l.archived });
      await qc.invalidateQueries({ queryKey: listKey(l.id) });
      nav(`/lists/${l.id}`);
    } catch (e) {
      setError(errorText(e));
    }
  }

  return (
    <div>
      <PageHeader back={`/lists/${l.id}`} title={t("Where should you shop?")} subtitle={t("Ranked by the final cost of “{{name}}”", { name: l.name })} />
      {rows.length === 0 ? <EmptyState emoji="🏪" title={t("Add items to compare stores")} text={t("Once your list has items, we'll rank your stores by total cost.")} /> : (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <Segmented label={t("Rank by")} value={mode} onChange={setMode} options={[{ value: "price", label: t("Lowest price") }, { value: "balance", label: t("Price + distance") }]} />
            {!position && <Button variant="ghost" onClick={() => void locate()}><MapPin size={18} aria-hidden />{t("Use my location")}</Button>}
          </div>
          {error && <p role="alert" className="mt-3 rounded-field bg-clay-soft p-3 text-sm font-semibold text-up">{error}</p>}
          <div role="radiogroup" aria-label={t("Stores")} className="mt-4 grid gap-3">
            {rows.map((r, i) => (
              <button key={r.store_id} role="radio" aria-checked={selectedId === r.store_id} onClick={() => setChosen(r.store_id)}
                className={cx("grid grid-cols-[auto_1fr_auto] items-center gap-4 rounded-card border-2 bg-surface p-4 text-left transition active:scale-[0.99]", selectedId === r.store_id ? "border-sage bg-sage-soft" : "border-line")}>
                <span className={cx("grid size-10 place-items-center rounded-full font-heading text-lg font-semibold", i === 0 ? "bg-sage text-paper" : "bg-surface-2")}>{i === 0 ? <Trophy weight="fill" size={20} /> : i + 1}</span>
                <span className="min-w-0">
                  <span className="block text-lg font-semibold">{r.store_name}</span>
                  <span className="text-sm text-ink-2">{r.distance_km !== null ? `${r.distance_km} km` : ""}</span>
                  <span className="mt-1 flex flex-wrap gap-2">
                    <Chip tone={r.estimated === 0 ? "sage" : "neutral"}>{t("{{a}}/{{b}} priced", { a: r.priced, b: r.count })}</Chip>
                    {r.estimated > 0 && <Chip>{t("{{n}} estimated", { n: r.estimated })}</Chip>}
                    {r.total > cheapest + 0.001 && <Chip tone="clay">+{money(r.total - cheapest)}</Chip>}
                  </span>
                </span>
                <span className="tnum font-heading text-2xl font-semibold">{money(r.total)}</span>
              </button>
            ))}
          </div>
          {sel && (sel.estimated > 0 || sel.unknown > 0) && (
            <p className="mt-3 flex items-start gap-2 text-sm text-ink-2"><Warning size={18} className="mt-0.5 shrink-0 text-up" aria-hidden />{t("{{n}} items have no price at this store yet: we estimated them from your other stores. Scan or enter prices to make it exact.", { n: sel.estimated + sel.unknown })}</p>
          )}
          <div className="mt-5 flex flex-wrap gap-3">
            <Button variant="secondary" onClick={() => void useStore()}>{t("Use this store")}</Button>
            {selStore && <GoButton store={selStore} />}
          </div>
        </>
      )}
    </div>
  );
}

/* ───────── Mode courses en magasin ───────── */
export function ShopMode() {
  const { t } = useTranslation();
  const { id } = useParams();
  const nav = useNavigate();
  const qc = useQueryClient();
  const errorText = useErrorText();
  const list = useList(id);
  const stores = useStores();
  const [editing, setEditing] = useState<ListItem | null>(null);
  const [price, setPrice] = useState("");
  const [priceError, setPriceError] = useState("");
  const [error, setError] = useState("");

  if (list.isPending) return <Loading />;
  if (list.isError) return <div role="alert" className="rounded-card bg-clay-soft p-4 font-semibold">{t("We couldn't load this list")}</div>;
  const l: ListDetail = list.data;
  const store = stores.data?.find((s) => s.id === l.store_id);
  const done = l.items.filter((i) => i.checked).length;
  const basket = l.items.filter((i) => i.checked && i.line_total !== null).reduce((s, i) => s + (i.line_total ?? 0), 0);

  async function toggle(it: ListItem, v: boolean) {
    setError("");
    try {
      await patchItem(l.id, it.id, { checked: v });
      await qc.invalidateQueries({ queryKey: listKey(l.id) });
    } catch (e) {
      setError(errorText(e));
    }
  }
  async function savePrice(e: FormEvent) {
    e.preventDefault();
    const text = price.trim().replace(",", ".");
    const n = Number(text);
    if (!text || Number.isNaN(n) || n <= 0 || !/^\d+(\.\d{1,2})?$/.test(text)) return setPriceError(t("Enter a price greater than 0, with at most 2 decimals"));
    setPriceError("");
    try {
      await addPrice(editing!.product_id!, { store_id: l.store_id!, price: n });
      await qc.invalidateQueries({ queryKey: listKey(l.id) });
      setEditing(null);
      setPrice("");
    } catch (err) {
      setPriceError(errorText(err));
    }
  }

  return (
    <div className="pb-24">
      <header className="sticky top-0 z-20 -mx-4 mb-4 border-b border-line bg-paper/95 px-4 py-3 backdrop-blur">
        <div className="flex items-center gap-2">
          <IconButton label={t("Exit shopping mode")} onClick={() => nav(`/lists/${l.id}`)}><X size={24} /></IconButton>
          <div className="min-w-0 flex-1"><h1 className="truncate text-xl">{store?.name ?? l.name}</h1><p className="text-sm text-ink-2">{t("{{done}} of {{total}} in the basket", { done, total: l.items.length })}</p></div>
          {store && <div className="text-right"><p className="text-xs text-ink-2">{t("In basket")}</p><Money value={basket} className="font-heading text-2xl font-semibold" /></div>}
        </div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-2"><div className="h-full rounded-full bg-sage transition-all" style={{ width: `${l.items.length ? (done / l.items.length) * 100 : 0}%` }} /></div>
      </header>
      {error && <p role="alert" className="mb-3 rounded-field bg-clay-soft p-3 text-sm font-semibold text-up">{error}</p>}
      {groupByAisle(l.items, t("Other items")).map((g) => (
        <section key={g.aisle} className="mb-5">
          <h2 className="mb-2 font-heading text-2xl">{g.aisle}</h2>
          <ul className="grid gap-2">
            {g.items.map((it) => (
              <li key={it.id} className={cx("flex min-h-16 items-center gap-2 rounded-card border border-line bg-surface px-2 transition", it.checked && "opacity-60")}>
                <Checkbox checked={it.checked} onChange={(v) => void toggle(it, v)} label={it.name} />
                <ProductThumb src={it.image_url} size={56} />
                <button className="min-w-0 flex-1 py-3 text-left" onClick={() => { setEditing(it); setPrice(""); setPriceError(""); }}>
                  <span className={cx("block text-lg font-semibold", it.checked && "line-through")}>{it.product_id && it.quantity > 1 ? t("Take {{n}} × {{name}}", { n: it.quantity, name: it.name }) : it.name}</span>
                  <NeedText item={it} />
                  <span className="text-sm text-ink-2">{it.quantity}{it.unit_price_here !== null ? ` · ${money(it.unit_price_here)}` : ""}{it.pack_quantity && it.unit ? ` · ${qtyLabel(it.pack_quantity, it.unit)}` : ""}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <div className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 p-3 backdrop-blur">
        <div className="mx-auto flex max-w-5xl gap-3"><LinkButton variant="spark" to="/scan" className="flex-1"><Barcode size={20} aria-hidden />{t("Scan")}</LinkButton><Button className="flex-1" onClick={() => nav(`/lists/${l.id}/receipt`)}>{t("Finish shopping")}</Button></div>
      </div>

      <Sheet open={!!editing} onClose={() => setEditing(null)} title={t("Update the price")}>
        {!l.store_id ? <p>{t("Choose a store first to record prices.")}</p> : !editing?.product_id ? <p className="text-ink-2">{t("Only products from your catalog have prices.")}</p> : (
          <form className="grid gap-4" onSubmit={savePrice} noValidate>
            <p className="text-ink-2">{t("Seen a different price on the shelf? Update it in one tap.")}</p>
            <Field label={t("Shelf price (€)")} inputMode="decimal" autoFocus value={price} onChange={(e) => setPrice(e.target.value)} error={priceError} />
            <Button type="submit">{t("Save")}</Button>
          </form>
        )}
      </Sheet>
    </div>
  );
}
