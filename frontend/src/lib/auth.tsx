import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { api, ApiError } from "@/lib/api";
import { Button, Skeleton } from "@/components/ui";
import { setLang } from "@/i18n";
import { forgetOfflineData } from "@/lib/pwa";

export type AuthUser = {
  id: number;
  email: string;
  name: string;
  role: "admin" | "member";
  language: "en" | "fr";
  household_id: number | null;
  household_onboarded: boolean | null;
};
export type InstanceStatus = {
  initialized: boolean;
  open_signup: boolean;
  multi_household?: boolean;
  can_create_household?: boolean;
  password_reset_email: boolean;
};

type State = "loading" | "error" | "uninitialized" | "anonymous" | "authenticated";
type SignupInput = { name: string; email: string; password: string; language?: string; invite_token?: string };
type AuthValue = {
  state: State;
  user: AuthUser | null;
  status: InstanceStatus | undefined;
  login: (email: string, password: string) => Promise<AuthUser>;
  signup: (data: SignupInput) => Promise<AuthUser>;
  logout: () => Promise<void>;
  /** Vrai juste après une déconnexion volontaire : la page de connexion n'a alors pas besoin de `next`. */
  loggedOut: boolean;
  setUser: (u: AuthUser) => void;
  retry: () => void;
};

const AuthContext = createContext<AuthValue | null>(null);

export function useAuth(): AuthValue {
  const v = useContext(AuthContext);
  if (!v) throw new Error("useAuth doit être utilisé dans <AuthProvider>");
  return v;
}

/** Utilisateur connecté garanti (à utiliser dans les pages protégées). */
export function useUser(): AuthUser {
  const { user } = useAuth();
  if (!user) throw new Error("useUser appelé sans session");
  return user;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const status = useQuery({ queryKey: ["status"], queryFn: () => api<InstanceStatus>("GET", "/auth/status"), retry: false, staleTime: 60_000 });
  const me = useQuery({
    queryKey: ["me"],
    queryFn: async () => {
      try {
        return await api<AuthUser>("GET", "/me");
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) return null;
        throw e;
      }
    },
    retry: false,
  });

  const [loggedOut, setLoggedOut] = useState(false);
  const setUser = (u: AuthUser | null) => qc.setQueryData(["me"], u);
  const afterAuth = (u: AuthUser) => {
    setLoggedOut(false);
    setUser(u);
    void qc.invalidateQueries({ queryKey: ["status"] });
    return u;
  };

  const loginM = useMutation({ mutationFn: (v: { email: string; password: string }) => api<AuthUser>("POST", "/auth/login", v) });
  const signupM = useMutation({ mutationFn: (v: SignupInput) => api<AuthUser>("POST", "/auth/signup", v) });
  const logoutM = useMutation({ mutationFn: () => api("POST", "/auth/logout") });

  // La langue du profil prime sur celle du navigateur une fois connecté.
  const lang = me.data?.language;
  useEffect(() => {
    if (lang) setLang(lang);
  }, [lang]);

  const value = useMemo<AuthValue>(() => {
    let state: State;
    if (status.isError || me.isError) state = "error";
    else if (status.isPending || me.isPending) state = "loading";
    else if (me.data) state = "authenticated";
    else state = status.data?.initialized ? "anonymous" : "uninitialized";
    return {
      state,
      user: me.data ?? null,
      status: status.data,
      login: async (email, password) => afterAuth(await loginM.mutateAsync({ email, password })),
      signup: async (data) => afterAuth(await signupM.mutateAsync(data)),
      logout: async () => {
        await logoutM.mutateAsync();
        forgetOfflineData();
        qc.removeQueries({ predicate: (q) => q.queryKey[0] !== "status" });
        setLoggedOut(true);
        setUser(null);
      },
      loggedOut,
      setUser: (u) => setUser(u),
      retry: () => {
        void status.refetch();
        void me.refetch();
      },
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status.data, status.isPending, status.isError, me.data, me.isPending, me.isError, loggedOut]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

/* ───────── Gardes de routes ───────── */
function Splash() {
  const { t } = useTranslation();
  return (
    <div role="status" aria-label={t("Loading")} className="mx-auto grid max-w-md gap-3 p-8 pt-24">
      <Skeleton className="w-1/2" />
      <Skeleton />
      <Skeleton className="w-2/3" />
    </div>
  );
}

function ConnectionError({ retry }: { retry: () => void }) {
  const { t } = useTranslation();
  return (
    <div role="alert" className="mx-auto grid max-w-md justify-items-center gap-4 p-8 pt-24 text-center">
      <h1 className="text-3xl">{t("Can't reach the server")}</h1>
      <p className="text-ink-2">{t("Check your connection and try again.")}</p>
      <Button onClick={retry}>{t("Try again")}</Button>
    </div>
  );
}

export function RequireAuth() {
  const a = useAuth();
  const loc = useLocation();
  if (a.state === "loading") return <Splash />;
  if (a.state === "error") return <ConnectionError retry={a.retry} />;
  if (a.state === "uninitialized") return <Navigate to="/signup" replace />;
  if (a.state === "anonymous") {
    if (a.loggedOut) return <Navigate to="/login" replace />;
    const next = loc.pathname + loc.search;
    return <Navigate to={next === "/" ? "/login" : `/login?next=${encodeURIComponent(next)}`} replace />;
  }
  // Sans foyer (mode multi-foyer) : d'abord en créer un ou en rejoindre un.
  const noHousehold = a.user!.household_id === null;
  if (noHousehold && loc.pathname !== "/welcome") return <Navigate to="/welcome" replace />;
  if (!noHousehold && loc.pathname === "/welcome") return <Navigate to="/" replace />;
  // L'admin doit terminer la configuration du foyer avant d'utiliser l'application.
  if (a.user!.role === "admin" && a.user!.household_onboarded === false && loc.pathname !== "/onboarding") return <Navigate to="/onboarding" replace />;
  return <Outlet />;
}

/** Pages réservées aux visiteurs (connexion, inscription). */
export function PublicOnly() {
  const a = useAuth();
  const loc = useLocation();
  if (a.state === "loading") return <Splash />;
  if (a.state === "error") return <ConnectionError retry={a.retry} />;
  if (a.state === "authenticated") {
    const next = new URLSearchParams(loc.search).get("next");
    return <Navigate to={next && next.startsWith("/") && !next.startsWith("//") ? next : "/"} replace />;
  }
  if (a.state === "uninitialized" && loc.pathname !== "/signup") return <Navigate to="/signup" replace />;
  return <Outlet />;
}
