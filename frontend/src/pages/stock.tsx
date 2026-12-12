import { useState, type FormEvent } from "react";
import type { TFunction } from "i18next";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ArrowSquareOut, Clock, Minus, Plus, Trash, WarningCircle } from "@phosphor-icons/react";
import { AddToListSheet } from "@/components/AddToList";
import { AddToStockSheet } from "@/components/AddToStock";
import { Button, Card, Chip, EmptyState, Field, IconButton, LinkButton, Money, PageHeader, ProductThumb, Row, SectionTitle, Segmented, Sheet, Skeleton, useToast } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { useErrorText } from "@/lib/errors";
import { useStockFoods } from "@/lib/foods";
import { amount, amountLabel, inputNumber, qtyLabel, shortDate } from "@/lib/format";
import {
  adjustStock, adjustStockAmount, amountOf, baseOf, deleteStock, parseAmount, portionOf, stepOf, stockKey, stockListsKey, updateStock, useStock, useStockItem,
  useStockMovements, type BaseUnit, type StockFilter, type StockItem, type StockMovement,
} from "@/lib/stock";

const packText = (s: StockItem, t: TFunction) =>
  [s.brand, s.bulk ? t("Bulk") : s.pack_quantity ? qtyLabel(s.pack_quantity, s.unit, s.pack_count) : ""].filter(Boolean).join(" · ");

/** Ce qui reste, en clair : « 2 » (paquets ou portions entiers), sinon la quantité réelle : « 880 g », « 400 ml ». */
function leftText(s: StockItem) {
  const portions = amountOf(s) / portionOf(s);
  if (!s.bulk && Math.abs(portions - Math.round(portions)) < 0.01) return amount(Math.round(portions));
  return amountLabel(amountOf(s), baseOf(s));
}
const unitName = (u: BaseUnit, t: TFunction) => (u === "pc" ? t("pieces") : u);

/** Regroupe par emplacement : le serveur trie déjà, seuls les articles non rangés passent à la fin. */
function groupByPlace(items: StockItem[]) {
  const places = [...new Set(items.map((s) => s.place))].sort((a, b) => Number(!a) - Number(!b));
  return places.map((place) => ({ place, items: items.filter((s) => s.place === place) }));
}

function StatusChips({ item }: { item: StockItem }) {
  const { t } = useTranslation();
  return (
    <>
      {item.expired && <Chip tone="up" className="text-xs"><Clock size={12} aria-hidden />{t("Expired {{date}}", { date: shortDate(item.expires_on!) })}</Chip>}
      {item.expiring_soon && <Chip tone="up" className="text-xs"><Clock size={12} aria-hidden />{t("Expires {{date}}", { date: shortDate(item.expires_on!) })}</Chip>}
      {item.low && <Chip tone="clay" className="text-xs"><WarningCircle size={12} aria-hidden />{t("Low")}</Chip>}
    </>
  );
}

/* ───────── Stock du foyer ───────── */
export function Stock() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const errorText = useErrorText();
  const [filter, setFilter] = useState<StockFilter | "foods">("all");
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const all = useStock();
  const shown = useStock(filter === "foods" ? "all" : filter);
  const foods = useStockFoods(filter === "foods");
  const total = all.data?.length;

  async function adjust(item: StockItem, direction: 1 | -1) {
    setError("");
    try {
      // un paquet entier : en conditionnements ; une portion d'un lot, ou une pièce de vrac : en quantité réelle
      if (!item.bulk && (item.pack_count ?? 1) === 1) await adjustStock(item.id, direction);
      else await adjustStockAmount(item.id, direction * (stepOf(item) ?? 1));
      await qc.invalidateQueries({ queryKey: stockKey });
    } catch (e) {
      setError(errorText(e));
    }
  }

  return (
    <div>
      <PageHeader title={t("Stock")} subtitle={total === undefined ? undefined : total === 1 ? t("1 product at home") : t("{{n}} products at home", { n: total })}
        actions={<Button onClick={() => setOpen(true)}><Plus size={18} aria-hidden />{t("Add to stock")}</Button>} />
      <Segmented label={t("Filter")} value={filter} onChange={setFilter} options={[{ value: "all", label: t("All") }, { value: "soon", label: t("Expiring soon") }, { value: "low", label: t("Low stock") }, { value: "foods", label: t("By food") }]} />
      {error && <p role="alert" className="mt-3 rounded-field bg-clay-soft p-3 text-sm font-semibold text-up">{error}</p>}
      {filter === "foods" ? (
        <div className="mt-4">
          {foods.data?.length === 0 ? <EmptyState emoji="📦" title={t("Nothing here")} text={t("Products attached to a food appear here.")} /> : (
            <Card className="py-1">{foods.data?.map((f) => (
              <Row key={f.food_id} to={`/foods/${f.food_id}`}>
                <span className="min-w-0 flex-1 font-semibold">{f.name}</span>
                {f.low && <Chip tone="clay" className="text-xs">{t("Low")}</Chip>}
                <span className="tnum font-semibold">{amountLabel(f.total_amount, f.total_unit)}</span>
              </Row>
            ))}</Card>
          )}
        </div>
      ) : <div className="mt-4 grid gap-5">
        {shown.isPending ? <div role="status" aria-label={t("Loading")} className="grid gap-3"><Skeleton className="h-16" /><Skeleton className="h-16" /></div> : shown.isError ? (
          <div role="alert" className="grid justify-items-start gap-3 rounded-card bg-clay-soft p-4"><p className="font-semibold">{t("We couldn't load your stock")}</p><Button onClick={() => void shown.refetch()}>{t("Try again")}</Button></div>
        ) : shown.data.length === 0 ? (
          total === 0 ? <EmptyState emoji="📦" title={t("Your stock is empty")} text={t("Add what you have at home, or finish a shopping trip: bought products land here.")} />
            : <EmptyState emoji="📦" title={t("Nothing here")} text={t("Your stock looks healthy for this filter.")} />
        ) : groupByPlace(shown.data).map((g) => (
          <section key={g.place}>
            <h2 className="mb-2 text-xl">{g.place || t("Not sorted")}</h2>
            <Card className="py-1">
              <ul>
                {g.items.map((s) => (
                  <li key={s.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-dashed border-line py-2 last:border-0">
                    <Link to={`/stock/${s.id}`} className="flex min-h-11 min-w-0 flex-1 items-center gap-3 max-sm:basis-full">
                      <ProductThumb src={s.image_url} size={48} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold">{s.name}</p>
                        <p className="truncate text-sm text-ink-2">{packText(s, t)}</p>
                        <div className="mt-0.5 flex flex-wrap gap-1.5 empty:hidden"><StatusChips item={s} /></div>
                      </div>
                    </Link>
                    {stepOf(s) === null ? (
                      <Link to={`/stock/${s.id}`} className="tnum min-h-11 content-center px-2 font-semibold max-sm:ml-auto">{leftText(s)}</Link>
                    ) : (
                      <div className="flex items-center gap-1 max-sm:ml-auto">
                        <IconButton label={t("Use one {{name}}", { name: s.name })} className="size-11 border border-line" disabled={amountOf(s) <= 0} onClick={() => void adjust(s, -1)}><Minus size={16} /></IconButton>
                        <span className="tnum min-w-10 text-center font-semibold">{leftText(s)}</span>
                        <IconButton label={t("Add one {{name}}", { name: s.name })} className="size-11 border border-line" onClick={() => void adjust(s, 1)}><Plus size={16} /></IconButton>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </Card>
          </section>
        ))}
      </div>}
      <AddToStockSheet open={open} onClose={() => setOpen(false)} />
    </div>
  );
}

/* ───────── Détail d'un article ───────── */
export function StockItemPage() {
  const { t } = useTranslation();
  const { id } = useParams();
  const item = useStockItem(id);

  if (item.isPending) return <div role="status" aria-label={t("Loading")} className="grid gap-3"><Skeleton className="h-10 w-1/2" /><Skeleton className="h-40" /></div>;
  if (item.isError) {
    if (item.error instanceof ApiError && item.error.status === 404) return <EmptyState emoji="📦" title={t("Item not found")} text={t("It may have been removed from the stock.")} action={<LinkButton to="/stock">{t("Back to stock")}</LinkButton>} />;
    return <div role="alert" className="grid justify-items-start gap-3 rounded-card bg-clay-soft p-4"><p className="font-semibold">{t("We couldn't load this item")}</p><Button onClick={() => void item.refetch()}>{t("Try again")}</Button></div>;
  }
  const s = item.data;
  // La clé recrée le formulaire dès que le serveur renvoie d'autres valeurs : on n'enregistre jamais une quantité périmée.
  return <StockDetail key={[s.id, s.quantity, s.place, s.expires_on, s.min_quantity].join("|")} item={s} />;
}

/** Curseur du paquet (ou de la portion) entamé : les portions pleines restent, seule la dernière se vide. */
function opened(item: StockItem) {
  const portion = portionOf(item);
  const left = amountOf(item);
  const full = Math.max(0, Math.ceil(left / portion - 1e-6) - 1); // portions pleines, hors celle qu'on entame
  return { portion, full, percent: left <= 0 ? 0 : Math.round(((left - full * portion) / portion) * 100) };
}

function StockDetail({ item }: { item: StockItem }) {
  const { t } = useTranslation();
  const nav = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const errorText = useErrorText();
  const base = baseOf(item);
  const unit = unitName(base, t);
  const start = opened(item);
  const [left, setLeft] = useState(inputNumber(amountOf(item)));
  const [percent, setPercent] = useState(start.percent);
  const [minimum, setMinimum] = useState(inputNumber(item.min_amount ?? item.min_quantity * portionOf(item) * (item.pack_count ?? 1)));
  const [place, setPlace] = useState(item.place);
  const [expires, setExpires] = useState(item.expires_on ?? "");
  const [used, setUsed] = useState("");
  const [errors, setErrors] = useState<{ left?: string; minimum?: string; used?: string }>({});
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [listing, setListing] = useState(false);
  const [removing, setRemoving] = useState(false);
  const invalid = t("Enter a number of 0 or more, with at most 3 decimals");

  function slide(value: number) {
    setPercent(value);
    setLeft(inputNumber(Math.round((start.full * start.portion + (value / 100) * start.portion) * 10) / 10));
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    const a = parseAmount(left);
    const m = parseAmount(minimum);
    setErrors({ left: a === null ? invalid : undefined, minimum: m === null ? invalid : undefined });
    if (a === null || m === null) return;
    setError("");
    setPending(true);
    try {
      await updateStock(item.id, { amount: a, place: place.trim(), expires_on: expires || null, min_amount: m });
      toast(t("Saved"));
      await qc.invalidateQueries({ queryKey: stockKey });
    } catch (err) {
      setError(errorText(err));
    } finally {
      setPending(false);
    }
  }

  async function use(e: FormEvent) {
    e.preventDefault();
    const n = parseAmount(used);
    if (!n) return setErrors({ used: t("Enter a quantity above 0, with at most 3 decimals") });
    setErrors({});
    setError("");
    setPending(true);
    try {
      await adjustStockAmount(item.id, -n);
      toast(t("Stock updated"));
      await qc.invalidateQueries({ queryKey: stockKey });
    } catch (err) {
      setError(errorText(err));
    } finally {
      setPending(false);
    }
  }

  async function remove() {
    setPending(true);
    try {
      await deleteStock(item.id);
      nav("/stock");
      toast(t("Removed from stock"));
      void qc.invalidateQueries({ queryKey: stockListsKey });
    } catch (err) {
      setRemoving(false);
      setError(errorText(err));
      setPending(false);
    }
  }

  const portions = Math.round((amountOf(item) / portionOf(item)) * 100) / 100;
  const packs = item.pack_count && item.pack_count > 1
    ? (portions === 1 ? t("1 portion") : t("{{n}} portions", { n: amount(portions) }))
    : (portions === 1 ? t("1 pack") : t("{{n}} packs", { n: amount(portions) }));

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader back="/stock" title={item.name} subtitle={packText(item, t)} />
      <Card>
        <div className="grid gap-4">
          {error && <p role="alert" className="rounded-field bg-clay-soft p-3 text-sm font-semibold text-up">{error}</p>}
          <div className="flex items-center gap-4">
            <ProductThumb src={item.image_url} size={72} />
            <div className="min-w-0 flex-1">
              <p className="text-sm text-ink-2">{t("What's left")}</p>
              <p className="tnum font-heading text-3xl font-semibold">{amountLabel(amountOf(item), base)}{base === "pc" ? ` ${t("pieces")}` : ""}</p>
              {!item.bulk && <p className="text-sm text-ink-2">{packs}</p>}
              <div className="mt-1 flex flex-wrap gap-1.5 empty:hidden"><StatusChips item={item} /></div>
            </div>
          </div>
          {item.last_paid ? (
            <p className="text-sm">
              <span className="font-semibold">{t("Price paid")}</span>{" "}
              <Money value={item.last_paid.unit_price} className="font-semibold" />{" · "}
              <Link className="text-clay underline" to={`/receipts/${item.last_paid.receipt_id}`}>
                {item.last_paid.store_name
                  ? t("{{store}}, {{date}}", { store: item.last_paid.store_name, date: shortDate(item.last_paid.purchased_on) })
                  : shortDate(item.last_paid.purchased_on)}
              </Link>
            </p>
          ) : (
            item.last_paid === null && <p className="text-sm text-ink-2">{t("Price paid: scan the receipt of your next shopping to see it here.")}</p>
          )}
          <form className="flex flex-wrap items-start gap-3" onSubmit={use} noValidate>
            <div className="min-w-40 flex-1">
              <Field label={t("I used ({{unit}})", { unit })} inputMode="decimal" value={used} onChange={(e) => setUsed(e.target.value)} error={errors.used} />
            </div>
            <Button type="submit" variant="secondary" className="mt-7" disabled={pending}><Minus size={18} aria-hidden />{t("Take out")}</Button>
          </form>
        </div>
      </Card>
      <Card className="mt-3">
        <form className="grid gap-4" onSubmit={save} noValidate>
          {!item.bulk && (
            <label className="grid gap-2">
              <span className="text-sm font-semibold">
                {(item.pack_count ?? 1) > 1 ? t("Opened portion: {{percent}}% left", { percent }) : t("Opened pack: {{percent}}% left", { percent })}
              </span>
              <input type="range" min={0} max={100} step={5} value={percent} onChange={(e) => slide(Number(e.target.value))} className="w-full accent-[var(--clay)]" />
            </label>
          )}
          <div className="grid grid-cols-2 items-start gap-3">
            <Field label={t("Left ({{unit}})", { unit })} inputMode="decimal" value={left} onChange={(e) => setLeft(e.target.value)} error={errors.left} />
            <Field label={t("Alert below ({{unit}})", { unit })} inputMode="decimal" value={minimum} onChange={(e) => setMinimum(e.target.value)} error={errors.minimum} />
          </div>
          <div className="grid items-start gap-3 sm:grid-cols-2">
            <Field label={t("Location")} maxLength={60} value={place} onChange={(e) => setPlace(e.target.value)} />
            <Field label={t("Expiry date")} type="date" value={expires} onChange={(e) => setExpires(e.target.value)} />
          </div>
          <div className="flex flex-wrap gap-3">
            <Button type="submit" disabled={pending}>{t("Save")}</Button>
            <Button variant="secondary" onClick={() => setListing(true)}>{t("Add to list")}</Button>
          </div>
        </form>
      </Card>
      <div className="mt-3 flex flex-wrap gap-2">
        <LinkButton variant="ghost" to={`/products/${item.product_id}`}><ArrowSquareOut size={18} aria-hidden />{t("View the product")}</LinkButton>
        <Button variant="ghost" onClick={() => setRemoving(true)}><Trash size={18} aria-hidden />{t("Remove from stock")}</Button>
      </div>
      <SectionTitle>{t("Movements")}</SectionTitle>
      <Movements id={String(item.id)} base={base} />
      <AddToListSheet productId={item.product_id} open={listing} onClose={() => setListing(false)} />
      <Sheet open={removing} onClose={() => setRemoving(false)} title={t("Remove {{name}} from stock?", { name: item.name })}>
        <div className="grid gap-4">
          <p className="text-ink-2">{t("Its movement history will be deleted too.")}</p>
          <div className="flex flex-wrap gap-3">
            <Button variant="danger" disabled={pending} onClick={() => void remove()}>{t("Remove")}</Button>
            <Button variant="secondary" onClick={() => setRemoving(false)}>{t("Cancel")}</Button>
          </div>
        </div>
      </Sheet>
    </div>
  );
}

function Movements({ id, base }: { id: string; base: BaseUnit }) {
  const { t } = useTranslation();
  const movements = useStockMovements(id);
  const reasons: Record<StockMovement["reason"], string> = { added: t("Added"), used: t("Used"), adjust: t("Adjusted"), from_list: t("From a shopping list") };
  if (movements.isPending) return <Skeleton className="h-14" />;
  if (movements.isError) return <p role="alert" className="text-ink-2">{t("We couldn't load the history")}</p>;
  if (movements.data.length === 0) return <p className="text-ink-2">{t("No movements yet")}</p>;
  return (
    <Card className="py-1">
      {movements.data.map((m) => (
        <Row key={m.id}>
          <span className="min-w-0 flex-1">{reasons[m.reason]}</span>
          <span className="text-sm text-ink-2">{shortDate(m.created_at)}</span>
          <span className="tnum min-w-10 text-right font-semibold">{m.amount === undefined
            ? (m.delta > 0 ? `+${amount(m.delta)}` : `−${amount(-m.delta)}`)
            : (m.amount > 0 ? `+${amountLabel(m.amount, base)}` : `−${amountLabel(-m.amount, base)}`)}</span>
        </Row>
      ))}
    </Card>
  );
}
