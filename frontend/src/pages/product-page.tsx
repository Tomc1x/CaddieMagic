import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ChartLine, Package, PencilSimple, Plus, Warning } from "@phosphor-icons/react";
import { AddToListSheet } from "@/components/AddToList";
import { AddToStockSheet } from "@/components/AddToStock";
import { FoodPicker } from "@/components/FoodPicker";
import { Button, Card, Chip, EmptyState, LinkButton, Money, NutriScore, PageHeader, ProductPic, Skeleton, Trend, Field, Switch } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { LOW_CONFIDENCE, productKey, setQuality, useExternalPrices, useProduct, type Product } from "@/lib/catalog";
import { setProductFood } from "@/lib/foods";
import { money, qtyLabel, shortDate, unitPriceText } from "@/lib/format";

export const SOURCE_NAMES: Record<string, string> = {
  openfoodfacts: "Open Food Facts",
  openproductsfacts: "Open Products Facts",
  openbeautyfacts: "Open Beauty Facts",
  upcitemdb: "UPCitemdb",
  manual: "Manual entry",
};

const emojiFor = (p: Product) => (p.unit === "L" || p.unit === "ml" ? "🥤" : p.unit === "pc" ? "📦" : "🛒");

export function ProductPage() {
  const { t } = useTranslation();
  const { id } = useParams();
  const q = useProduct(id);
  const qc = useQueryClient();
  const [adding, setAdding] = useState(false);
  const [stocking, setStocking] = useState(false);
  const [choosingFood, setChoosingFood] = useState(false);
  const [madeIn, setMadeIn] = useState<string | null>(null);
  const external = useExternalPrices(id, !!q.data?.barcode);

  if (q.isPending) {
    return (
      <div role="status" aria-label={t("Loading")} className="grid gap-3">
        <Skeleton className="h-10 w-2/3" /><Skeleton className="h-32" /><Skeleton className="w-1/2" />
      </div>
    );
  }
  if (q.isError) {
    if (q.error instanceof ApiError && q.error.status === 404) {
      return <EmptyState emoji="🔍" title={t("Product not found")} text={t("Try searching again.")} action={<LinkButton to="/search">{t("Search")}</LinkButton>} />;
    }
    return (
      <div role="alert" className="grid justify-items-start gap-3 rounded-card bg-clay-soft p-4">
        <p className="font-semibold">{t("We couldn't load this product")}</p>
        <Button onClick={() => void q.refetch()}>{t("Try again")}</Button>
      </div>
    );
  }

  const p = q.data;
  const nutrition: [string, string | null][] = [
    [t("Energy"), p.kcal !== null ? `${p.kcal} kcal` : null],
    [t("Fat"), p.fat !== null ? `${p.fat} g` : null],
    [t("Sugars"), p.sugars !== null ? `${p.sugars} g` : null],
    [t("Protein"), p.protein !== null ? `${p.protein} g` : null],
    [t("Salt"), p.salt !== null ? `${p.salt} g` : null],
  ];
  const known = nutrition.filter(([, v]) => v !== null) as [string, string][];

  async function saveQuality(ready: boolean, place: string) {
    qc.setQueryData(productKey(p.id), await setQuality(p.id, { ready_meal: ready, made_in: place.trim() }));
    setMadeIn(null);
  }

  return (
    <div>
      <PageHeader back title={p.name} subtitle={[p.brand, (p.bulk ? t("Bulk") : qtyLabel(p.quantity, p.unit, p.pack_count))].filter(Boolean).join(" · ")}
        actions={<LinkButton variant="ghost" to={`/products/${p.id}/edit`}><PencilSimple size={18} aria-hidden />{t("Edit")}</LinkButton>} />

      {p.confidence < LOW_CONFIDENCE && (
        <div role="status" aria-label={t("Check this product")} className="mb-4 flex flex-wrap items-center gap-3 rounded-card bg-clay-soft p-4">
          <Warning size={22} className="shrink-0 text-up" aria-hidden />
          <p className="min-w-0 flex-1 basis-56 text-sm">{t("Some details may be wrong — this product came from a less reliable source. Please check the quantity and name.")}</p>
          <LinkButton to={`/products/${p.id}/edit`} variant="secondary" className="shrink-0">{t("Correct this product")}</LinkButton>
        </div>
      )}

      <div className="grid gap-6 md:grid-cols-[18rem_1fr]">
        <div className="grid content-start justify-items-start gap-4">
          {p.image_url ? <img src={p.image_url} alt="" className="size-36 rounded-galet bg-clay-soft object-cover" /> : <ProductPic emoji={emojiFor(p)} size={140} />}
          {p.nutri_score && <NutriScore grade={p.nutri_score} />}
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-ink-2">{t("Food")}</span>
            {p.food ? <Link to={`/foods/${p.food.id}`} className="tap font-semibold text-clay">{p.food.name}</Link> : <span className="text-ink-2">{t("Not set")}</span>}
            <Button variant="ghost" className="min-h-11 px-3 text-sm" aria-label={t("Change the food")} onClick={() => setChoosingFood(true)}>{t("Change")}</Button>
          </div>
          <div className="grid w-full gap-2">
            <div className="flex items-center justify-between gap-2"><span className="text-sm">{t("Ready-made dish")}</span><Switch label={t("Ready-made dish")} checked={!!p.ready_meal} onChange={(v) => void saveQuality(v, p.made_in ?? "")} /></div>
            <Field label={t("Made in")} hint={t("Ready-made dishes are avoided, unless made in your country.")} value={madeIn ?? p.made_in ?? ""} onChange={(e) => setMadeIn(e.target.value)} />
            {madeIn !== null && <Button variant="secondary" className="min-h-11 w-fit px-4 text-sm" onClick={() => void saveQuality(!!p.ready_meal, madeIn)}>{t("Save the origin")}</Button>}
          </div>
          {p.allergens.length > 0 && <div className="flex flex-wrap gap-2">{p.allergens.map((a) => <Chip key={a} tone="up">{t(a)}</Chip>)}</div>}
          <p className="text-sm text-ink-2">{t("Source: {{source}} · {{pct}}% confidence", { source: t(SOURCE_NAMES[p.source] ?? p.source), pct: Math.round(p.confidence * 100) })}</p>
          {p.barcode && <p className="tnum text-sm text-ink-2">{p.barcode}</p>}
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => setAdding(true)}><Plus size={18} aria-hidden />{t("Add to list")}</Button>
            <Button variant="secondary" onClick={() => setStocking(true)}><Package size={18} aria-hidden />{t("Add to stock")}</Button>
          </div>
        </div>

        <div className="grid content-start gap-5">
          <Card>
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <h2 className="text-xl">{t("Prices by store")}</h2>
              <Link to={`/products/${p.id}/prices`} className="tap gap-1 text-sm font-semibold text-clay"><ChartLine size={16} aria-hidden />{t("Price history")}</Link>
            </div>
            {p.prices_by_store.length === 0 ? (
              <div className="grid justify-items-start gap-3 py-3">
                <p className="text-ink-2">{t("No price yet")}</p>
                <LinkButton to={`/products/${p.id}/prices`} variant="secondary">{t("Add a price")}</LinkButton>
              </div>
            ) : (
              <ul>
                {p.prices_by_store.map((s) => (
                  <li key={s.store_id} className={`flex items-center gap-3 border-b border-dashed border-line py-3 last:border-0 ${s.store_id === p.cheapest_store_id ? "rounded-field bg-sage-soft px-3" : ""}`}>
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">{s.store_name}</p>
                      {Math.abs(s.unit_price - s.price) > 0.005 && <p className="text-sm text-ink-2">{unitPriceText(s.unit_price, s.unit_label)}</p>}
                      {s.store_id === p.cheapest_store_id && <Chip tone="sage" className="mt-1 text-xs">{t("Cheapest")}</Chip>}
                    </div>
                    <Trend dir={s.trend_dir} pct={s.trend_pct} />
                    <Money value={s.price} className="font-heading text-xl font-semibold" />
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {q.data?.barcode && (
            <Card>
              <h2 className="mb-2 text-xl">{t("Seen elsewhere")}</h2>
              {external.isPending ? <Skeleton className="h-10" /> : external.isError ? (
                <p className="text-sm text-ink-2">{t("Community prices are unavailable right now.")}</p>
              ) : external.data.count === 0 ? (
                <p className="text-ink-2">{t("No recent community prices")}</p>
              ) : (
                <>
                  <p className="text-sm text-ink-2">{t("Typical recent price")}</p>
                  <p className="font-heading text-3xl font-semibold">{money(external.data.median!)}</p>
                  <ul className="mt-2">
                    {external.data.items.slice(0, 5).map((x, i) => (
                      <li key={i} className="flex items-center justify-between gap-3 border-b border-dashed border-line py-2 text-sm last:border-0">
                        <span className="min-w-0 truncate">{[x.store_name, x.city].filter(Boolean).join(" · ") || "—"} <span className="text-ink-2">· {shortDate(x.date)}</span></span>
                        <span className="tnum font-semibold">{money(x.price)}</span>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-2 text-xs text-ink-2">{t("Community data from Open Prices — indicative, not recorded in your history.")}</p>
                </>
              )}
            </Card>
          )}

          {known.length > 0 && (
            <Card>
              <h2 className="mb-2 text-xl">{t("Nutrition per 100 g / 100 ml")}</h2>
              <dl className="grid grid-cols-1 gap-x-6 text-sm sm:grid-cols-2">
                {known.map(([k, v]) => (
                  <div key={k} className="flex justify-between border-b border-dashed border-line py-2"><dt className="text-ink-2">{k}</dt><dd className="tnum font-semibold">{v}</dd></div>
                ))}
              </dl>
            </Card>
          )}
        </div>
      </div>
      <AddToListSheet productId={p.id} open={adding} onClose={() => setAdding(false)} />
      <AddToStockSheet product={p} open={stocking} onClose={() => setStocking(false)} />
      <FoodPicker open={choosingFood} onClose={() => setChoosingFood(false)} onPick={async (f) => { await setProductFood(p.id, f.id); setChoosingFood(false); await qc.invalidateQueries({ queryKey: productKey(p.id) }); }} />
    </div>
  );
}
