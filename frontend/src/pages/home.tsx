import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Barcode, CaretRight, Clock, Sparkle, TrendDown, WarningCircle } from "@phosphor-icons/react";
import { Button, Card, Chip, LinkButton, ProductThumb, Row, SectionTitle, Skeleton } from "@/components/ui";
import { moreLinks } from "@/layout/Shell";
import { useAlerts, useTrip } from "@/lib/assistant";
import { useUser } from "@/lib/auth";
import { useStores } from "@/lib/catalog";
import { longDate, shortDate, todayIso } from "@/lib/format";
import { useWeek } from "@/lib/recipes";
import { useLists } from "@/lib/shopping";
import { useStock } from "@/lib/stock";

export function Home() {
  const { t } = useTranslation();
  const user = useUser();
  const lists = useLists(false);
  const soon = useStock("soon");
  const low = useStock("low");
  const stores = useStores();
  const trip = useTrip();
  const week = useWeek(undefined);
  const alerts = useAlerts();
  const today = todayIso();
  const tonight = week.data?.slots.find((s) => s.day === today && s.meal === "evening");
  const drops = (alerts.data ?? []).filter((a) => a.kind === "price" && (a.pct ?? 0) < 0);
  const list = [...(lists.data ?? [])].sort((a, b) => b.updated_at.localeCompare(a.updated_at))[0];
  const storeName = stores.data?.find((s) => s.id === list?.store_id)?.name;
  const expiring = soon.data ?? [];
  const lowOnly = (low.data ?? []).filter((s) => !expiring.some((e) => e.id === s.id));
  const failed = [lists, soon, low].filter((q) => q.isError);
  const stockReady = soon.isSuccess && low.isSuccess;

  return (
    <div className="grid gap-6">
      <header>
        <p className="text-ink-2">{longDate(today)}</p>
        <h1 className="text-4xl md:text-5xl">{t("Hello, {{name}}", { name: (user.name || user.email.split("@")[0]).trim().split(/\s+/)[0] })} <span aria-hidden>👋</span></h1>
      </header>

      {failed.length > 0 && (
        <div role="alert" className="grid justify-items-start gap-3 rounded-card bg-clay-soft p-4">
          <p className="font-semibold">{t("Some information couldn't be loaded")}</p>
          <Button onClick={() => failed.forEach((q) => void q.refetch())}>{t("Try again")}</Button>
        </div>
      )}

      {lists.isPending ? <Skeleton className="h-32" /> : list ? (
        <Link to={`/lists/${list.id}`} className="group block">
          <Card className="transition group-hover:shadow-lift">
            <div className="flex items-start justify-between gap-2"><h2 className="min-w-0 text-xl">{list.name}</h2><CaretRight size={20} className="shrink-0 text-ink-2" aria-hidden /></div>
            <p className="mt-1 text-ink-2">{t("{{done}} of {{total}} items in the basket", { done: list.checked_count, total: list.item_count })}</p>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-label={t("Progress")} aria-valuenow={list.checked_count} aria-valuemin={0} aria-valuemax={list.item_count}><div className="h-full rounded-full bg-sage transition-all" style={{ width: `${list.item_count ? (list.checked_count / list.item_count) * 100 : 0}%` }} /></div>
            {storeName && <div className="mt-3 flex gap-2"><Chip>{storeName}</Chip></div>}
          </Card>
        </Link>
      ) : lists.isSuccess && (
        <Card className="grid justify-items-start gap-3">
          <h2 className="text-xl">{t("No shopping list yet")}</h2>
          <p className="text-ink-2">{t("Create a list to start planning your next trip.")}</p>
          <LinkButton to="/lists">{t("Create a list")}</LinkButton>
        </Card>
      )}

      {trip.data?.date && (
        <Link to="/next-trip" className="block">
          <Card className="border-transparent bg-saffron text-on-saffron">
            <div className="flex items-center gap-2 text-sm font-bold"><Sparkle weight="fill" size={18} aria-hidden />{t("Suggested next trip")}</div>
            <p className="mt-2 font-heading text-2xl font-semibold">{longDate(trip.data.date)}</p>
            <p className="mt-1">{[trip.data.items.length === 1 ? t("1 item") : t("{{n}} items", { n: trip.data.items.length }), trip.data.store_name].filter(Boolean).join(" · ")}</p>
          </Card>
        </Link>
      )}

      {tonight && (
        <section>
          <SectionTitle action={<Link to="/planner" className="tap text-sm font-semibold text-clay">{t("Planner")}</Link>}>{t("Tonight")}</SectionTitle>
          <Link to={tonight.recipe_id ? `/recipes/${tonight.recipe_id}` : `/planner/${today}/evening`} className="block">
            <Card className="flex items-center gap-4 transition hover:shadow-lift"><ProductThumb src={tonight.image_url} size={64} emoji="🍽️" /><div className="min-w-0"><h3 className="text-lg">{tonight.name}</h3><p className="text-ink-2">{t("{{n}} people", { n: tonight.people })}</p></div></Card>
          </Link>
        </section>
      )}

      <section>
        <SectionTitle action={<Link to="/stock" className="tap text-sm font-semibold text-clay">{t("Stock")}</Link>}>{t("Needs your attention")}</SectionTitle>
        {!stockReady ? (soon.isPending || low.isPending) && <Skeleton className="h-14" /> : expiring.length + lowOnly.length === 0 ? <p className="text-ink-2">{t("Nothing needs your attention")}</p> : (
          <Card className="py-1">
            {expiring.map((s) => (
              <Row key={s.id} to={`/stock/${s.id}`} className="flex-wrap">
                <ProductThumb src={s.image_url} size={44} /><span className="min-w-0 flex-1 basis-32 font-semibold">{s.name}</span>
                <Chip tone="up"><Clock size={14} aria-hidden />{t(s.expired ? "Expired {{date}}" : "Expires {{date}}", { date: shortDate(s.expires_on!) })}</Chip>
              </Row>
            ))}
            {lowOnly.map((s) => (
              <Row key={s.id} to={`/stock/${s.id}`} className="flex-wrap">
                <ProductThumb src={s.image_url} size={44} /><span className="min-w-0 flex-1 basis-32 font-semibold">{s.name}</span>
                <Chip tone="clay"><WarningCircle size={14} aria-hidden />{t("Low stock")}</Chip>
              </Row>
            ))}
          </Card>
        )}
      </section>

      {drops.length > 0 && (
        <section>
          <SectionTitle>{t("Price drops")}</SectionTitle>
          <Card className="py-1">
            {drops.map((d) => <Row key={`${d.link}-${d.store}`} to={d.link}><TrendDown size={22} className="shrink-0 text-sage" aria-hidden /><div className="min-w-0 flex-1"><p className="truncate font-semibold">{d.name}</p><p className="text-sm text-ink-2">{d.store}</p></div><span className="tnum font-semibold">{d.pct}%</span></Row>)}
          </Card>
        </section>
      )}

      <LinkButton to="/scan" variant="spark" className="md:hidden"><Barcode size={22} aria-hidden /> {t("Scan a product")}</LinkButton>
    </div>
  );
}

export function More() {
  const { t } = useTranslation();
  return (
    <div>
      <h1 className="mb-5 text-4xl">{t("More")}</h1>
      <Card className="py-1">
        {moreLinks.map((l) => <Row key={l.to} to={l.to}><l.icon size={24} className="text-clay" aria-hidden /><span className="flex-1 text-lg font-semibold">{t(l.label)}</span><CaretRight size={18} className="text-ink-2" /></Row>)}
      </Card>
    </div>
  );
}
