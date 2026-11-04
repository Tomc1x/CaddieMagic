import { useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Sparkle, CaretRight, Clock, WarningCircle, TrendDown, ShoppingCart, DownloadSimple, Trash, UserPlus, Plugs } from "@phosphor-icons/react";
import { Button, Card, Chip, EmptyState, Field, IconButton, LinkButton, PageHeader, Row, SectionTitle, Segmented, Select, Sheet, Switch, useToast } from "@/components/ui";
import { alerts, members, nextTrip, stores } from "@/data/mock";
import { longDate } from "@/lib/format";
import { setLang } from "@/i18n";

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

/* ───────── Foyer et membres ───────── */
export function Household() {
  const { t } = useTranslation();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader back="/settings" title={t("Household")} subtitle="The Martins" actions={<Button onClick={() => setOpen(true)}><UserPlus size={18} />{t("Invite")}</Button>} />
      <Card className="py-1">{members.map((m) => (
        <Row key={m.id}><span aria-hidden className="grid size-11 place-items-center rounded-galet bg-sage-soft font-heading text-lg font-semibold">{m.name[0]}</span>
          <div className="min-w-0 flex-1"><p className="font-semibold">{m.name} {m.you && <Chip className="ml-1 text-xs">{t("You")}</Chip>}</p><p className="truncate text-sm text-ink-2">{m.email}</p></div>
          {m.you ? <Chip tone="sage">{t("Admin")}</Chip> : <Select label="" aria-label={t("Role")} defaultValue={m.role}><option value="member">{t("Member")}</option><option value="admin">{t("Admin")}</option></Select>}
          {!m.you && <IconButton label={t("Remove member")} onClick={() => toast(t("Member removed"))}><Trash size={20} /></IconButton>}</Row>))}</Card>
      <SectionTitle>{t("Household details")}</SectionTitle>
      <Card className="grid gap-4"><Field label={t("Household name")} defaultValue="The Martins" /><Field label={t("People at the table")} inputMode="numeric" defaultValue="3" /><Button className="w-fit" onClick={() => toast(t("Saved"))}>{t("Save")}</Button></Card>
      <Sheet open={open} onClose={() => setOpen(false)} title={t("Invite a member")}>
        <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); setOpen(false); toast(t("Invitation sent")); }}><Field label={t("Email")} type="email" /><Button type="submit">{t("Send invitation")}</Button></form>
      </Sheet>
    </div>
  );
}

/* ───────── Paramètres ───────── */
export function Settings() {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const [theme, setTheme] = useState<"system" | "light" | "dark">((localStorage.getItem("theme") as "light" | "dark" | null) ?? "system");
  const applyTheme = (v: "system" | "light" | "dark") => { setTheme(v); if (v === "system") { delete document.documentElement.dataset.theme; localStorage.removeItem("theme"); } else { document.documentElement.dataset.theme = v; localStorage.setItem("theme", v); } };
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={t("Settings")} />
      <Card className="grid gap-5">
        <div className="grid gap-2"><span className="font-semibold">{t("Language")}</span><Segmented label={t("Language")} value={i18n.language.startsWith("fr") ? "fr" : "en"} onChange={setLang} options={[{ value: "en", label: "English" }, { value: "fr", label: "Français" }]} /></div>
        <div className="grid gap-2"><span className="font-semibold">{t("Theme")}</span><Segmented label={t("Theme")} value={theme} onChange={applyTheme} options={[{ value: "system", label: t("System") }, { value: "light", label: t("Light") }, { value: "dark", label: t("Dark") }]} /></div>
        <div className="grid grid-cols-2 gap-3"><Select label={t("Currency")}><option>EUR €</option><option>GBP £</option><option>USD $</option></Select><Select label={t("Units")}><option>{t("Metric")}</option><option>{t("Imperial")}</option></Select></div>
        <Select label={t("Preferred route app")}><option>{t("Ask the system")}</option><option>Waze</option><option>Google Maps</option><option>Apple Plans</option></Select>
      </Card>
      <SectionTitle>{t("Your household")}</SectionTitle>
      <Card className="py-1">
        {[["/settings/household", t("Household and members")], ["/settings/utensils", t("Utensils")], ["/settings/habits", t("Household habits")], ["/settings/integrations", t("Integrations")], ["/notifications", t("Alerts")]].map(([to, label]) => <Row key={to} to={to}><span className="flex-1 font-semibold">{label}</span><CaretRight size={18} className="text-ink-2" /></Row>)}
      </Card>
      <div className="mt-5 flex flex-wrap gap-3"><Button variant="secondary" onClick={() => toast(t("Export started"))}><DownloadSimple size={18} />{t("Export my data")}</Button><Link to="/login" className="inline-flex min-h-12 items-center px-4 font-semibold text-up underline">{t("Sign out")}</Link></div>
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
