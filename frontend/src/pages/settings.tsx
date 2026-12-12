import { useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Bell, Clock, Plugs, Receipt, ShoppingCart, Sparkle, TrendDown, TrendUp, WarningCircle } from "@phosphor-icons/react";
import { CopyLink } from "@/components/CopyLink";
import { Button, Card, Chip, EmptyState, Field, PageHeader, Row, SectionTitle, Sheet, Skeleton, Switch, useToast } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { acceptTrip, alertsKey, integrationsKey, newApiToken, saveAlertPrefs, saveIntegrations, tripAdvice, tripKey, useAlertPrefs, useAlerts, useIntegrations, useTrip, type Alert, type AlertPrefs, type Integrations as IntegrationData, type TripReason } from "@/lib/assistant";
import { useErrorText } from "@/lib/errors";
import { disablePush, enablePush, pushState, type PushState } from "@/lib/push";
import { longDate, money, shortDate } from "@/lib/format";
import { listsKey } from "@/lib/shopping";

const AlertBox = ({ text }: { text: string }) => <p role="alert" className="rounded-field bg-clay-soft p-3 text-sm font-semibold text-up">{text}</p>;
const LONG_DAYS: Record<string, string> = { Mon: "Monday", Tue: "Tuesday", Wed: "Wednesday", Thu: "Thursday", Fri: "Friday", Sat: "Saturday", Sun: "Sunday" };

/* ───────── Prochaines courses suggérées ───────── */
function useReasonText() {
  const { t } = useTranslation();
  return (r: TripReason) => {
    switch (r.code) {
      case "habit": return t("{{day}} is your usual shopping day", { day: t(LONG_DAYS[r.day ?? ""] ?? "") });
      case "low": return r.n === 1 ? t("1 product is running low") : t("{{n}} products are running low", { n: r.n });
      case "planner": return r.n === 1 ? t("1 ingredient needed for your planned meals") : t("{{n}} ingredients needed for your planned meals", { n: r.n });
      case "runout": return t("{{name}} will run out in about {{days}} days", { name: r.name, days: r.days });
      case "cheapest": return t("{{store}} is the cheapest for this list", { store: r.store });
    }
  };
}

export function NextTrip() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const qc = useQueryClient();
  const errorText = useErrorText();
  const reasonText = useReasonText();
  const [after, setAfter] = useState<string | undefined>();
  const trip = useTrip(after);
  const [error, setError] = useState("");
  const [advice, setAdvice] = useState("");
  const [pending, setPending] = useState(false);
  const header = <PageHeader title={t("Next trip")} subtitle={t("Suggested from your stock, planner and prices.")} />;

  if (trip.isPending) return <div className="mx-auto max-w-2xl">{header}<div role="status" aria-label={t("Loading")}><Skeleton className="h-40" /></div></div>;
  if (trip.isError) return <div className="mx-auto max-w-2xl">{header}<div role="alert" className="grid justify-items-start gap-3 rounded-card bg-clay-soft p-4"><p className="font-semibold">{t("We couldn't prepare a suggestion")}</p><Button onClick={() => void trip.refetch()}>{t("Try again")}</Button></div></div>;
  const s = trip.data;
  if (!s.date) return <div className="mx-auto max-w-2xl">{header}<EmptyState emoji="🧺" title={t("Nothing to buy for now")} text={t("We'll suggest a trip when your stock runs low or your planned meals need ingredients.")} /></div>;

  async function accept() {
    setError("");
    setPending(true);
    try {
      const { list_id } = await acceptTrip({ name: t("Next trip"), after: after ?? null });
      await Promise.all([qc.invalidateQueries({ queryKey: listsKey }), qc.invalidateQueries({ queryKey: tripKey }), qc.invalidateQueries({ queryKey: alertsKey })]);
      nav(`/lists/${list_id}`);
    } catch (e) {
      setError(errorText(e));
      setPending(false);
    }
  }
  async function ask() {
    setError("");
    try {
      setAdvice((await tripAdvice()).text);
    } catch (e) {
      setError(errorText(e));
    }
  }

  return (
    <div className="mx-auto max-w-2xl">
      {header}
      {error && <div className="mb-3"><AlertBox text={error} /></div>}
      <Card className="border-transparent bg-saffron text-on-saffron">
        <div className="flex items-center gap-2 text-sm font-bold"><Sparkle weight="fill" size={18} aria-hidden />{t("Suggestion")}</div>
        <p className="mt-2 font-heading text-4xl font-semibold">{longDate(s.date)}</p>
        {s.store_name && s.total !== null && <p className="mt-1">{s.saving ? t("At {{store}} — about {{total}}, {{saving}} less than the next store", { store: s.store_name, total: money(s.total), saving: money(s.saving) }) : t("At {{store}} — about {{total}}", { store: s.store_name, total: money(s.total) })}</p>}
      </Card>
      <SectionTitle>{t("Why this day")}</SectionTitle>
      <Card className="py-1">{s.reasons.filter((r) => r.code !== "cheapest" || !s.saving).map((r) => <Row key={r.code}><Sparkle size={18} className="shrink-0 text-clay" aria-hidden /><span className="min-w-0">{reasonText(r)}</span></Row>)}</Card>
      {advice && <Card className="mt-3"><p>{advice}</p></Card>}
      <SectionTitle>{t("Proposed list")}</SectionTitle>
      <Card className="flex flex-wrap gap-2">{s.items.map((i) => <Chip key={i.name}>{i.quantity > 1 ? `${i.name} × ${i.quantity}` : i.name}</Chip>)}</Card>
      <div className="mt-5 flex flex-wrap gap-3">
        <Button disabled={pending} onClick={() => void accept()}>{t("Accept")}</Button>
        <Button variant="ghost" onClick={() => setAfter(s.date!)}>{t("Not this day")}</Button>
        {s.advice_available && <Button variant="secondary" onClick={() => void ask()}>{t("Ask the assistant")}</Button>}
      </div>
    </div>
  );
}

/* ───────── Alertes ───────── */
const alertIcon = { expired: Clock, expiring: Clock, low: WarningCircle, trip: ShoppingCart, receipt: Receipt } as const;

function useAlertText() {
  const { t } = useTranslation();
  return (a: Alert) => {
    const date = a.date ? shortDate(a.date) : "";
    switch (a.kind) {
      case "expired": return t("{{name}} has expired", { name: a.name });
      case "expiring": return t("{{name}} expires on {{date}}", { name: a.name, date });
      case "low": return t("{{name}} is running low", { name: a.name });
      case "price": return (a.pct ?? 0) > 0 ? t("{{name}} went up {{pct}}% at {{store}}", { name: a.name, pct: a.pct, store: a.store }) : t("{{name}} went down {{pct}}% at {{store}}", { name: a.name, pct: Math.abs(a.pct ?? 0), store: a.store });
      case "trip": return t("Shopping planned on {{date}}", { date });
      case "receipt": return t("A receipt is waiting to be checked");
    }
  };
}

export function Notifications() {
  const { t } = useTranslation();
  const alerts = useAlerts();
  const text = useAlertText();
  const [open, setOpen] = useState(false);
  return (
    <div>
      <PageHeader title={t("Alerts")} actions={<Button variant="secondary" onClick={() => setOpen(true)}>{t("Settings")}</Button>} />
      {alerts.isPending ? <div role="status" aria-label={t("Loading")}><Skeleton className="h-32" /></div> : alerts.isError ? (
        <div role="alert" className="grid justify-items-start gap-3 rounded-card bg-clay-soft p-4"><p className="font-semibold">{t("We couldn't load your alerts")}</p><Button onClick={() => void alerts.refetch()}>{t("Try again")}</Button></div>
      ) : alerts.data.length === 0 ? <EmptyState emoji="🔔" title={t("All quiet")} text={t("We'll tell you when something needs attention.")} /> : (
        <Card className="py-1">{alerts.data.map((a, i) => {
          const Icon = a.kind === "price" ? ((a.pct ?? 0) > 0 ? TrendUp : TrendDown) : alertIcon[a.kind];
          return <Row key={`${a.kind}-${a.link}-${i}`} to={a.link}><span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-galet bg-clay-soft"><Icon size={20} /></span><span className="min-w-0 flex-1 font-medium">{text(a)}</span></Row>;
        })}</Card>
      )}
      <Sheet open={open} onClose={() => setOpen(false)} title={t("Alert settings")}><AlertSettings /></Sheet>
    </div>
  );
}

function AlertSettings() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const errorText = useErrorText();
  const prefs = useAlertPrefs();
  const [error, setError] = useState("");
  if (!prefs.data) return <Skeleton className="h-32" />;
  const current = prefs.data;
  const labels: Record<keyof AlertPrefs, string> = { expiry: t("Expiring products"), low: t("Low stock"), price: t("Price changes"), trip: t("Next trip reminders") };
  async function toggle(key: keyof AlertPrefs, value: boolean) {
    setError("");
    try {
      await saveAlertPrefs({ ...current, [key]: value });
      await qc.invalidateQueries({ queryKey: alertsKey });
    } catch (e) {
      setError(errorText(e));
    }
  }
  return (
    <div className="grid gap-2">
      {error && <AlertBox text={error} />}
      {(Object.keys(labels) as (keyof AlertPrefs)[]).map((k) => <Row key={k}><span className="flex-1 font-semibold">{labels[k]}</span><Switch label={labels[k]} checked={current[k]} onChange={(v) => void toggle(k, v)} /></Row>)}
      <DeviceNotifications />
    </div>
  );
}

/** Recevoir les alertes sur ce téléphone ou cet ordinateur, même application fermée. */
function DeviceNotifications() {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const [state, setState] = useState<PushState | "loading">("loading");
  const [error, setError] = useState("");
  useEffect(() => {
    pushState().then(setState).catch(() => setState("unavailable"));
  }, []);
  async function change(on: boolean) {
    setError("");
    try {
      setState(on ? await enablePush() : await disablePush());
    } catch (e) {
      setError(errorText(e));
    }
  }
  if (state === "loading") return null;
  const note: Partial<Record<PushState, string>> = {
    unsupported: t("This browser can't receive notifications. Alerts stay in the app."),
    unavailable: t("Notifications aren't enabled on this server. Alerts stay in the app."),
    denied: t("Notifications are blocked for this site: allow them in your browser settings."),
  };
  return (
    <>
      {error && <AlertBox text={error} />}
      {state === "on" || state === "off" ? (
        <Row><span className="flex-1 font-semibold">{t("Notifications on this device")}</span><Switch label={t("Notifications on this device")} checked={state === "on"} onChange={(v) => void change(v)} /></Row>
      ) : (
        <p className="text-sm text-ink-2">{note[state]}</p>
      )}
    </>
  );
}

/* ───────── Intégrations ───────── */
const SOURCE_NAMES: Record<string, string> = { openfoodfacts: "Open Food Facts", openproductsfacts: "Open Products Facts", upcitemdb: "UPCitemdb", themealdb: "TheMealDB" };

export function Integrations() {
  const { t } = useTranslation();
  const data = useIntegrations();
  const header = <PageHeader back="/settings" title={t("Integrations")} subtitle={t("Everything is free by default. Add more sources when you need them.")} />;
  if (data.isPending) return <div className="mx-auto max-w-2xl">{header}<div role="status" aria-label={t("Loading")}><Skeleton className="h-40" /></div></div>;
  if (data.isError) {
    const forbidden = data.error instanceof ApiError && data.error.status === 403;
    return <div className="mx-auto max-w-2xl">{header}{forbidden ? <EmptyState emoji="🔌" title={t("Only an admin can change integrations")} text={t("Ask the admin of your household.")} /> : <div role="alert" className="grid justify-items-start gap-3 rounded-card bg-clay-soft p-4"><p className="font-semibold">{t("We couldn't load your integrations")}</p><Button onClick={() => void data.refetch()}>{t("Try again")}</Button></div>}</div>;
  }
  return <div className="mx-auto max-w-2xl">{header}<IntegrationsForm key={String(data.dataUpdatedAt === 0)} data={data.data} /></div>;
}

function IntegrationsForm({ data }: { data: IntegrationData }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const toast = useToast();
  const errorText = useErrorText();
  const [url, setUrl] = useState(data.n8n_url);
  const [token, setToken] = useState("");
  const [error, setError] = useState("");
  const base = { n8n_enabled: data.n8n_enabled, n8n_url: url.trim(), mcp_enabled: data.mcp_enabled, ics_enabled: data.ics_enabled };

  async function save(patch: Partial<typeof base>, confirm = false) {
    setError("");
    try {
      qc.setQueryData(integrationsKey, await saveIntegrations({ ...base, ...patch }));
      if (confirm) toast(t("Integration settings saved"));
    } catch (e) {
      setError(errorText(e));
    }
  }
  async function create() {
    setError("");
    try {
      setToken((await newApiToken()).token);
      await qc.invalidateQueries({ queryKey: integrationsKey });
    } catch (e) {
      setError(errorText(e));
    }
  }
  function submit(e: FormEvent) {
    e.preventDefault();
    void save({}, true);
  }
  const rows = [
    ["n8n_enabled", "n8n", t("Webhooks for low stock and upcoming trips")],
    ["mcp_enabled", t("MCP server"), t("Let your AI assistant read your stock and lists")],
    ["ics_enabled", t("Calendar (ICS)"), t("Subscribe to your shopping trips and meals")],
  ] as const;

  return (
    <div className="grid gap-1">
      {error && <AlertBox text={error} />}
      <Card className="py-1">
        {rows.map(([key, name, description]) => <Row key={key}><Plugs size={22} className="shrink-0 text-clay" aria-hidden /><div className="min-w-0 flex-1"><p className="font-semibold">{name}</p><p className="text-sm text-ink-2">{description}</p></div><Switch label={name} checked={data[key]} onChange={(v) => void save({ [key]: v })} /></Row>)}
      </Card>
      {data.ics_url && <Card className="mt-3 grid gap-2"><p className="font-semibold">{t("Your private calendar address")}</p><CopyLink value={`${location.origin}${data.ics_url}`} /></Card>}
      <SectionTitle>{t("Access token")}</SectionTitle>
      <Card className="grid gap-3">
        <p className="text-sm text-ink-2">{t("For n8n and your MCP assistant, sent as “Authorization: Bearer …”. The MCP address is /api/mcp.")}</p>
        {token ? <><CopyLink value={token} /><p className="text-sm font-semibold">{t("Copy it now: it won't be shown again.")}</p></> : <Button variant="secondary" className="w-fit" onClick={() => void create()}>{data.has_token ? t("Replace the token") : t("Create a token")}</Button>}
      </Card>
      <SectionTitle>{t("Webhook")}</SectionTitle>
      <Card><form className="grid gap-3" onSubmit={submit} noValidate><Field label={t("n8n webhook URL")} type="url" placeholder="https://n8n.example.com/webhook/…" value={url} onChange={(e) => setUrl(e.target.value)} /><Button type="submit" className="w-fit">{t("Save")}</Button></form></Card>
      <SectionTitle>{t("Product sources (tried in order)")}</SectionTitle>
      <Card className="py-1">{data.product_sources.map((o, i) => <Row key={o}><span className="tnum w-6 text-ink-2">{i + 1}</span><span className="flex-1 font-semibold">{SOURCE_NAMES[o] ?? o}</span><Chip tone="sage">{t("Free")}</Chip></Row>)}</Card>
      <SectionTitle>{t("Recipe sources")}</SectionTitle>
      <Card className="py-1">{data.recipe_sources.map((o) => <Row key={o}><span className="flex-1 font-semibold">{SOURCE_NAMES[o] ?? o}</span><Chip tone="sage">{t("Free")}</Chip></Row>)}</Card>
      <p className="mt-3 text-sm text-ink-2">{t("Contains data from Open Food Facts, available under the Open Database License.")} <a className="tap font-semibold text-clay" href="https://world.openfoodfacts.org">Open Food Facts</a> · <a className="tap font-semibold text-clay" href="https://opendatacommons.org/licenses/odbl/1-0/">ODbL</a></p>
      <p className="mt-3 flex items-center gap-2 text-sm text-ink-2"><Bell size={16} aria-hidden />{data.llm ? t("Language model: {{name}}", { name: data.llm }) : t("No language model: everything works without one.")}</p>
    </div>
  );
}
