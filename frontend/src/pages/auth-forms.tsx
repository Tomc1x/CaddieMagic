import { useState, type FormEvent, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Button, Card, Field, Segmented, Skeleton } from "@/components/ui";
import { Logo } from "@/layout/Shell";
import { setLang } from "@/i18n";
import { api } from "@/lib/api";
import { useErrorText } from "@/lib/errors";
import { useAuth } from "@/lib/auth";

const isEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());

export function AuthFrame({ title, subtitle, children, footer }: { title: string; subtitle: string; children: ReactNode; footer?: ReactNode }) {
  const { i18n } = useTranslation();
  return (
    <div className="mx-auto grid min-h-[90dvh] max-w-md content-center gap-6 py-6">
      <div className="flex items-center justify-between">
        <Logo />
        <Segmented label="Language" value={i18n.language.startsWith("fr") ? "fr" : "en"} onChange={setLang} options={[{ value: "en", label: "EN" }, { value: "fr", label: "FR" }]} />
      </div>
      <div>
        <h1 className="text-4xl">{title}</h1>
        <p className="mt-2 text-ink-2">{subtitle}</p>
      </div>
      <Card className="grid gap-4 p-5">{children}</Card>
      {footer && <p className="text-center text-ink-2">{footer}</p>}
    </div>
  );
}

export const FormError = ({ message }: { message: string }) =>
  message ? (
    <p role="alert" className="rounded-field bg-clay-soft p-3 text-sm font-semibold text-up">
      {message}
    </p>
  ) : null;

/* ───────── Connexion ───────── */
export function Login() {
  const { t } = useTranslation();
  const { login } = useAuth();
  const errorText = useErrorText();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [emailError, setEmailError] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (pending) return;
    setError("");
    if (!isEmail(email)) return setEmailError(t("Enter a valid email address"));
    setEmailError("");
    setPending(true);
    try {
      await login(email.trim(), password);
    } catch (err) {
      setError(errorText(err));
      setPending(false);
    }
  }

  return (
    <AuthFrame
      title={t("Welcome back")}
      subtitle={t("Your household's shopping, all in one place.")}
      footer={<>{t("New here?")} <Link className="tap font-semibold text-clay underline" to="/signup">{t("Create an account")}</Link></>}
    >
      <form className="grid gap-4" onSubmit={submit} noValidate>
        <FormError message={error} />
        <Field label={t("Email")} name="email" type="email" autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} error={emailError} />
        <Field label={t("Password")} name="password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        <Button type="submit" disabled={pending}>{pending ? t("Signing in…") : t("Sign in")}</Button>
        <Link to="/forgot-password" className="tap justify-center text-sm font-semibold text-clay underline">{t("Forgot your password?")}</Link>
      </form>
    </AuthFrame>
  );
}

/* ───────── Inscription : amorçage, invitation ou inscription ouverte ───────── */
export function Signup() {
  const { t, i18n } = useTranslation();
  const { state, status, signup } = useAuth();
  const [params] = useSearchParams();
  const token = params.get("invite");
  const errorText = useErrorText();

  const invitation = useQuery({
    queryKey: ["invitation", token],
    queryFn: () => api<{ email: string; role: string; household_name: string }>("GET", "/auth/invitation", undefined, { token: token! }),
    enabled: !!token,
    retry: false,
    staleTime: Infinity,
  });

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<{ name?: string; email?: string; password?: string }>({});
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  const multi = !!status?.multi_household;
  const bootstrap = state === "uninitialized" && !multi; // en multi-foyer, le foyer se crée après l'inscription
  const invited = !!token;
  const mailValue = invited ? (invitation.data?.email ?? "") : email;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (pending) return;
    setError("");
    const next: typeof errors = {};
    if (!name.trim()) next.name = t("Enter your name");
    if (!isEmail(mailValue)) next.email = t("Enter a valid email address");
    if (password.length < 8) next.password = t("At least 8 characters");
    setErrors(next);
    if (Object.keys(next).length) return;
    setPending(true);
    try {
      await signup({ name: name.trim(), email: mailValue.trim(), password, language: i18n.language.startsWith("fr") ? "fr" : "en", ...(invited ? { invite_token: token! } : {}) });
    } catch (err) {
      setError(errorText(err));
      setPending(false);
    }
  }

  const loginLink = <Link className="tap font-semibold text-clay underline" to="/login">{t("Sign in")}</Link>;

  if (invited && invitation.isPending) {
    return <AuthFrame title={t("Join your household")} subtitle={t("Checking your invitation…")}><div role="status" aria-label={t("Loading")} className="grid gap-3"><Skeleton /><Skeleton className="w-2/3" /></div></AuthFrame>;
  }
  if (invited && invitation.isError) {
    return (
      <AuthFrame title={t("Join your household")} subtitle={t("We couldn't use this invitation.")} footer={<>{t("Already have an account?")} {loginLink}</>}>
        <FormError message={errorText(invitation.error)} />
        <p className="text-ink-2">{t("Ask your household admin for a new invitation link.")}</p>
      </AuthFrame>
    );
  }
  if (!invited && !bootstrap && !status?.open_signup) {
    return (
      <AuthFrame title={t("Join your household")} subtitle={t("Sign-up is by invitation only. Ask your household admin for an invitation link.")} footer={<>{t("Already have an account?")} {loginLink}</>}>
        <p className="text-ink-2">{t("Open the link your admin sent you to create your account.")}</p>
      </AuthFrame>
    );
  }

  const title = invited ? t("Join {{name}}", { name: invitation.data!.household_name }) : bootstrap ? t("Set up your household") : t("Create your account");
  const subtitle = bootstrap
    ? t("You'll be the admin. You can invite the others right after.")
    : multi && !invited
      ? t("Next, create your household or join one with its code.")
      : t("Set up your account in a minute.");
  const cta = invited ? t("Join") : bootstrap ? t("Create household") : t("Create account");

  return (
    <AuthFrame title={title} subtitle={subtitle} footer={!bootstrap ? <>{t("Already have an account?")} {loginLink}</> : undefined}>
      <form className="grid gap-4" onSubmit={submit} noValidate>
        <FormError message={error} />
        <Field label={t("Your name")} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} error={errors.name} />
        <Field label={t("Email")} type="email" autoComplete="email" inputMode="email" value={mailValue} readOnly={invited} onChange={(e) => setEmail(e.target.value)} error={errors.email} />
        <Field label={t("Password")} type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} hint={t("At least 8 characters")} error={errors.password} />
        <Button type="submit" disabled={pending}>{pending ? t("Creating…") : cta}</Button>
      </form>
    </AuthFrame>
  );
}
