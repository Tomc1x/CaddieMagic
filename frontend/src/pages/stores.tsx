import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { MapPin, Plus, Star, DotsSixVertical, Trash, ArrowUp, ArrowDown, Crosshair } from "@phosphor-icons/react";
import { Button, Card, Chip, EmptyState, Field, IconButton, LinkButton, Money, PageHeader, ProductPic, Row, SectionTitle, Sheet, useToast, cx } from "@/components/ui";
import { GoButton } from "@/components/GoButton";
import { stores as seed, products, latestPrice } from "@/data/mock";
import { aisleOrder } from "@/pages/lists";

/* ───────── Mes magasins ───────── */
export function Stores() {
  const { t } = useTranslation();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [locating, setLocating] = useState(false);
  const [name, setName] = useState("");
  const [addr, setAddr] = useState("");
  const locate = () => { setLocating(true); window.setTimeout(() => { setLocating(false); setName("Marché Saint-Antoine"); setAddr("22 quai Saint-Vincent, Lyon"); }, 900); };
  return (
    <div>
      <PageHeader title={t("Stores")} actions={<Button onClick={() => setOpen(true)}><Plus size={18} />{t("Add a store")}</Button>} />
      <div className="grid gap-4 md:grid-cols-[1fr_20rem]">
        <div className="grid content-start gap-3">
          {seed.length === 0 && <EmptyState emoji="🏪" title={t("No stores yet")} text={t("Add the places you shop to compare prices and sort lists by aisle.")} />}
          {seed.map((s) => (
            <Link key={s.id} to={`/stores/${s.id}`}>
              <Card className="flex items-center gap-4 transition hover:shadow-lift">
                <div aria-hidden className="grid size-14 place-items-center rounded-galet bg-sage-soft text-2xl">🏪</div>
                <div className="min-w-0 flex-1"><div className="flex items-center gap-2"><h2 className="truncate text-lg">{s.name}</h2>{s.favorite && <Star weight="fill" size={16} className="text-saffron" aria-label={t("Favourite")} />}</div>
                  <p className="truncate text-ink-2">{s.address}</p></div>
                <Chip><MapPin size={14} />{s.distanceKm} km</Chip>
              </Card>
            </Link>
          ))}
        </div>
        <Card aria-label={t("Map")} className="relative hidden min-h-64 overflow-hidden p-0 md:block">
          <div aria-hidden className="absolute inset-0 bg-[repeating-linear-gradient(45deg,var(--surface-2)_0_14px,var(--surface)_14px_28px)]" />
          {seed.map((s, i) => <span key={s.id} aria-hidden className="absolute grid size-9 place-items-center rounded-full bg-clay text-on-clay shadow-lift" style={{ left: `${22 + i * 28}%`, top: `${25 + ((i * 37) % 50)}%` }}><MapPin weight="fill" size={18} /></span>)}
          <p className="absolute inset-x-3 bottom-3 rounded-field bg-surface/90 p-2 text-center text-sm text-ink-2">{t("Map preview")}</p>
        </Card>
      </div>
      <Sheet open={open} onClose={() => setOpen(false)} title={t("Add a store")}>
        <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); setOpen(false); toast(t("Store added")); }}>
          <Button variant="secondary" onClick={locate} type="button"><Crosshair size={20} />{locating ? t("Locating…") : t("Use my location")}</Button>
          <p className="text-center text-sm text-ink-2">{t("You can always edit the details yourself.")}</p>
          <Field label={t("Store name")} value={name} onChange={(e) => setName(e.target.value)} />
          <Field label={t("Address")} value={addr} onChange={(e) => setAddr(e.target.value)} />
          <Button type="submit">{t("Save store")}</Button>
        </form>
      </Sheet>
    </div>
  );
}

/* ───────── Détail d'un magasin ───────── */
export function StoreDetail() {
  const { t } = useTranslation();
  const { id } = useParams();
  const toast = useToast();
  const s = seed.find((x) => x.id === id) ?? seed[0];
  const [edit, setEdit] = useState(false);
  const tracked = products.filter((p) => latestPrice(p.id, s.id) !== undefined);
  return (
    <div>
      <PageHeader back="/stores" title={s.name} subtitle={s.address} actions={<Button variant="secondary" onClick={() => setEdit(true)}>{t("Edit")}</Button>} />
      <div className="grid gap-4 md:grid-cols-2">
        <Card className="grid gap-3">
          <div className="flex gap-2"><Chip><MapPin size={14} />{s.distanceKm} km</Chip><Chip tone="sage">{t("Open")} · {s.open}</Chip></div>
          <div aria-hidden className="h-32 rounded-field bg-[repeating-linear-gradient(45deg,var(--surface-2)_0_14px,var(--surface)_14px_28px)]" />
          <GoButton store={s} className="w-full" />
          <LinkButton to={`/stores/${s.id}/aisles`} variant="secondary">{t("Edit aisles")}</LinkButton>
        </Card>
        <Card>
          <h2 className="text-xl">{t("Tracked products")}</h2>
          {tracked.map((p) => <Row key={p.id} to={`/products/${p.id}`}><ProductPic emoji={p.emoji} size={40} /><span className="flex-1 font-semibold">{t(p.name)}</span><Money value={latestPrice(p.id, s.id)!} className="font-semibold" /></Row>)}
        </Card>
      </div>
      <Sheet open={edit} onClose={() => setEdit(false)} title={t("Edit store")}>
        <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); setEdit(false); toast(t("Store updated")); }}>
          <Field label={t("Store name")} defaultValue={s.name} /><Field label={t("Address")} defaultValue={s.address} />
          <Button variant="secondary" type="button"><Crosshair size={18} />{t("Re-detect my position")}</Button>
          <Button type="submit">{t("Save")}</Button>
        </form>
      </Sheet>
    </div>
  );
}

/* ───────── Éditeur de rayons ───────── */
export function Aisles() {
  const { t } = useTranslation();
  const { id } = useParams();
  const toast = useToast();
  const s = seed.find((x) => x.id === id) ?? seed[0];
  const [order, setOrder] = useState<string[]>(aisleOrder);
  const [draft, setDraft] = useState("");
  const move = (i: number, d: number) => { const n = [...order]; const j = i + d; if (j < 0 || j >= n.length) return; [n[i], n[j]] = [n[j], n[i]]; setOrder(n); };
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader back={`/stores/${s.id}`} title={t("Aisles")} subtitle={t("Order them the way you walk through {{store}}.", { store: s.name })} />
      <Card className="py-1">
        {order.map((a, i) => (
          <Row key={a}><DotsSixVertical size={22} className="text-ink-2" aria-hidden /><span className="tnum w-6 text-ink-2">{i + 1}</span><span className="flex-1 font-semibold">{t(a)}</span>
            <IconButton label={t("Move up")} className="size-10" onClick={() => move(i, -1)} disabled={i === 0}><ArrowUp size={18} /></IconButton>
            <IconButton label={t("Move down")} className={cx("size-10")} onClick={() => move(i, 1)} disabled={i === order.length - 1}><ArrowDown size={18} /></IconButton>
            <IconButton label={t("Delete")} className="size-10" onClick={() => setOrder(order.filter((x) => x !== a))}><Trash size={18} /></IconButton></Row>
        ))}
      </Card>
      <form className="mt-4 flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); if (draft.trim()) { setOrder([...order, draft]); setDraft(""); } }}>
        <div className="flex-1"><Field label={t("New aisle")} value={draft} onChange={(e) => setDraft(e.target.value)} /></div><Button type="submit" aria-label={t("Add")}><Plus size={20} /></Button>
      </form>
      <SectionTitle>{t("Products in this store")}</SectionTitle>
      <p className="text-ink-2">{t("Products are placed in aisles automatically and remembered per store.")}</p>
      <div className="mt-5 flex justify-end"><Button onClick={() => toast(t("Aisles saved"))}>{t("Save order")}</Button></div>
    </div>
  );
}
