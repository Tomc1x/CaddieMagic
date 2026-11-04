import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Sparkle, Clock, WarningCircle, TrendDown, ShoppingCart, Plugs } from "@phosphor-icons/react";
import { Button, Card, Chip, EmptyState, Field, LinkButton, PageHeader, Row, SectionTitle, Sheet, Switch, useToast } from "@/components/ui";
import { alerts, nextTrip, stores } from "@/data/mock";
import { longDate } from "@/lib/format";

/* ───────── Prochaines courses suggérées ───────── */
export function NextTrip() {
  const { t } = useTranslation();
  const toast = useToast();
  const store = stores.find((s) => s.id === nextTrip.store)!;
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={t("Next trip")} subtitle={t("Suggested from your stock, planner and prices.")} />
      <Card className="border-transparent bg-saffron text-on-saffron">
        <div className="flex items-center gap-2 text-sm font-bold"><Sparkle weight="fill" size={18} />{t("Suggestion")}</div>
        <p className="mt-2 font-heading text-4xl font-semibold">{longDate(nextTrip.date)}</p>
        <p className="mt-1">{t("At {{store}} — save about {{amount}}", { store: store.name, amount: nextTrip.savings.toFixed(2) + " €" })}</p>
      </Card>
      <SectionTitle>{t("Why this day")}</SectionTitle>
      <Card className="py-1">{nextTrip.reasons.map((r) => <Row key={r}><Sparkle size={18} className="shrink-0 text-clay" aria-hidden /><span>{t(r)}</span></Row>)}</Card>
      <SectionTitle>{t("Proposed list")}</SectionTitle>
      <Card className="flex flex-wrap gap-2">{nextTrip.items.map((i) => <Chip key={i}>{t(i)}</Chip>)}</Card>
      <div className="mt-5 flex flex-wrap gap-3"><Button onClick={() => toast(t("Trip accepted · added to your calendar"))}>{t("Accept")}</Button><LinkButton to="/lists/sat" variant="secondary">{t("Adjust the list")}</LinkButton><Button variant="ghost" onClick={() => toast(t("Okay, we'll suggest another day"))}>{t("Not this day")}</Button></div>
    </div>
  );
}

/* ───────── Alertes ───────── */
const alertIcon = { expiry: Clock, low: WarningCircle, price: TrendDown, trip: ShoppingCart } as const;
export function Notifications() {
  const { t } = useTranslation();
  const [prefs, setPrefs] = useState({ expiry: true, low: true, price: true, trip: false });
  const [open, setOpen] = useState(false);
  return (
    <div>
      <PageHeader title={t("Alerts")} actions={<Button variant="secondary" onClick={() => setOpen(true)}>{t("Settings")}</Button>} />
      {alerts.length === 0 ? <EmptyState emoji="🔔" title={t("All quiet")} text={t("We'll tell you when something needs attention.")} /> : (
        <Card className="py-1">{alerts.map((a) => { const I = alertIcon[a.kind as keyof typeof alertIcon]; return (
          <Row key={a.id}><span className="grid size-10 place-items-center rounded-galet bg-clay-soft"><I size={20} aria-hidden /></span><span className="flex-1 font-medium">{t(a.text)}</span><span className="text-sm text-ink-2">{t(a.when)}</span></Row>); })}</Card>
      )}
      <Sheet open={open} onClose={() => setOpen(false)} title={t("Alert settings")}>
        {(["expiry", "low", "price", "trip"] as const).map((k) => (
          <Row key={k}><span className="flex-1 font-semibold">{{ expiry: t("Expiring products"), low: t("Low stock"), price: t("Price changes"), trip: t("Next trip reminders") }[k]}</span><Switch label={k} checked={prefs[k]} onChange={(v) => setPrefs({ ...prefs, [k]: v })} /></Row>
        ))}
      </Sheet>
    </div>
  );
}

/* ───────── Intégrations ───────── */
export function Integrations() {
  const { t } = useTranslation();
  const toast = useToast();
  const [on, setOn] = useState({ n8n: true, mcp: false, ics: true });
  const order = ["Open Food Facts", "UPCitemdb", "Manual entry"];
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader back="/settings" title={t("Integrations")} subtitle={t("Everything is free by default. Add more sources when you need them.")} />
      <Card className="py-1">
        {([["n8n", "n8n", t("Webhooks for low stock and upcoming trips")], ["mcp", "MCP server", t("Let your AI assistant read your stock and lists")], ["ics", t("Calendar (ICS)"), t("Subscribe to your shopping trips and meals")]] as const).map(([k, name, d]) => (
          <Row key={k}><Plugs size={22} className="shrink-0 text-clay" aria-hidden /><div className="flex-1"><p className="font-semibold">{name}</p><p className="text-sm text-ink-2">{d}</p></div><Switch label={name} checked={on[k]} onChange={(v) => setOn({ ...on, [k]: v })} /></Row>))}
      </Card>
      <SectionTitle>{t("Product sources (tried in order)")}</SectionTitle>
      <Card className="py-1">{order.map((o, i) => <Row key={o}><span className="tnum w-6 text-ink-2">{i + 1}</span><span className="flex-1 font-semibold">{o}</span><Chip tone="sage">{t("Free")}</Chip></Row>)}</Card>
      <SectionTitle>{t("Webhook")}</SectionTitle>
      <Card className="grid gap-3"><Field label={t("n8n webhook URL")} placeholder="https://n8n.example.com/webhook/…" /><Field label={t("MCP access token")} type="password" defaultValue="••••••••••" /><Button className="w-fit" onClick={() => toast(t("Integration settings saved"))}>{t("Save")}</Button></Card>
    </div>
  );
}
