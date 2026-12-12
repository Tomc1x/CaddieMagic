import { useState, type FormEvent } from "react";
import { Navigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Crosshair, MapPin, Plus } from "@phosphor-icons/react";
import { Button, Card, Checkbox, Chip, Field, Skeleton, cx } from "@/components/ui";
import { CopyLink } from "@/components/CopyLink";
import { Logo } from "@/layout/Shell";
import { useErrorText } from "@/lib/errors";
import { useAuth } from "@/lib/auth";
import { completeOnboarding, createInvitation, householdKey, inviteLink, saveHousehold, useHousehold, type InvitationCreated } from "@/lib/household";
import { createStore, followStore, storesKey, useStoreDirectory, useStores, type Store } from "@/lib/catalog";
import { getPosition, type GeoFailure, type Position } from "@/lib/geo";
import { setUtensil, useUtensils, utensilsKey } from "@/lib/recipes";

const isEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());

export function Onboarding() {
  const { t } = useTranslation();
  const { user, setUser } = useAuth();
  const qc = useQueryClient();
  const household = useHousehold();
  const msg = useErrorText();

  const [step, setStep] = useState(0);
  // Valeurs saisies ; tant que rien n'est saisi, on affiche celles du foyer (pas d'effet : aucun clignotement).
  const [typedName, setName] = useState<string | null>(null);
  const [typedPeople, setPeople] = useState<number | null>(null);
  const [nameError, setNameError] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  const [email, setEmail] = useState("");
  const [emailError, setEmailError] = useState("");
  const [invites, setInvites] = useState<InvitationCreated[]>([]);

  const name = typedName ?? household.data?.name ?? "";
  const people = typedPeople ?? household.data?.people_count ?? 1;

  // Réservé à l'admin tant que le foyer n'est pas configuré.
  if (!user || user.role !== "admin" || user.household_onboarded) return <Navigate to="/" replace />;

  const steps = [t("Household"), t("Utensils"), t("First store"), t("Invite")];
  const INVITE = steps.length - 1;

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
                  <Button variant="secondary" aria-label={t("Fewer")} onClick={() => setPeople(Math.max(1, people - 1))}>−</Button>
                  <span className="tnum font-heading text-3xl" aria-live="polite">{people}</span>
                  <Button variant="secondary" aria-label={t("More")} onClick={() => setPeople(Math.min(20, people + 1))}>+</Button>
                </div>
              </div>
            </>
          )}
          <div className="flex justify-end"><Button type="submit" disabled={pending || household.isPending}>{t("Continue")}</Button></div>
        </form>
      )}

      {step === 1 && <UtensilsStep onBack={() => setStep(0)} onNext={() => setStep(2)} />}

      {step === 2 && <StoreStep onBack={() => setStep(1)} onNext={() => setStep(INVITE)} />}

      {step === INVITE && (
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
            <Button variant="ghost" onClick={() => { setError(""); setStep(2); }}>{t("Back")}</Button>
            <Button onClick={finish} disabled={pending}>{invites.length ? t("Finish") : t("Skip for now")}</Button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ───────── Étape : ustensiles du foyer (les recettes qui en demandent d'autres ne seront pas proposées) ───────── */
function UtensilsStep({ onBack, onNext }: { onBack: () => void; onNext: () => void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const msg = useErrorText();
  const utensils = useUtensils();
  const [error, setError] = useState("");

  async function toggle(id: number, owned: boolean) {
    setError("");
    try {
      await setUtensil(id, owned);
      await qc.invalidateQueries({ queryKey: utensilsKey });
    } catch (e) {
      setError(msg(e));
    }
  }

  return (
    <div className="grid gap-4">
      <h1 className="text-3xl">{t("What's in your kitchen?")}</h1>
      <p className="text-ink-2">{t("Recipes that need something you don't have won't be suggested. You can change this later in Settings.")}</p>
      {error && <p role="alert" className="rounded-field bg-clay-soft p-3 text-sm font-semibold text-up">{error}</p>}
      {utensils.isPending ? (
        <div role="status" aria-label={t("Loading")} className="grid gap-3"><Skeleton /><Skeleton className="w-2/3" /></div>
      ) : (
        <Card className="grid gap-1 sm:grid-cols-2">
          {(utensils.data ?? []).map((u) => (
            <div key={u.id} className="flex items-center gap-2">
              <Checkbox checked={u.owned} onChange={(v) => void toggle(u.id, v)} label={t(u.name)} />
              <span aria-hidden>{t(u.name)}</span>
            </div>
          ))}
        </Card>
      )}
      <div className="flex justify-between gap-3">
        <Button variant="ghost" onClick={onBack}>{t("Back")}</Button>
        <Button onClick={onNext}>{t("Continue")}</Button>
      </div>
    </div>
  );
}

/* ───────── Étape : premier magasin — d'abord ceux déjà connus près d'ici, sinon on le crée ───────── */
function StoreStep({ onBack, onNext }: { onBack: () => void; onNext: () => void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const msg = useErrorText();
  const mine = useStores();
  const [position, setPosition] = useState<Position | null>(null);
  const [geoNote, setGeoNote] = useState("");
  const nearby = useStoreDirectory("", !!position, position);
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [nameError, setNameError] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function locate() {
    setGeoNote("");
    try {
      setPosition(await getPosition());
    } catch (f) {
      const failure = f as GeoFailure;
      setGeoNote(failure === "denied" ? t("Location access was denied. You can enter the address by hand.") : t("We couldn't get your position. Try again, or enter the address by hand."));
    }
  }

  async function run(action: () => Promise<unknown>) {
    if (pending) return;
    setError("");
    setPending(true);
    try {
      await action();
      await qc.invalidateQueries({ queryKey: storesKey });
    } catch (e) {
      setError(msg(e));
    } finally {
      setPending(false);
    }
  }

  const follow = (s: Store) => void run(() => followStore(s.id));
  const create = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setNameError(t("A name is required"));
    setNameError("");
    void run(async () => {
      await createStore({ name: name.trim(), address: address.trim(), latitude: position?.latitude ?? null, longitude: position?.longitude ?? null, favorite: true, default_aisles: true });
      setName("");
      setAddress("");
    });
  };

  const added = mine.data ?? [];
  const suggestions = (nearby.data ?? []).slice(0, 5);

  return (
    <div className="grid gap-4">
      <h1 className="text-3xl">{t("Where do you shop?")}</h1>
      <p className="text-ink-2">{t("Your stores let you compare prices and sort lists by aisle.")}</p>
      {error && <p role="alert" className="rounded-field bg-clay-soft p-3 text-sm font-semibold text-up">{error}</p>}
      {added.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label={t("Your stores")}>
          {added.map((s) => <li key={s.id}><Chip tone="sage">{s.name}</Chip></li>)}
        </ul>
      )}
      <Button variant="secondary" onClick={() => void locate()}><Crosshair size={20} aria-hidden />{t("Find stores near me")}</Button>
      {geoNote && <p role="status" className="text-sm text-ink-2">{geoNote}</p>}
      {position && nearby.isPending && <div role="status" aria-label={t("Loading")}><Skeleton className="h-12" /></div>}
      {position && suggestions.length > 0 && (
        <Card className="py-1">
          <ul>
            {suggestions.map((s) => (
              <li key={s.id} className="flex items-center gap-3 border-b border-dashed border-line py-2 last:border-0">
                <div className="min-w-0 flex-1"><p className="truncate font-semibold">{s.name}</p>{s.address && <p className="truncate text-sm text-ink-2">{s.address}</p>}</div>
                {s.distance_km !== null && <Chip><MapPin size={14} aria-hidden />{s.distance_km} km</Chip>}
                <Button variant="secondary" disabled={pending} onClick={() => follow(s)}><Plus size={18} aria-hidden />{t("Add")}</Button>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <form className="grid gap-3" onSubmit={create} noValidate>
        <Field label={t("Store name")} value={name} onChange={(e) => setName(e.target.value)} error={nameError} />
        <Field label={t("Address")} value={address} onChange={(e) => setAddress(e.target.value)} hint={position ? t("Your position will be saved with the store.") : undefined} />
        <Button type="submit" variant="secondary" disabled={pending}><Plus size={18} aria-hidden />{t("Add this store")}</Button>
      </form>
      <div className="flex justify-between gap-3">
        <Button variant="ghost" onClick={onBack}>{t("Back")}</Button>
        <Button onClick={onNext}>{added.length ? t("Continue") : t("Skip for now")}</Button>
      </div>
    </div>
  );
}
