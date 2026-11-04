import { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Flashlight, X, MagnifyingGlass, Plus, Package, PencilSimple, ChartLine, Camera, Keyboard } from "@phosphor-icons/react";
import { Button, Card, Chip, EmptyState, Field, IconButton, LinkButton, Money, NutriScore, PageHeader, PriceChart, ProductPic, Row, SectionTitle, Segmented, Select, Sheet, Trend, useToast, cx } from "@/components/ui";
import { latestPrice, priceHistory, productById, products, stores, trendFor, type Product } from "@/data/mock";
import { qtyLabel, shortDate, unitPrice, type Unit } from "@/lib/format";

/* ───────── Scanner ───────── */
export function Scanner() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const toast = useToast();
  const [torch, setTorch] = useState(false);
  const [manual, setManual] = useState(false);
  const [code, setCode] = useState("");
  const [found, setFound] = useState<Product | null>(null);
  const [notFound, setNotFound] = useState(false);
  const lookup = (c: string) => { const p = products.find((x) => x.barcode === c.trim()); if (p) setFound(p); else setNotFound(true); };
  return (
    <div className="fixed inset-0 z-40 grid grid-rows-[auto_1fr_auto] bg-[oklch(18%_0.02_50)] text-white">
      <div className="flex items-center justify-between p-4">
        <IconButton label={t("Close")} onClick={() => nav(-1)} className="text-white hover:bg-white/10"><X size={26} /></IconButton>
        <h1 className="font-heading text-xl">{t("Scan a product")}</h1>
        <IconButton label={t("Torch")} onClick={() => setTorch(!torch)} className={cx("text-white hover:bg-white/10", torch && "bg-saffron text-on-saffron hover:bg-saffron")}><Flashlight size={24} weight={torch ? "fill" : "regular"} /></IconButton>
      </div>
      <div className="relative grid place-items-center">
        <div aria-hidden className="absolute inset-0 bg-[radial-gradient(circle_at_center,oklch(30%_0.03_50),oklch(16%_0.02_50))]" />
        <div className="relative grid h-48 w-[78%] max-w-sm place-items-center rounded-card border-2 border-saffron">
          <span className="absolute inset-x-4 top-1/2 h-0.5 animate-pulse bg-saffron" />
          <span className="sr-only">{t("Camera viewfinder")}</span>
        </div>
        <p className="absolute bottom-6 px-8 text-center text-white/80">{t("Point the camera at a barcode")}</p>
      </div>
      <div className="pb-safe grid gap-3 p-4">
        <p className="text-center text-sm text-white/60">{t("Preview: tap a product to simulate a scan")}</p>
        <div className="flex flex-wrap justify-center gap-2">
          {products.slice(0, 3).map((p) => <button key={p.id} onClick={() => setFound(p)} className="min-h-11 rounded-full bg-white/10 px-4 font-semibold hover:bg-white/20">{p.emoji} {t(p.name)}</button>)}
          <button onClick={() => setNotFound(true)} className="min-h-11 rounded-full bg-white/10 px-4 font-semibold hover:bg-white/20">{t("Unknown code")}</button>
        </div>
        <Button variant="secondary" onClick={() => setManual(true)}><Keyboard size={20} /> {t("Enter the code manually")}</Button>
      </div>

      <Sheet open={manual} onClose={() => setManual(false)} title={t("Enter a barcode")}>
        <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); setManual(false); lookup(code); }}>
          <Field label={t("Barcode")} inputMode="numeric" value={code} onChange={(e) => setCode(e.target.value)} hint={t("8 to 13 digits")} />
          <Button type="submit">{t("Look up")}</Button>
        </form>
      </Sheet>

      <Sheet open={!!found} onClose={() => setFound(null)} title={t("Product found")}>
        {found && (
          <div className="grid gap-4">
            <div className="flex items-center gap-4"><ProductPic emoji={found.emoji} /><div><h3 className="text-lg">{t(found.name)}</h3><p className="text-ink-2">{found.brand} · {qtyLabel(found.qty, found.unit)}</p><div className="mt-1"><NutriScore grade={found.nutri} /></div></div></div>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button onClick={() => { toast(t("Added to Saturday shop")); setFound(null); }}><Plus size={18} /> {t("Add to list")}</Button>
              <Button variant="secondary" onClick={() => { toast(t("Added to stock")); setFound(null); }}><Package size={18} /> {t("Add to stock")}</Button>
              <LinkButton variant="ghost" to={`/products/${found.id}`}>{t("View details")}</LinkButton>
            </div>
          </div>
        )}
      </Sheet>
      <Sheet open={notFound} onClose={() => setNotFound(false)} title={t("We couldn't find it")}>
        <p className="mb-4 text-ink-2">{t("We checked every source. Add it once and CaddieMagic will remember it for next time.")}</p>
        <LinkButton to="/products/new" className="w-full">{t("Create this product")}</LinkButton>
      </Sheet>
    </div>
  );
}

/* ───────── Fiche produit ───────── */
export function ProductPage() {
  const { t } = useTranslation();
  const { id } = useParams();
  const toast = useToast();
  const p = productById(id ?? "");
  if (!p) return <EmptyState emoji="🔍" title={t("Product not found")} text={t("Try searching again.")} action={<LinkButton to="/search">{t("Search")}</LinkButton>} />;
  const rows = stores.map((s) => ({ s, price: latestPrice(p.id, s.id), tr: trendFor(p.id, s.id) })).filter((r) => r.price !== undefined);
  const best = Math.min(...rows.map((r) => r.price!));
  return (
    <div>
      <PageHeader back title={t(p.name)} subtitle={`${p.brand} · ${qtyLabel(p.qty, p.unit)}`} actions={<LinkButton variant="ghost" to={`/products/${p.id}/edit`}><PencilSimple size={18} />{t("Edit")}</LinkButton>} />
      <div className="grid gap-6 md:grid-cols-[18rem_1fr]">
        <div className="grid content-start justify-items-start gap-4">
          <ProductPic emoji={p.emoji} size={140} />
          <NutriScore grade={p.nutri} />
          <div className="flex flex-wrap gap-2"><Chip>{p.aisle}</Chip>{p.allergens.map((a) => <Chip key={a} tone="up">{t(a)}</Chip>)}</div>
          <p className="text-sm text-ink-2">{t("Source: {{source}} · {{pct}}% confidence", { source: p.source, pct: Math.round(p.confidence * 100) })}</p>
          <div className="flex w-full flex-wrap gap-2">
            <Button onClick={() => toast(t("Added to Saturday shop"))}><Plus size={18} />{t("Add to list")}</Button>
            <Button variant="secondary" onClick={() => toast(t("Added to stock"))}><Package size={18} />{t("Add to stock")}</Button>
          </div>
        </div>
        <div className="grid content-start gap-5">
          <Card>
            <div className="flex items-baseline justify-between"><h2 className="text-xl">{t("Prices by store")}</h2>
              <Link to={`/products/${p.id}/prices`} className="tap gap-1 text-sm font-semibold text-clay"><ChartLine size={16} />{t("Price history")}</Link></div>
            {rows.map(({ s, price, tr }) => { const u = unitPrice(price!, p.qty, p.unit); return (
              <Row key={s.id} className={cx(price === best && "rounded-field bg-sage-soft px-3")}>
                <div className="min-w-0 flex-1"><p className="font-semibold">{s.name}</p><p className="text-sm text-ink-2">{u.value.toFixed(2)} €{u.label}</p>
                  {price === best && <Chip tone="sage" className="mt-1 text-xs">{t("Cheapest")}</Chip>}</div>
                <Trend dir={tr.dir} pct={tr.pct} /><Money value={price!} className="font-heading text-xl font-semibold" />
              </Row>); })}
          </Card>
          <Card>
            <h2 className="mb-2 text-xl">{t("Nutrition per 100 g / 100 ml")}</h2>
            <dl className="grid grid-cols-2 gap-x-6 text-sm sm:grid-cols-3">
              {[[t("Energy"), `${p.kcal} kcal`], [t("Fat"), `${p.fat} g`], [t("Sugars"), `${p.sugar} g`], [t("Protein"), `${p.protein} g`], [t("Salt"), `${p.salt} g`]].map(([k, v]) => (
                <div key={k} className="flex justify-between border-b border-dashed border-line py-2"><dt className="text-ink-2">{k}</dt><dd className="tnum font-semibold">{v}</dd></div>
              ))}
            </dl>
          </Card>
        </div>
      </div>
    </div>
  );
}

/* ───────── Création / correction ───────── */
export function ProductForm() {
  const { t } = useTranslation();
  const { id } = useParams();
  const nav = useNavigate();
  const toast = useToast();
  const p = id ? productById(id) : undefined;
  const [unit, setUnit] = useState<Unit>(p?.unit ?? "g");
  const [err, setErr] = useState<string>();
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader back title={p ? t("Correct product") : t("New product")} subtitle={p ? undefined : t("Saved for your household and reused on the next scan.")} />
      <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); if (!String(f.get("name")).trim()) return setErr(t("A name is required")); toast(t("Product saved")); nav(-1); }}>
        <button type="button" className="grid h-36 place-items-center rounded-card border-2 border-dashed border-line text-ink-2 transition hover:border-clay hover:text-clay"><span className="grid justify-items-center gap-1"><Camera size={30} />{t("Add a photo")}</span></button>
        <Field label={t("Barcode")} name="barcode" inputMode="numeric" defaultValue={p?.barcode} />
        <Field label={t("Name")} name="name" defaultValue={p ? t(p.name) : ""} error={err} />
        <Field label={t("Brand")} defaultValue={p?.brand} />
        <div className="grid grid-cols-2 gap-3">
          <Field label={t("Package quantity")} inputMode="decimal" defaultValue={p?.qty} hint={t("e.g. 500 for 500 ml")} />
          <Select label={t("Unit")} value={unit} onChange={(e) => setUnit(e.target.value as Unit)}>{(["g", "kg", "ml", "L", "pc"] as Unit[]).map((u) => <option key={u}>{u}</option>)}</Select>
        </div>
        <SectionTitle>{t("Nutrition per 100 g / 100 ml")}</SectionTitle>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Field label={t("Energy (kcal)")} inputMode="decimal" defaultValue={p?.kcal} /><Field label={t("Fat (g)")} inputMode="decimal" defaultValue={p?.fat} /><Field label={t("Sugars (g)")} inputMode="decimal" defaultValue={p?.sugar} />
          <Field label={t("Protein (g)")} inputMode="decimal" defaultValue={p?.protein} /><Field label={t("Salt (g)")} inputMode="decimal" defaultValue={p?.salt} />
        </div>
        <Select label={t("Aisle")} defaultValue={p?.aisle}>{["Fruit & veg", "Dairy", "Pantry", "Sweets", "Bakery", "Cleaning"].map((a) => <option key={a} value={a}>{t(a)}</option>)}</Select>
        <div className="flex justify-end gap-3"><Button variant="ghost" onClick={() => nav(-1)}>{t("Cancel")}</Button><Button type="submit">{t("Save product")}</Button></div>
      </form>
    </div>
  );
}

/* ───────── Recherche ───────── */
export function SearchPage() {
  const { t } = useTranslation();
  const [q, setQ] = useState("");
  const [grade, setGrade] = useState<"all" | "AB">("all");
  const res = useMemo(() => products.filter((p) => (t(p.name) + p.brand).toLowerCase().includes(q.toLowerCase()) && (grade === "all" || ["A", "B"].includes(p.nutri))), [q, grade, t]);
  return (
    <div>
      <PageHeader title={t("Search")} />
      <div className="relative"><MagnifyingGlass size={20} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-2" />
        <input autoFocus aria-label={t("Search products")} placeholder={t("Name, brand or barcode")} value={q} onChange={(e) => setQ(e.target.value)}
          className="min-h-14 w-full rounded-full border-2 border-transparent bg-surface-2 pl-12 pr-4 focus-visible:border-focus focus-visible:bg-surface focus-visible:outline-none" /></div>
      <div className="mt-3"><Segmented label={t("Filter")} value={grade} onChange={setGrade} options={[{ value: "all", label: t("All") }, { value: "AB", label: t("Nutri-Score A–B") }]} /></div>
      <div className="mt-4">
        {res.length === 0 ? <EmptyState emoji="🔍" title={t("No product matches")} text={t("Check the spelling, or add it yourself.")} action={<LinkButton to="/products/new">{t("Create a product")}</LinkButton>} /> : (
          <Card className="py-1">
            {res.map((p) => (
              <Row key={p.id} to={`/products/${p.id}`}><ProductPic emoji={p.emoji} size={52} />
                <div className="min-w-0 flex-1"><p className="truncate font-semibold">{t(p.name)}</p><p className="text-sm text-ink-2">{p.brand} · {qtyLabel(p.qty, p.unit)}</p></div>
                <Chip className="hidden sm:inline-flex">{p.source}</Chip><NutriScore grade={p.nutri} /></Row>
            ))}
          </Card>
        )}
      </div>
    </div>
  );
}

/* ───────── Historique des prix ───────── */
export function PriceHistoryPage() {
  const { t } = useTranslation();
  const { id } = useParams();
  const toast = useToast();
  const p = productById(id ?? "");
  const [store, setStore] = useState("all");
  const [add, setAdd] = useState(false);
  if (!p) return null;
  const all = priceHistory[p.id] ?? [];
  const pts = store === "all" ? all : all.filter((x) => x.storeId === store);
  const table = [...pts].sort((a, b) => +new Date(b.date) - +new Date(a.date));
  const first = all.filter((x) => x.storeId === "centre"), delta = first.length > 1 ? ((first.at(-1)!.price - first[0].price) / first[0].price) * 100 : 0;
  return (
    <div>
      <PageHeader back={`/products/${p.id}`} title={t("Price history")} subtitle={`${t(p.name)} · ${qtyLabel(p.qty, p.unit)}`} actions={<Button onClick={() => setAdd(true)}><Plus size={18} />{t("Add a price")}</Button>} />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Segmented label={t("Store")} value={store} onChange={setStore} options={[{ value: "all", label: t("All stores") }, ...stores.map((s) => ({ value: s.id, label: s.name.split(" ")[0] }))]} />
        <Chip tone={delta > 0 ? "up" : "sage"}><Trend dir={delta > 0 ? "up" : delta < 0 ? "down" : "flat"} pct={delta} /> {t("since the first reading")}</Chip>
      </div>
      <Card><PriceChart points={pts} height={220} /></Card>
      <SectionTitle>{t("Readings")}</SectionTitle>
      <Card className="overflow-x-auto py-1">
        <table className="w-full text-left"><caption className="sr-only">{t("Price readings")}</caption>
          <thead className="text-sm text-ink-2"><tr><th className="py-2 font-semibold">{t("Date")}</th><th className="font-semibold">{t("Store")}</th><th className="text-right font-semibold">{t("Price")}</th><th className="text-right font-semibold">{t("Unit price")}</th></tr></thead>
          <tbody>{table.map((r) => { const u = unitPrice(r.price, p.qty, p.unit); return (
            <tr key={r.date + r.storeId} className="border-t border-dashed border-line"><td className="py-3">{shortDate(r.date)}</td><td>{stores.find((s) => s.id === r.storeId)?.name}</td><td className="tnum text-right font-semibold">{r.price.toFixed(2)} €</td><td className="tnum text-right text-ink-2">{u.value.toFixed(2)} €{u.label}</td></tr>); })}</tbody></table>
      </Card>
      <Sheet open={add} onClose={() => setAdd(false)} title={t("Add a price")}>
        <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); setAdd(false); toast(t("Price saved")); }}>
          <Select label={t("Store")}>{stores.map((s) => <option key={s.id}>{s.name}</option>)}</Select>
          <Field label={t("Price (€)")} inputMode="decimal" placeholder="1,89" /><Field label={t("Date")} type="date" defaultValue="2026-11-04" />
          <Button type="submit">{t("Save")}</Button>
        </form>
      </Sheet>
    </div>
  );
}
