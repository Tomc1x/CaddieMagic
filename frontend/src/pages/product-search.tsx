import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { MagnifyingGlass, Barcode } from "@phosphor-icons/react";
import { Button, Card, Chip, EmptyState, LinkButton, NutriScore, PageHeader, ProductPic, Segmented, Skeleton } from "@/components/ui";
import { useProductSearch } from "@/lib/catalog";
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
      </div>
    </div>
  );
}
