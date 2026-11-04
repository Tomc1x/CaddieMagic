import { useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Button, Field, LinkButton, Skeleton } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useErrorText } from "@/lib/errors";
import { AuthFrame, FormError } from "@/pages/auth-forms";

const isEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());

const BackToSignIn = () => {
  const { t } = useTranslation();
  return <Link to="/login" className="tap justify-center font-semibold text-clay underline">{t("Back to sign in")}</Link>;
};

/* ───────── « Mot de passe oublié » ───────── */
export function ForgotPassword() {
  const { t } = useTranslation();
  const { state, status } = useAuth();
  const errorText = useErrorText();
  const [email, setEmail] = useState("");
  const [emailError, setEmailError] = useState("");
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const [pending, setPending] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (pending) return;
    setError("");
    if (!isEmail(email)) return setEmailError(t("Enter a valid email address"));
    setEmailError("");
    setPending(true);
    try {
      await api("POST", "/auth/password-reset/request", { email: email.trim() });
      setSent(true);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setPending(false);
    }
  }

  if (state === "loading") {
    return <AuthFrame title={t("Forgot your password?")} subtitle=""><div role="status" aria-label={t("Loading")} className="grid gap-3"><Skeleton /><Skeleton className="w-2/3" /></div></AuthFrame>;
  }

  // Sans envoi d'e-mail configuré, seule la voie « l'admin génère un lien » existe.
  if (!status?.password_reset_email) {
    return (
      <AuthFrame title={t("Forgot your password?")} subtitle={t("No worries — your household admin can help.")} footer={<BackToSignIn />}>
        <p>{t("Ask your household admin for a reset link. They can create one from Settings → Household.")}</p>
      </AuthFrame>
    );
  }

  return (
    <AuthFrame title={t("Forgot your password?")} subtitle={t("Enter your email and we'll send you a link to choose a new one.")} footer={<BackToSignIn />}>
      {sent ? (
        <p role="status" className="rounded-field bg-sage-soft p-3 font-semibold text-sage">{t("If an account exists for this address, we've sent a link. It's valid for one hour.")}</p>
      ) : (
        <form className="grid gap-4" onSubmit={submit} noValidate>
          <FormError message={error} />
          <Field label={t("Email")} type="email" autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} error={emailError} />
          <Button type="submit" disabled={pending}>{t("Send me a link")}</Button>
        </form>
      )}
    </AuthFrame>
  );
}

/* ───────── Choisir un nouveau mot de passe (lien reçu) ───────── */
export function ResetPassword() {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const errorText = useErrorText();

  const info = useQuery({
    queryKey: ["password-reset", token],
    queryFn: () => api<{ email: string }>("GET", "/auth/password-reset", undefined, { token }),
    enabled: !!token,
    retry: false,
    staleTime: Infinity,
  });

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<{ password?: string; confirm?: string }>({});
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [pending, setPending] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (pending) return;
    setError("");
    const errs: typeof errors = {};
    if (password.length < 8) errs.password = t("At least 8 characters");
    else if (password !== confirm) errs.confirm = t("The passwords don't match");
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setPending(true);
    try {
      await api("POST", "/auth/password-reset/confirm", { token, password });
      setDone(true);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setPending(false);
    }
  }

  const invalid = (message: string) => (
    <AuthFrame title={t("Reset your password")} subtitle={t("We couldn't use this link.")} footer={<BackToSignIn />}>
      <FormError message={message} />
      <p className="text-ink-2">{t("Ask your household admin for a new reset link.")}</p>
    </AuthFrame>
  );

  if (!token) return invalid(t("This reset link is invalid or has expired."));
  if (info.isPending) {
    return <AuthFrame title={t("Reset your password")} subtitle={t("Checking your link…")}><div role="status" aria-label={t("Loading")} className="grid gap-3"><Skeleton /><Skeleton className="w-2/3" /></div></AuthFrame>;
  }
  if (info.isError) return invalid(errorText(info.error));

  if (done) {
    return (
      <AuthFrame title={t("Password updated")} subtitle={t("You can now sign in with your new password.")}>
        <LinkButton to="/login">{t("Sign in")}</LinkButton>
      </AuthFrame>
    );
  }

  return (
    <AuthFrame title={t("Choose a new password")} subtitle={t("For {{email}}", { email: info.data.email })}>
      <form className="grid gap-4" onSubmit={submit} noValidate>
        <FormError message={error} />
        <Field label={t("Email")} value={info.data.email} readOnly />
        <Field label={t("New password")} type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} hint={t("At least 8 characters")} error={errors.password} />
        <Field label={t("Confirm new password")} type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} error={errors.confirm} />
        <Button type="submit" disabled={pending}>{t("Save new password")}</Button>
      </form>
    </AuthFrame>
  );
}
