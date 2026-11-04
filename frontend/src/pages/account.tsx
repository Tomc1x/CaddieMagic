import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { CaretRight } from "@phosphor-icons/react";
import { Button, Card, Field, PageHeader, Row, SectionTitle, Segmented, Select } from "@/components/ui";
import { getRoutePref, type RoutePref } from "@/components/GoButton";
import { setLang } from "@/i18n";
import { api } from "@/lib/api";
import { useErrorText } from "@/lib/errors";
import { useAuth, useUser, type AuthUser } from "@/lib/auth";

type Theme = "system" | "light" | "dark";

export function Settings() {
  const { t, i18n } = useTranslation();
  const user = useUser();
  const { setUser, logout } = useAuth();
  const errText = useErrorText();

  /* Profil */
  const [name, setName] = useState(user.name);
  const [nameError, setNameError] = useState("");
  const [profileError, setProfileError] = useState("");
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  async function saveProfile(e: FormEvent) {
    e.preventDefault();
    if (saving) return;
    setSaved(false);
    setProfileError("");
    if (!name.trim()) return setNameError(t("Enter your name"));
    setNameError("");
    setSaving(true);
    try {
      setUser(await api<AuthUser>("PATCH", "/me", { name: name.trim() }));
      setSaved(true);
    } catch (err) {
      setProfileError(errText(err));
    } finally {
      setSaving(false);
    }
  }

  async function changeLanguage(lang: "en" | "fr") {
    const previous = i18n.language.startsWith("fr") ? "fr" : "en";
    setLang(lang); // retour visuel immédiat
    try {
      setUser(await api<AuthUser>("PATCH", "/me", { language: lang }));
    } catch (err) {
      setLang(previous);
      setProfileError(errText(err));
    }
  }

  /* Apparence et préférences de cet appareil */
  const [theme, setTheme] = useState<Theme>((localStorage.getItem("theme") as Theme | null) ?? "system");
  const applyTheme = (v: Theme) => {
    setTheme(v);
    if (v === "system") {
      delete document.documentElement.dataset.theme;
      localStorage.removeItem("theme");
    } else {
      document.documentElement.dataset.theme = v;
      localStorage.setItem("theme", v);
    }
  };
  const [route, setRoute] = useState<RoutePref>(getRoutePref());

  /* Mot de passe */
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [pwErrors, setPwErrors] = useState<{ current?: string; next?: string; confirm?: string }>({});
  const [pwError, setPwError] = useState("");
  const [pwDone, setPwDone] = useState(false);
  const [pwPending, setPwPending] = useState(false);

  async function changePassword(e: FormEvent) {
    e.preventDefault();
    if (pwPending) return;
    setPwDone(false);
    setPwError("");
    const errs: typeof pwErrors = {};
    if (!current) errs.current = t("Enter your current password");
    if (next.length < 8) errs.next = t("At least 8 characters");
    else if (next !== confirm) errs.confirm = t("The passwords don't match");
    setPwErrors(errs);
    if (Object.keys(errs).length) return;
    setPwPending(true);
    try {
      await api("POST", "/me/password", { current, new: next });
      setCurrent("");
      setNext("");
      setConfirm("");
      setPwDone(true);
    } catch (err) {
      setPwError(errText(err));
    } finally {
      setPwPending(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={t("Settings")} />

      <form onSubmit={saveProfile} noValidate>
        <Card className="grid gap-4">
          <h2 className="text-xl">{t("Profile")}</h2>
          {profileError && <p role="alert" className="rounded-field bg-clay-soft p-3 text-sm font-semibold text-up">{profileError}</p>}
          <Field label={t("Your name")} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} error={nameError} />
          <Field label={t("Email")} value={user.email} readOnly />
          <div className="flex items-center gap-3">
            <Button type="submit" disabled={saving}>{t("Save profile")}</Button>
            <p role="status" className="text-sm font-semibold text-sage">{saved ? t("Profile saved") : ""}</p>
          </div>
        </Card>
      </form>

      <Card className="mt-4 grid gap-5">
        <h2 className="text-xl">{t("Appearance & preferences")}</h2>
        <div className="grid gap-2">
          <span className="font-semibold">{t("Language")}</span>
          <Segmented label={t("Language")} value={i18n.language.startsWith("fr") ? "fr" : "en"} onChange={changeLanguage} options={[{ value: "en", label: "English" }, { value: "fr", label: "Français" }]} />
        </div>
        <div className="grid gap-2">
          <span className="font-semibold">{t("Theme")}</span>
          <Segmented label={t("Theme")} value={theme} onChange={applyTheme} options={[{ value: "system", label: t("System") }, { value: "light", label: t("Light") }, { value: "dark", label: t("Dark") }]} />
        </div>
        <Select label={t("Preferred route app")} value={route} onChange={(e) => { const v = e.target.value as RoutePref; setRoute(v); localStorage.setItem("pref.route", v); }}>
          <option value="system">{t("Ask the system")}</option>
          <option value="waze">Waze</option>
          <option value="google">Google Maps</option>
          <option value="apple">Apple Plans</option>
        </Select>
        <p className="-mt-3 text-sm text-ink-2">{t("Theme and route app are saved on this device only.")}</p>
      </Card>

      <form onSubmit={changePassword} noValidate>
        <Card className="mt-4 grid gap-4">
          <h2 className="text-xl">{t("Password")}</h2>
          {pwError && <p role="alert" className="rounded-field bg-clay-soft p-3 text-sm font-semibold text-up">{pwError}</p>}
          <Field label={t("Current password")} type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} error={pwErrors.current} />
          <Field label={t("New password")} type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} hint={t("At least 8 characters")} error={pwErrors.next} />
          <Field label={t("Confirm new password")} type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} error={pwErrors.confirm} />
          <div className="flex items-center gap-3">
            <Button type="submit" disabled={pwPending}>{t("Change password")}</Button>
            <p role="status" className="text-sm font-semibold text-sage">{pwDone ? t("Password updated") : ""}</p>
          </div>
        </Card>
      </form>

      <SectionTitle>{t("Your household")}</SectionTitle>
      <Card className="py-1">
        {[["/settings/household", t("Household and members")], ["/settings/utensils", t("Utensils")], ["/settings/habits", t("Household habits")], ["/settings/integrations", t("Integrations")], ["/notifications", t("Alerts")]].map(([to, label]) => (
          <Row key={to} to={to}><span className="flex-1 font-semibold">{label}</span><CaretRight size={18} className="text-ink-2" /></Row>
        ))}
      </Card>

      <div className="mt-6"><Button variant="danger" onClick={() => void logout()}>{t("Sign out")}</Button></div>
    </div>
  );
}
