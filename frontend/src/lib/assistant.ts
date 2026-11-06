import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";

export type Alert = { kind: "expired" | "expiring" | "low" | "price" | "trip" | "receipt"; name: string; link: string; date: string | null; store: string | null; pct: number | null };
export type AlertPrefs = { expiry: boolean; low: boolean; price: boolean; trip: boolean };
export type TripReason = { code: "habit" | "low" | "planner" | "runout" | "cheapest"; day?: string; n?: number; name?: string; days?: number; store?: string; amount?: number };
export type Trip = {
  date: string | null;
  items: { name: string; product_id: number | null; quantity: number; reason: "low" | "runout" | "planner" }[];
  reasons: TripReason[];
  store_id: number | null;
  store_name: string | null;
  total: number | null;
  saving: number | null;
  advice_available: boolean;
};
export type Integrations = { n8n_enabled: boolean; n8n_url: string; mcp_enabled: boolean; ics_enabled: boolean; ics_url: string; has_token: boolean; product_sources: string[]; recipe_sources: string[]; llm: string };
export type IntegrationInput = Pick<Integrations, "n8n_enabled" | "n8n_url" | "mcp_enabled" | "ics_enabled">;

export const alertsKey = ["alerts"] as const;
export const tripKey = ["next-trip"] as const;
export const integrationsKey = ["integrations"] as const;

export const useAlerts = () => useQuery({ queryKey: alertsKey, queryFn: () => api<Alert[]>("GET", "/alerts") });
export const useAlertPrefs = () => useQuery({ queryKey: [...alertsKey, "settings"], queryFn: () => api<AlertPrefs>("GET", "/alerts/settings") });
export const useTrip = (after?: string) => useQuery({ queryKey: [...tripKey, after ?? "next"], queryFn: () => api<Trip>("GET", "/next-trip", undefined, after ? { after } : undefined) });
export const useIntegrations = () => useQuery({ queryKey: integrationsKey, queryFn: () => api<Integrations>("GET", "/integrations") });

export const saveAlertPrefs = (d: AlertPrefs) => api<AlertPrefs>("PUT", "/alerts/settings", d);
export const acceptTrip = (d: { name: string; after: string | null }) => api<{ list_id: number }>("POST", "/next-trip/accept", d);
export const tripAdvice = () => api<{ text: string }>("POST", "/next-trip/advice");
export const saveIntegrations = (d: IntegrationInput) => api<Integrations>("PUT", "/integrations", d);
export const newApiToken = () => api<{ token: string }>("POST", "/integrations/token");
