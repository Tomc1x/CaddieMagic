import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Barcode, Globe, MagnifyingGlass } from "@phosphor-icons/react";
import { Button, Card, Chip, EmptyState, LinkButton, NutriScore, PageHeader, ProductPic, Segmented, Skeleton } from "@/components/ui";
import { MIN_ONLINE_QUERY, lookupBarcode, productKey, searchOnline, useProductSearch } from "@/lib/catalog";
import { useErrorText } from "@/lib/errors";
import { qtyLabel } from "@/lib/format";
import { SOURCE_NAMES } from "@/pages/product-page";

const BARCODE_LIKE = /^\d{8,14}$/;

/** Valeur qui ne change qu'après `ms` sans nouvelle frappe : évite une requête par lettre. */
function useDebounced<T>(value: T, ms = 300) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const id = window.setTimeout(() => setV(value), ms);
    return () => window.clearTimeout(id);
  }, [value, ms]);
  return v;
}

export function SearchPage() {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const [text, setText] = useState(params.get("q") ?? "");
  const [grade, setGrade] = useState<"all" | "AB">("all");
  const q = useDebounced(text.trim());
  const [online, setOnline] = useState(false);
  useEffect(() => setOnline(false), [q]); // une nouvelle recherche repart des résultats du foyer
  const canSearchOnline = q.length >= MIN_ONLINE_QUERY;
  const res = useProductSearch(q, grade === "AB" ? "A,B" : "");

  const createHref = q ? `/products/new?name=${encodeURIComponent(q)}` : "/products/new";

  return (
    <div>
      <PageHeader title={t("Search")} />
      <div className="relative">
        <MagnifyingGlass size={20} aria-hidden className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-2" />
        <input type="search" autoFocus aria-label={t("Search products")} placeholder={t("Name, brand or barcode")} value={text} onChange={(e) => setText(e.target.value)}
          className="min-h-14 w-full rounded-full border-2 border-transparent bg-surface-2 pl-12 pr-4 focus-visible:border-focus focus-visible:bg-surface focus-visible:outline-none" />
      </div>
      <div className="mt-3"><Segmented label={t("Filter")} value={grade} onChange={setGrade} options={[{ value: "all", label: t("All") }, { value: "AB", label: t("Nutri-Score A–B") }]} /></div>

      <div className="mt-4">
        {res.isPending ? (
          <div role="status" aria-label={t("Loading")} className="grid gap-3"><Skeleton className="h-14" /><Skeleton className="h-14" /><Skeleton className="h-14" /></div>
        ) : res.isError ? (
          <div role="alert" className="grid justify-items-start gap-3 rounded-card bg-clay-soft p-4">
            <p className="font-semibold">{t("We couldn't search products")}</p>
            <Button onClick={() => void res.refetch()}>{t("Try again")}</Button>
          </div>
        ) : res.data.items.length === 0 ? (
          <EmptyState emoji="🔍" title={t("No product matches")} text={t("Check the spelling, or add it yourself.")}
            action={
              <div className="flex flex-wrap justify-center gap-3">
                {canSearchOnline && !online && <Button variant="secondary" onClick={() => setOnline(true)}><Globe size={18} aria-hidden />{t("Search online")}</Button>}
                {BARCODE_LIKE.test(q) && <LinkButton to={`/scan?code=${q}`} variant="spark"><Barcode size={18} aria-hidden />{t("Look up barcode {{code}}", { code: q })}</LinkButton>}
                <LinkButton to={createHref} variant="secondary">{t("Create a product")}</LinkButton>
              </div>
            } />
        ) : (
          <Card className="py-1">
            <ul>
              {res.data.items.map((p) => (
                <li key={p.id}>
                  <Link to={`/products/${p.id}`} className="flex min-h-14 items-center gap-3 rounded-field border-b border-dashed border-line py-2 transition hover:bg-surface-2/60">
                    <ProductPic emoji="🛒" size={52} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">{p.name}</p>
                      <p className="text-sm text-ink-2">{[p.brand, qtyLabel(p.quantity, p.unit)].filter(Boolean).join(" · ")}</p>
                    </div>
                    <Chip className="hidden sm:inline-flex">{t(SOURCE_NAMES[p.source] ?? p.source)}</Chip>
                    {p.nutri_score && <NutriScore grade={p.nutri_score} />}
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        )}
        {canSearchOnline && !res.isPending && !res.isError && res.data.items.length > 0 && !online && (
          <Button variant="secondary" className="mt-4" onClick={() => setOnline(true)}><Globe size={18} aria-hidden />{t("Not here? Search online")}</Button>
        )}
        {online && canSearchOnline && <OnlineResults q={q} />}
      </div>
    </div>
  );
}

function OnlineResults({ q }: { q: string }) {
  const { t } = useTranslation();
  const nav = useNavigate();
  const qc = useQueryClient();
  const errorText = useErrorText();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const res = useQuery({ queryKey: ["products", "online", q], queryFn: () => searchOnline(q), retry: false, staleTime: 5 * 60_000 });

  async function choose(item: { barcode: string; known: boolean; product_id: number | null }) {
    if (busy) return;
    setError("");
    if (item.known && item.product_id) return nav(`/products/${item.product_id}`);
    setBusy(item.barcode);
    try {
      const saved = await lookupBarcode(item.barcode); // enregistre le produit dans la base du foyer
      qc.setQueryData(productKey(saved.id), saved);
      void qc.invalidateQueries({ queryKey: ["products", "search"] });
      nav(`/products/${saved.id}`);
    } catch (e) {
      setError(errorText(e));
      setBusy(null);
    }
  }

  return (
    <section aria-label={t("Online results")} className="mt-6">
      <h2 className="mb-2 text-xl">{t("Online results")}</h2>
      {res.isPending ? (
        <div role="status" aria-label={t("Searching online…")} className="grid gap-3"><Skeleton className="h-14" /><Skeleton className="h-14" /></div>
      ) : res.isError ? (
        <div role="alert" className="grid justify-items-start gap-3 rounded-card bg-clay-soft p-4">
          <p className="font-semibold">{errorText(res.error)}</p>
          <Button onClick={() => void res.refetch()}>{t("Try again")}</Button>
        </div>
      ) : res.data.items.length === 0 ? (
        <p className="rounded-card border-2 border-dashed border-line p-6 text-center text-ink-2">{t("Nothing found online")}</p>
      ) : (
        <Card className="py-1">
          {error && <p role="alert" className="m-2 rounded-field bg-clay-soft p-3 text-sm font-semibold text-up">{error}</p>}
          <ul>
            {res.data.items.map((p) => (
              <li key={p.barcode}>
                <button type="button" onClick={() => void choose(p)} disabled={busy !== null}
                  className="flex min-h-14 w-full items-center gap-3 rounded-field border-b border-dashed border-line py-2 text-left transition hover:bg-surface-2/60 disabled:opacity-60">
                  {p.image_url ? <img src={p.image_url} alt="" className="size-[52px] shrink-0 rounded-galet bg-clay-soft object-cover" /> : <ProductPic emoji="🛒" size={52} />}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{[p.name, p.brand].filter(Boolean).join(" · ")}</span>
                    <span className="block text-sm text-ink-2">{p.quantity !== null && p.unit ? qtyLabel(p.quantity, p.unit) : t("Quantity unknown")}</span>
                  </span>
                  {p.known && <Chip tone="sage">{t("In your household")}</Chip>}
                  {p.nutri_score && <NutriScore grade={p.nutri_score} />}
                </button>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </section>
  );
}
