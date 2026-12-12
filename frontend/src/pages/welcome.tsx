import { useEffect, useRef, useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { HourglassMedium, HouseLine, UsersThree } from "@phosphor-icons/react";
import { Button, Field, Segmented, Skeleton } from "@/components/ui";
import { AuthFrame, FormError } from "@/pages/auth-forms";
import { useAuth, type AuthUser } from "@/lib/auth";
import { api } from "@/lib/api";
import { useErrorText } from "@/lib/errors";
import { cancelJoin, createHousehold, myJoinRequestKey, requestJoin, useMyJoinRequest } from "@/lib/household";

type Choice = "create" | "join";

/** Compte sans foyer (mode multi-foyer) : créer le sien, ou demander à rejoindre un foyer avec son code. */
export function Welcome() {
  const { t } = useTranslation();
  const { status, logout, setUser } = useAuth();
  const qc = useQueryClient();
  const errorText = useErrorText();
  const request = useMyJoinRequest();
  const canCreate = status?.can_create_household !== false;
  const [choice, setChoice] = useState<Choice>(canCreate ? "create" : "join");
  const [name, setName] = useState("");
  const [people, setPeople] = useState("2");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  // Une demande en attente vient de disparaître (acceptée ou refusée) : on recharge le profil ;
  // si elle a été acceptée, le garde de routes ouvre alors l'application.
  const waited = useRef(false);
  useEffect(() => {
    if (request.data) waited.current = true;
    else if (request.data === null && waited.current) {
      waited.current = false;
      void api<AuthUser>("GET", "/me").then((u) => { if (u.household_id !== null) setUser(u); }).catch(() => {});
    }
  }, [request.data, setUser]);

  async function run(action: () => Promise<unknown>) {
    if (pending) return;
    setError("");
    setPending(true);
    try {
      await action();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setPending(false);
    }
  }

  const create = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      await createHousehold({ name: name.trim(), people_count: Math.max(1, Number(people) || 1) });
      setUser(await api<AuthUser>("GET", "/me"));
    });
  };
  const join = (e: FormEvent) => {
    e.preventDefault();
    if (!code.trim()) return setError(t("Enter the household code"));
    void run(async () => {
      qc.setQueryData(myJoinRequestKey, await requestJoin(code.trim()));
    });
  };
  const cancel = () => void run(async () => {
    await cancelJoin();
    waited.current = false;
    qc.setQueryData(myJoinRequestKey, null);
  });

  const footer = <button type="button" className="tap font-semibold text-clay underline" onClick={() => void logout()}>{t("Sign out")}</button>;

  if (request.isPending) {
    return <AuthFrame title={t("Welcome!")} subtitle={t("Loading")}><div role="status" aria-label={t("Loading")} className="grid gap-3"><Skeleton /><Skeleton className="w-2/3" /></div></AuthFrame>;
  }

  if (request.data) {
    return (
      <AuthFrame title={t("Request sent")} subtitle={t("An admin of {{name}} needs to accept it.", { name: request.data.household_name })} footer={footer}>
        <FormError message={error} />
        <p className="flex items-center gap-3 text-ink-2"><HourglassMedium size={28} aria-hidden className="shrink-0 text-clay" />{t("This page opens your household as soon as your request is accepted.")}</p>
        <Button variant="ghost" disabled={pending} onClick={cancel}>{t("Cancel the request")}</Button>
      </AuthFrame>
    );
  }

  return (
    <AuthFrame title={t("Welcome!")} subtitle={t("Create your household, or join the one of your family or flatmates.")} footer={footer}>
      {canCreate && (
        <Segmented label={t("What do you want to do?")} value={choice} onChange={(v) => { setChoice(v); setError(""); }}
          options={[{ value: "create", label: t("Create a household") }, { value: "join", label: t("Join a household") }]} />
      )}
      <FormError message={error} />
      {choice === "create" && canCreate ? (
        <form className="grid gap-4" onSubmit={create} noValidate>
          <p className="flex items-center gap-3 text-ink-2"><HouseLine size={28} aria-hidden className="shrink-0 text-clay" />{t("You'll be its admin and can invite the others.")}</p>
          <Field label={t("Household name")} value={name} placeholder={t("My household")} onChange={(e) => setName(e.target.value)} />
          <Field label={t("Number of people")} type="number" min={1} max={20} inputMode="numeric" value={people} onChange={(e) => setPeople(e.target.value)} />
          <Button type="submit" disabled={pending}>{pending ? t("Creating…") : t("Create household")}</Button>
        </form>
      ) : (
        <form className="grid gap-4" onSubmit={join} noValidate>
          <p className="flex items-center gap-3 text-ink-2"><UsersThree size={28} aria-hidden className="shrink-0 text-clay" />{t("Ask an admin of the household for its code (Settings › Household).")}</p>
          <Field label={t("Household code")} value={code} placeholder="K7P-2QX" autoCapitalize="characters" autoComplete="off" onChange={(e) => setCode(e.target.value.toUpperCase())} />
          <Button type="submit" disabled={pending}>{pending ? t("Sending…") : t("Ask to join")}</Button>
        </form>
      )}
    </AuthFrame>
  );
}
