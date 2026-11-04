import { useEffect, useState, type FormEvent } from "react";
import { Navigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Plus } from "@phosphor-icons/react";
import { Button, Card, Field, Skeleton, cx } from "@/components/ui";
import { CopyLink } from "@/components/CopyLink";
import { Logo } from "@/layout/Shell";
import { useErrorText } from "@/lib/errors";
import { useAuth } from "@/lib/auth";
import { completeOnboarding, createInvitation, householdKey, inviteLink, saveHousehold, useHousehold, type InvitationCreated } from "@/lib/household";

const isEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());

export function Onboarding() {
  const { t } = useTranslation();
  const { user, setUser } = useAuth();
  const qc = useQueryClient();
  const household = useHousehold();
  const msg = useErrorText();

  const [step, setStep] = useState(0);
  const [name, setName] = useState("");
  const [people, setPeople] = useState(1);
  const [nameError, setNameError] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  const [email, setEmail] = useState("");
  const [emailError, setEmailError] = useState("");
  const [invites, setInvites] = useState<InvitationCreated[]>([]);

  // Préremplit avec les valeurs actuelles du foyer (une seule fois, à l'arrivée des données).
  const loaded = household.data;
  useEffect(() => {
    if (loaded) {
      setName(loaded.name);
      setPeople(loaded.people_count);
    }
  }, [loaded?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Réservé à l'admin tant que le foyer n'est pas configuré.
  if (!user || user.role !== "admin" || user.household_onboarded) return <Navigate to="/" replace />;

  const steps = [t("Household"), t("Invite")];

  async function next(e: FormEvent) {
    e.preventDefault();
    if (pending) return;
    setError("");
    if (!name.trim()) return setNameError(t("A name is required"));
    setNameError("");
    setPending(true);
    try {
      await saveHousehold({ name: name.trim(), people_count: people });
      await qc.invalidateQueries({ queryKey: householdKey });
      setStep(1);
    } catch (err) {
      setError(msg(err));
    } finally {
      setPending(false);
    }
  }

  async function addInvite(e: FormEvent) {
    e.preventDefault();
    if (pending) return;
    setError("");
    if (!isEmail(email)) return setEmailError(t("Enter a valid email address"));
    setEmailError("");
    setPending(true);
    try {
      const inv = await createInvitation(email.trim());
      setInvites((l) => [...l, inv]);
      setEmail("");
    } catch (err) {
      setError(msg(err));
    } finally {
      setPending(false);
    }
  }

  async function finish() {
    if (pending) return;
    setError("");
    setPending(true);
    try {
      await completeOnboarding();
      setUser({ ...user!, household_onboarded: true }); // la garde de route ouvre l'application
    } catch (err) {
      setError(msg(err));
      setPending(false);
    }
  }

  const Alert = error ? <p role="alert" className="rounded-field bg-clay-soft p-3 text-sm font-semibold text-up">{error}</p> : null;

  return (
    <div className="mx-auto grid max-w-lg gap-6 py-4">
      <Logo />
      <ol className="flex gap-2" aria-label={t("Progress")}>
        {steps.map((s, i) => (
          <li key={s} aria-current={i === step ? "step" : undefined} className={cx("h-1.5 flex-1 rounded-full transition", i <= step ? "bg-clay" : "bg-line")}>
            <span className="sr-only">{s}</span>
          </li>
        ))}
      </ol>
      <p className="text-sm font-semibold text-ink-2">{t("Step {{n}} of {{total}}", { n: step + 1, total: steps.length })}</p>

      {step === 0 && (
        <form className="grid gap-4" onSubmit={next} noValidate>
          <h1 className="text-3xl">{t("Tell us about your household")}</h1>
          {Alert}
          {household.isPending ? (
            <div role="status" aria-label={t("Loading")} className="grid gap-3"><Skeleton /><Skeleton className="w-2/3" /></div>
          ) : (
            <>
              <Field label={t("Household name")} value={name} onChange={(e) => setName(e.target.value)} error={nameError} />
              <div className="grid gap-2">
                <span className="text-sm font-semibold">{t("How many people?")}</span>
                <div className="flex items-center gap-4">
                  <Button variant="secondary" aria-label={t("Fewer")} onClick={() => setPeople((p) => Math.max(1, p - 1))}>−</Button>
                  <span className="tnum font-heading text-3xl" aria-live="polite">{people}</span>
                  <Button variant="secondary" aria-label={t("More")} onClick={() => setPeople((p) => Math.min(20, p + 1))}>+</Button>
                </div>
              </div>
            </>
          )}
          <div className="flex justify-end"><Button type="submit" disabled={pending || household.isPending}>{t("Continue")}</Button></div>
        </form>
      )}

      {step === 1 && (
        <div className="grid gap-4">
          <h1 className="text-3xl">{t("Invite your household")}</h1>
          <p className="text-ink-2">{t("They'll share lists, stock and planning with you. You'll get a link to send them.")}</p>
          {Alert}
          <form className="flex items-start gap-2" onSubmit={addInvite} noValidate>
            <div className="min-w-0 flex-1"><Field label={t("Email")} type="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} error={emailError} /></div>
            <Button type="submit" aria-label={t("Add")} disabled={pending} className="mt-[1.65rem]"><Plus size={20} /></Button>
          </form>
          {invites.map((inv) => (
            <Card key={inv.id} className="grid gap-2">
              <p className="font-semibold">{inv.email}</p>
              <p className="text-sm text-ink-2">{t("Send them this link — it's shown only once.")}</p>
              <CopyLink value={inviteLink(inv.token)} />
            </Card>
          ))}
          <div className="flex justify-between gap-3">
            <Button variant="ghost" onClick={() => { setError(""); setStep(0); }}>{t("Back")}</Button>
            <Button onClick={finish} disabled={pending}>{invites.length ? t("Finish") : t("Skip for now")}</Button>
          </div>
        </div>
      )}
    </div>
  );
}
