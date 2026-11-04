import { useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Check, MapPin, Plus, X } from "@phosphor-icons/react";
import { Button, Card, Chip, Field, Segmented, cx } from "@/components/ui";
import { Logo } from "@/layout/Shell";
import { setLang } from "@/i18n";
import { utensilList } from "@/data/mock";

function AuthFrame({ title, subtitle, children, footer }: { title: string; subtitle: string; children: ReactNode; footer: ReactNode }) {
  const { i18n } = useTranslation();
  return (
    <div className="mx-auto grid min-h-[90dvh] max-w-md content-center gap-6 py-6">
      <div className="flex items-center justify-between">
        <Logo />
        <Segmented label="Language" value={i18n.language.startsWith("fr") ? "fr" : "en"} onChange={setLang} options={[{ value: "en", label: "EN" }, { value: "fr", label: "FR" }]} />
      </div>
      <div><h1 className="text-4xl">{title}</h1><p className="mt-2 text-ink-2">{subtitle}</p></div>
      <Card className="grid gap-4 p-5">{children}</Card>
      <p className="text-center text-ink-2">{footer}</p>
    </div>
  );
}

export function Login() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const [err, setErr] = useState("");
  return (
    <AuthFrame title={t("Welcome back")} subtitle={t("Your household's shopping, all in one place.")}
      footer={<>{t("New here?")} <Link className="font-semibold text-clay underline" to="/signup">{t("Create an account")}</Link></>}>
      <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); if (!String(f.get("email")).includes("@")) return setErr(t("Enter a valid email address")); nav("/"); }}>
        <Field label={t("Email")} name="email" type="email" autoComplete="email" error={err} />
        <Field label={t("Password")} name="password" type="password" autoComplete="current-password" />
        <Button type="submit">{t("Sign in")}</Button>
        <Link to="/login" className="tap justify-center text-sm font-semibold text-clay underline">{t("Forgot your password?")}</Link>
      </form>
    </AuthFrame>
  );
}

export function Signup() {
  const { t } = useTranslation();
  const nav = useNavigate();
  return (
    <AuthFrame title={t("Create your account")} subtitle={t("Set up your household in a couple of minutes.")}
      footer={<>{t("Already have an account?")} <Link className="font-semibold text-clay underline" to="/login">{t("Sign in")}</Link></>}>
      <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); nav("/onboarding"); }}>
        <Field label={t("Your name")} autoComplete="name" />
        <Field label={t("Email")} type="email" autoComplete="email" />
        <Field label={t("Password")} type="password" autoComplete="new-password" hint={t("At least 8 characters")} />
        <Button type="submit">{t("Continue")}</Button>
      </form>
    </AuthFrame>
  );
}

export function Onboarding() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const [step, setStep] = useState(0);
  const [people, setPeople] = useState(3);
  const [tools, setTools] = useState<string[]>(["Large pot", "Pan", "Oven"]);
  const [emails, setEmails] = useState<string[]>([]);
  const [draft, setDraft] = useState("");
  const steps = [t("Household"), t("Utensils"), t("First store"), t("Invite")];
  const last = step === steps.length - 1;
  return (
    <div className="mx-auto grid max-w-lg gap-6 py-4">
      <Logo />
      <ol className="flex gap-2" aria-label={t("Progress")}>
        {steps.map((s, i) => (
          <li key={s} aria-current={i === step ? "step" : undefined} className={cx("h-1.5 flex-1 rounded-full transition", i <= step ? "bg-clay" : "bg-line")}><span className="sr-only">{s}</span></li>
        ))}
      </ol>
      <p className="text-sm font-semibold text-ink-2">{t("Step {{n}} of {{total}}", { n: step + 1, total: steps.length })}</p>

      {step === 0 && (
        <div className="grid gap-4"><h1 className="text-3xl">{t("Tell us about your household")}</h1>
          <Field label={t("Household name")} defaultValue="The Martins" />
          <div className="grid gap-2"><span className="text-sm font-semibold">{t("How many people?")}</span>
            <div className="flex items-center gap-4">
              <Button variant="secondary" aria-label={t("Fewer")} onClick={() => setPeople(Math.max(1, people - 1))}>−</Button>
              <span className="tnum font-heading text-3xl">{people}</span>
              <Button variant="secondary" aria-label={t("More")} onClick={() => setPeople(people + 1)}>+</Button>
            </div></div></div>
      )}

      {step === 1 && (
        <div className="grid gap-4"><h1 className="text-3xl">{t("What's in your kitchen?")}</h1><p className="text-ink-2">{t("We'll only suggest recipes you can actually cook.")}</p>
          <div className="flex flex-wrap gap-2">
            {utensilList.map((u) => {
              const on = tools.includes(u);
              return (
                <button key={u} aria-pressed={on} onClick={() => setTools(on ? tools.filter((x) => x !== u) : [...tools, u])}
                  className={cx("inline-flex min-h-11 items-center gap-1.5 rounded-full border-2 px-4 font-semibold transition active:scale-95", on ? "border-sage bg-sage-soft text-sage" : "border-line bg-surface")}>
                  {on && <Check size={16} weight="bold" />}{t(u)}
                </button>
              );
            })}
          </div></div>
      )}

      {step === 2 && (
        <div className="grid gap-4"><h1 className="text-3xl">{t("Where do you shop?")}</h1><p className="text-ink-2">{t("Add your usual store to sort lists by aisle and compare prices.")}</p>
          <Button variant="secondary"><MapPin size={20} aria-hidden /> {t("Use my location")}</Button>
          <p className="text-center text-sm text-ink-2">{t("or enter it manually")}</p>
          <Field label={t("Store name")} defaultValue="Marché du Centre" /><Field label={t("Address")} defaultValue="12 place de la Mairie, Lyon" /></div>
      )}

      {step === 3 && (
        <div className="grid gap-4"><h1 className="text-3xl">{t("Invite your household")}</h1><p className="text-ink-2">{t("They'll share lists, stock and planning with you.")}</p>
          <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); if (draft.includes("@")) { setEmails([...emails, draft]); setDraft(""); } }}>
            <div className="flex-1"><Field label={t("Email")} type="email" value={draft} onChange={(e) => setDraft(e.target.value)} /></div>
            <Button type="submit" aria-label={t("Add")}><Plus size={20} /></Button>
          </form>
          <div className="flex flex-wrap gap-2">{emails.map((m) => <Chip key={m} tone="clay">{m}<button aria-label={t("Remove")} onClick={() => setEmails(emails.filter((x) => x !== m))}><X size={14} /></button></Chip>)}</div></div>
      )}

      <div className="flex justify-between gap-3">
        <Button variant="ghost" disabled={step === 0} onClick={() => setStep(step - 1)}>{t("Back")}</Button>
        <Button onClick={() => (last ? nav("/") : setStep(step + 1))}>{last ? t("Finish") : t("Continue")}</Button>
      </div>
    </div>
  );
}
