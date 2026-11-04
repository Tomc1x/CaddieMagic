import { NavigationArrow } from "@phosphor-icons/react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui";
import type { Store } from "@/data/mock";

/** Pas d'interface de choix : on délègue au système (Android propose ses applis via `geo:`, iOS ouvre Plans). */
export function routeUrl(store: Store) {
  const q = encodeURIComponent(store.address);
  const ua = navigator.userAgent;
  if (/Android/i.test(ua)) return `geo:0,0?q=${q}`;
  if (/iPhone|iPad|iPod/i.test(ua)) return `maps://?daddr=${q}`;
  return `https://www.google.com/maps/dir/?api=1&destination=${q}`;
}
export function GoButton({ store, className }: { store: Store; className?: string }) {
  const { t } = useTranslation();
  return (
    <Button className={className} onClick={() => window.open(routeUrl(store), "_blank", "noopener")}>
      <NavigationArrow weight="fill" size={20} aria-hidden /> {t("Go there")}
    </Button>
  );
}
