import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Plus, Minus, WarningCircle, Clock } from "@phosphor-icons/react";
import { Button, Card, Chip, EmptyState, Field, IconButton, LinkButton, Money, PageHeader, ProductPic, Row, Segmented, Select, SectionTitle, Sheet, useToast } from "@/components/ui";
import { stock as seed, productById, latestPrice, type StockItem } from "@/data/mock";
import { longDate, shortDate } from "@/lib/format";

const soon = "2026-11-08";

/* ───────── Stock du foyer ───────── */
export function Stock() {
  const { t } = useTranslation();
  const toast = useToast();
  const [items, setItems] = useState<StockItem[]>(seed);
  const [filter, setFilter] = useState<"all" | "soon" | "low">("all");
  const [open, setOpen] = useState(false);
  const shown = items.filter((s) => filter === "all" || (filter === "soon" ? !!s.expires && s.expires <= soon : s.qty <= s.min && s.min > 0));
  const places = [...new Set(shown.map((s) => s.place))];
  const adjust = (id: string, d: number) => setItems(items.map((s) => (s.id === id ? { ...s, qty: Math.max(0, +(s.qty + d).toFixed(2)) } : s)));
  return (
    <div>
      <PageHeader title={t("Stock")} subtitle={t("{{n}} products at home", { n: items.length })} actions={<Button onClick={() => setOpen(true)}><Plus size={18} />{t("Add")}</Button>} />
      <Segmented label={t("Filter")} value={filter} onChange={setFilter} options={[{ value: "all", label: t("All") }, { value: "soon", label: t("Expiring soon") }, { value: "low", label: t("Low stock") }]} />
      <div className="mt-4 grid gap-5">
        {shown.length === 0 && <EmptyState emoji="📦" title={t("Nothing here")} text={t("Your stock looks healthy for this filter.")} />}
        {places.map((pl) => (
          <section key={pl}><h2 className="mb-2 text-xl">{t(pl)}</h2>
            <Card className="py-1">
              {shown.filter((s) => s.place === pl).map((s) => {
                const p = productById(s.productId)!; const low = s.qty <= s.min && s.min > 0; const exp = !!s.expires && s.expires <= soon;
                return (
                  <Row key={s.id}>
                    <LinkRow id={s.id}><ProductPic emoji={p.emoji} size={48} />
                      <div className="min-w-0 flex-1 text-left"><p className="truncate font-semibold">{t(p.name)}</p>
                        <div className="mt-0.5 flex flex-wrap gap-1.5">{exp && <Chip tone="up" className="text-xs"><Clock size={12} />{shortDate(s.expires!)}</Chip>}{low && <Chip tone="clay" className="text-xs"><WarningCircle size={12} />{t("Low")}</Chip>}</div></div></LinkRow>
                    <div className="flex items-center gap-1">
                      <IconButton label={t("Use one")} className="size-11 border border-line" onClick={() => adjust(s.id, -1)}><Minus size={16} /></IconButton>
                      <span className="tnum min-w-16 text-center font-semibold">{s.qty} {s.unit}</span>
                      <IconButton label={t("Add one")} className="size-11 border border-line" onClick={() => adjust(s.id, 1)}><Plus size={16} /></IconButton>
                    </div>
                  </Row>
                );
              })}
            </Card>
          </section>
        ))}
      </div>
      <Sheet open={open} onClose={() => setOpen(false)} title={t("Add to stock")}>
        <div className="grid gap-4">
          <LinkButton to="/scan" variant="spark">{t("Scan a product")}</LinkButton>
          <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); setOpen(false); toast(t("Added to stock")); }}>
            <Select label={t("Product")}>{["milk", "pasta", "apples", "yogurt", "eggs"].map((id) => <option key={id}>{t(productById(id)!.name)}</option>)}</Select>
            <div className="grid grid-cols-2 gap-3"><Field label={t("Quantity")} inputMode="decimal" defaultValue="1" /><Field label={t("Expires")} type="date" /></div>
            <Button type="submit">{t("Add")}</Button>
          </form>
        </div>
      </Sheet>
    </div>
  );
}
const LinkRow = ({ id, children }: { id: string; children: React.ReactNode }) => <Link to={`/stock/${id}`} className="flex min-w-0 flex-1 items-center gap-3">{children}</Link>;

/* ───────── Détail d'un article ───────── */
export function StockItemPage() {
  const { t } = useTranslation();
  const { id } = useParams();
  const toast = useToast();
  const s = seed.find((x) => x.id === id) ?? seed[0];
  const p = productById(s.productId)!;
  const history = [[t("Added"), "2026-10-30", "+2"], [t("Used"), "2026-11-01", "−1"], [t("Used"), "2026-11-03", "−1"]];
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader back="/stock" title={t(p.name)} subtitle={`${p.brand} · ${t(s.place)}`} />
      <Card className="grid gap-4">
        <div className="flex items-center gap-4"><ProductPic emoji={p.emoji} size={72} /><div><p className="text-ink-2">{t("In stock")}</p><p className="tnum font-heading text-4xl font-semibold">{s.qty} {s.unit}</p></div></div>
        <div className="grid grid-cols-2 gap-3"><Field label={t("Expiry date")} type="date" defaultValue={s.expires} /><Field label={t("Minimum before alert")} inputMode="decimal" defaultValue={s.min} /></div>
        <Field label={t("Location")} defaultValue={s.place} />
        <p className="text-sm text-ink-2">{t("Last price paid")}: <Money value={latestPrice(p.id, "centre") ?? 0} /></p>
        <div className="flex flex-wrap gap-3"><Button onClick={() => toast(t("Saved"))}>{t("Save")}</Button><Button variant="secondary" onClick={() => toast(t("Added to Saturday shop"))}>{t("Add to list")}</Button></div>
      </Card>
      <SectionTitle>{t("Movements")}</SectionTitle>
      <Card className="py-1">{history.map(([k, d, q]) => <Row key={d}><span className="flex-1">{k}</span><span className="text-ink-2">{longDate(d)}</span><span className="tnum font-semibold">{q}</span></Row>)}</Card>
    </div>
  );
}
