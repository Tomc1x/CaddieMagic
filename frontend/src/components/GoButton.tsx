import { NavigationArrow } from "@phosphor-icons/react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui";

export type RoutePref = "system" | "waze" | "google" | "apple";
export const getRoutePref = (): RoutePref => (localStorage.getItem("pref.route") as RoutePref | null) ?? "system";

/** Par défaut, on délègue au système (Android propose ses applis via `geo:`, iOS ouvre Plans).
 *  Si l'utilisateur a choisi une application, on ouvre directement son lien web (sans clé d'API). */
export type Destination = { name?: string; address: string };
export function routeUrl(store: Destination) {
  const q = encodeURIComponent(store.address || store.name || "");
  switch (getRoutePref()) {
    case "waze": return `https://waze.com/ul?q=${q}&navigate=yes`;
    case "google": return `https://www.google.com/maps/dir/?api=1&destination=${q}`;
    case "apple": return `https://maps.apple.com/?daddr=${q}`;
  }
  const ua = navigator.userAgent;
  if (/Android/i.test(ua)) return `geo:0,0?q=${q}`;
  if (/iPhone|iPad|iPod/i.test(ua)) return `maps://?daddr=${q}`;
  return `https://www.google.com/maps/dir/?api=1&destination=${q}`;
}
export function GoButton({ store, className }: { store: Destination; className?: string }) {
  const { t } = useTranslation();
  return (
    <Button className={className} onClick={() => window.open(routeUrl(store), "_blank", "noopener")}>
      <NavigationArrow weight="fill" size={20} aria-hidden /> {t("Go there")}
    </Button>
  );
}
