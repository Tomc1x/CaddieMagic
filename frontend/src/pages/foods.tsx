import { useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { GitMerge, Plus, X } from "@phosphor-icons/react";
import { FoodPicker } from "@/components/FoodPicker";
import { Button, Card, Chip, EmptyState, Field, IconButton, LinkButton, PageHeader, ProductThumb, Row, SectionTitle, Select, Sheet, Skeleton, Switch, useToast } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { useErrorText } from "@/lib/errors";
import { foodsKey, mergeFood, mergeProduct, setMinimum, setSubstitutes, updateFood, useFoods, useOverview, type FoodProduct, type Overview } from "@/lib/foods";
import { amountLabel, money, qtyLabel, shortDate, unitPriceText } from "@/lib/format";
import { stockKey } from "@/lib/stock";
import { useDebounced } from "@/lib/useDebounced";

const Alert = ({ text }: { text: string }) => <p role="alert" className="rounded-field bg-clay-soft p-3 text-sm font-semibold text-up">{text}</p>;

/* ───────── Aliments ───────── */
export function Foods() {
  const { t } = useTranslation();
  const [text, setText] = useState("");
  const q = useDebounced(text.trim());
  const foods = useFoods(q);
  return (
    <div>
      <PageHeader title={t("Foods")} subtitle={t("Your products grouped by what they are.")} />
      <div className="mb-3"><Field label={t("Search foods")} type="search" value={text} onChange={(e) => setText(e.target.value)} /></div>
      {foods.isPending ? <div role="status" aria-label={t("Loading")}><Skeleton className="h-32" /></div> : foods.isError ? (
        <div role="alert" className="grid justify-items-start gap-3 rounded-card bg-clay-soft p-4"><p className="font-semibold">{t("We couldn't load your foods")}</p><Button onClick={() => void foods.refetch()}>{t("Try again")}</Button></div>
      ) : foods.data.length === 0 ? <EmptyState emoji="🥕" title={t("No food yet")} text={t("Scan a product: its food appears here.")} /> : (
        <Card className="py-1">{foods.data.map((f) => (
          <Row key={f.id} to={`/foods/${f.id}`}>
            <span className="min-w-0 flex-1 font-semibold">{f.name}</span>
            {f.staple && <Chip className="text-xs">{t("Staple")}</Chip>}
            <span className="tnum text-sm text-ink-2">{f.product_count === 1 ? t("1 product") : t("{{n}} products", { n: f.product_count })}</span>
          </Row>
        ))}</Card>
      )}
    </div>
  );
}

/* ───────── Un aliment ───────── */
export function FoodPage() {
  const { t } = useTranslation();
  const { id } = useParams();
  const food = useOverview(id);
  if (food.isPending) return <div role="status" aria-label={t("Loading")} className="grid gap-3"><Skeleton className="h-10 w-1/2" /><Skeleton className="h-40" /></div>;
  if (food.isError) {
    if (food.error instanceof ApiError && food.error.status === 404) return <EmptyState emoji="🥕" title={t("Food not found")} text={t("It may have been merged into another one.")} action={<LinkButton to="/foods">{t("Back to foods")}</LinkButton>} />;
    return <div role="alert" className="grid justify-items-start gap-3 rounded-card bg-clay-soft p-4"><p className="font-semibold">{t("We couldn't load this food")}</p><Button onClick={() => void food.refetch()}>{t("Try again")}</Button></div>;
  }
  return <FoodView key={food.data.id} food={food.data} />;
}

function FoodView({ food }: { food: Overview }) {
  const { t } = useTranslation();
  const nav = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const errorText = useErrorText();
  const [amount, setAmount] = useState(food.min_amount !== null ? String(food.min_amount) : "");
  const [unit, setUnit] = useState<string>(food.min_unit ?? (food.total_unit === "pc" ? "pc" : food.total_unit));
  const [amountError, setAmountError] = useState("");
  const [error, setError] = useState("");
  const [addingSubstitute, setAddingSubstitute] = useState(false);
  const [merging, setMerging] = useState(false);
  const [mergingProduct, setMergingProduct] = useState<FoodProduct | null>(null);

  const refresh = () => Promise.all([qc.invalidateQueries({ queryKey: foodsKey }), qc.invalidateQueries({ queryKey: stockKey })]);
  async function act(fn: () => Promise<unknown>) {
    setError("");
    try {
      await fn();
      await refresh();
    } catch (e) {
      setError(errorText(e));
    }
  }
  function saveMinimum(e: FormEvent) {
    e.preventDefault();
    const text = amount.trim().replace(",", ".");
    const n = text ? Number(text) : null;
    if (n !== null && (Number.isNaN(n) || n <= 0)) return setAmountError(t("Enter a number above 0"));
    setAmountError("");
    void act(async () => {
      await setMinimum(food.id, { amount: n, unit });
      toast(t("Saved"));
    });
  }

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader back="/foods" title={food.name} subtitle={food.parent ? t("Kind of {{name}}", { name: food.parent.name }) : undefined} />
      {error && <div className="mb-3"><Alert text={error} /></div>}
      <Card className="grid gap-3">
        <div className="flex items-baseline justify-between gap-3"><span className="text-ink-2">{t("At home")}</span><span className="tnum font-heading text-3xl font-semibold">{amountLabel(food.total_amount, food.total_unit)}</span></div>
        {food.low && <Chip tone="clay" className="w-fit">{t("Low stock")}</Chip>}
        <Row><div className="min-w-0 flex-1"><p className="font-semibold">{t("Staple")}</p><p className="text-sm text-ink-2">{t("Always at home: never asked in shopping lists.")}</p></div><Switch label={t("Staple")} checked={food.staple} onChange={(v) => void act(() => updateFood(food.id, { name: food.name, aliases: food.aliases, staple: v }))} /></Row>
        <form className="grid grid-cols-[1fr_6rem] items-start gap-2" onSubmit={saveMinimum} noValidate>
          <Field label={t("Alert below")} inputMode="decimal" hint={t("All brands together. Leave empty for no alert.")} value={amount} onChange={(e) => setAmount(e.target.value)} error={amountError} />
          <Select label={t("Unit")} value={unit} onChange={(e) => setUnit(e.target.value)}>{["g", "kg", "ml", "L", "pc"].map((u) => <option key={u} value={u}>{u}</option>)}</Select>
          <Button type="submit" variant="secondary" className="col-span-2 w-fit">{t("Save")}</Button>
        </form>
      </Card>

      <SectionTitle>{t("Products")}</SectionTitle>
      {food.products.length === 0 ? <p className="text-ink-2">{t("No product attached yet.")}</p> : (
        <Card className="py-1"><ul>{food.products.map((p) => (
          <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-dashed border-line py-2 last:border-0">
            <Link to={`/products/${p.id}`} className="flex min-h-11 min-w-0 flex-1 items-center gap-3">
              <ProductThumb src={p.image_url} size={44} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{p.name}</span>
                <span className="block truncate text-sm text-ink-2">{[p.brand, qtyLabel(p.quantity, p.unit), p.last_bought ? t("bought {{date}}", { date: shortDate(p.last_bought) }) : t("never bought")].filter(Boolean).join(" · ")}</span>
              </span>
            </Link>
            <span className="text-right">
              {p.unit_price !== null && p.unit_label ? <span className="tnum block font-semibold">{unitPriceText(p.unit_price, p.unit_label)}</span> : <span className="block text-sm text-ink-2">{t("No price")}</span>}
              {p.price !== null && <span className="block text-xs text-ink-2">{money(p.price)}{p.store_name ? ` · ${p.store_name}` : ""}</span>}
            </span>
            {p.id === food.cheapest_product_id && <Chip tone="sage" className="text-xs">{t("Cheapest")}</Chip>}
            {food.products.length > 1 && <IconButton label={t("Merge {{name}}", { name: p.name })} className="size-11" onClick={() => setMergingProduct(p)}><GitMerge size={18} /></IconButton>}
          </li>
        ))}</ul></Card>
      )}

      <SectionTitle>{t("Substitutes")}</SectionTitle>
      <p className="mb-2 text-sm text-ink-2">{t("Suggested when this food is missing, never used automatically.")}</p>
      <div className="flex flex-wrap items-center gap-2">
        {food.substitutes.map((s) => <span key={s.id} className="inline-flex items-center gap-1"><Chip>{s.name}</Chip><IconButton label={t("Remove {{name}}", { name: s.name })} className="size-11" onClick={() => void act(() => setSubstitutes(food.id, food.substitutes.filter((x) => x.id !== s.id).map((x) => x.id)))}><X size={16} /></IconButton></span>)}
        <Button variant="secondary" className="min-h-11 px-4 text-sm" onClick={() => setAddingSubstitute(true)}><Plus size={16} aria-hidden />{t("Add a substitute")}</Button>
      </div>

      <Button variant="ghost" className="mt-5" onClick={() => setMerging(true)}><GitMerge size={18} aria-hidden />{t("Merge into another food")}</Button>

      <FoodPicker open={addingSubstitute} title={t("Add a substitute")} onClose={() => setAddingSubstitute(false)} onPick={async (f) => { await setSubstitutes(food.id, [...food.substitutes.map((x) => x.id), f.id]); setAddingSubstitute(false); await refresh(); }} />
      <FoodPicker open={merging} title={t("Merge into another food")} onClose={() => setMerging(false)} onPick={async (f) => { await mergeFood(food.id, f.id); setMerging(false); await refresh(); toast(t("Foods merged")); nav(`/foods/${f.id}`, { replace: true }); }} />
      <Sheet open={!!mergingProduct} onClose={() => setMergingProduct(null)} title={t("Same product as {{name}}?", { name: mergingProduct?.name ?? "" })}>
        <div className="grid gap-2">
          <p className="text-sm text-ink-2">{t("Its stock, prices and history move to the product you pick.")}</p>
          {food.products.filter((p) => p.id !== mergingProduct?.id).map((p) => <Button key={p.id} variant="secondary" className="w-full justify-start" onClick={() => { const from = mergingProduct!; setMergingProduct(null); void act(() => mergeProduct(from.id, p.id)); }}>{`${p.name} · ${qtyLabel(p.quantity, p.unit)}`}</Button>)}
        </div>
      </Sheet>
    </div>
  );
}
