import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, Link } from "react-router-dom";
import { motion } from "motion/react";
import { useTranslation } from "react-i18next";
import { Carrot, ForkKnife, Heart, House, ListChecks, Barcode, Package, DotsThreeOutline, Storefront, CookingPot, CalendarBlank, ChartLineUp, Bell, GearSix, Sparkle, WifiSlash, MagnifyingGlass } from "@phosphor-icons/react";
import { cx } from "@/components/ui";

export const moreLinks = [
  { to: "/stores", icon: Storefront, label: "Stores" },
  { to: "/menus", icon: ForkKnife, label: "Prepare menus" },
  { to: "/taste", icon: Heart, label: "Your tastes" },
  { to: "/foods", icon: Carrot, label: "Foods" },
  { to: "/recipes", icon: CookingPot, label: "Recipes" },
  { to: "/planner", icon: CalendarBlank, label: "Meal planner" },
  { to: "/spending", icon: ChartLineUp, label: "Spending" },
  { to: "/next-trip", icon: Sparkle, label: "Next trip" },
  { to: "/notifications", icon: Bell, label: "Alerts" },
  { to: "/settings", icon: GearSix, label: "Settings" },
];

function useOnline() {
  const [on, setOn] = useState(navigator.onLine);
  useEffect(() => {
    const u = () => setOn(true), d = () => setOn(false);
    addEventListener("online", u); addEventListener("offline", d);
    return () => { removeEventListener("online", u); removeEventListener("offline", d); };
  }, []);
  return on;
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cx("inline-flex items-center gap-2 font-heading text-xl font-semibold", className)}>
      <span aria-hidden className="grid size-9 place-items-center rounded-galet bg-saffron text-on-saffron"><Sparkle weight="fill" size={18} /></span>
      CaddieMagic
    </span>
  );
}

export function Shell() {
  const { t } = useTranslation();
  const loc = useLocation();
  const online = useOnline();
  const tabs = [
    { to: "/", icon: House, label: t("Home"), end: true },
    { to: "/lists", icon: ListChecks, label: t("Lists") },
    { to: "/scan", icon: Barcode, label: t("Scan"), scan: true },
    { to: "/stock", icon: Package, label: t("Stock") },
    { to: "/more", icon: DotsThreeOutline, label: t("More") },
  ];
  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[70] focus:rounded-lg focus:bg-ink focus:px-3 focus:py-2 focus:text-paper">{t("Skip to content")}</a>

      {/* Barre latérale (ordinateur) */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col gap-1 border-r border-line bg-surface/80 p-4 backdrop-blur md:flex">
        <Link to="/" className="mb-4 px-2 pt-2"><Logo /></Link>
        <Link to="/search" className="mb-3 flex min-h-11 items-center gap-2 rounded-full bg-surface-2 px-4 text-ink-2"><MagnifyingGlass size={18} />{t("Search products")}</Link>
        {[...tabs.filter((x) => !x.scan && x.to !== "/more").map((x) => ({ ...x })), ...moreLinks.map((m) => ({ to: m.to, icon: m.icon, label: t(m.label), end: false }))].map((l) => (
          <NavLink key={l.to} to={l.to} end={"end" in l ? l.end : false}
            className={({ isActive }) => cx("flex min-h-11 items-center gap-3 rounded-full px-4 font-semibold transition", isActive ? "bg-clay-soft text-ink" : "text-ink-2 hover:bg-surface-2")}>
            <l.icon size={22} aria-hidden /> {l.label}
          </NavLink>
        ))}
        <Link to="/scan" className="mt-auto flex min-h-12 items-center justify-center gap-2 rounded-full bg-saffron font-semibold text-on-saffron shadow-soft transition hover:shadow-lift active:scale-95"><Barcode size={22} />{t("Scan a product")}</Link>
      </aside>

      <div className="md:pl-64">
        {!online && (
          <div role="status" className="sticky top-0 z-40 flex items-center justify-center gap-2 bg-ink px-4 py-2 text-sm text-paper">
            <WifiSlash size={16} /> {t("You're offline. Reconnect to save your changes.")}
          </div>
        )}
        <motion.main id="main" key={loc.pathname} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
          className="mx-auto max-w-5xl px-4 pb-32 pt-6 md:px-8 md:pb-12 md:pt-10">
          <Outlet />
        </motion.main>
      </div>

      {/* Barre d'onglets (mobile) : le scan est l'action signature, au centre */}
      <nav aria-label={t("Main navigation")} className="pb-safe fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-surface/95 px-2 pt-2 backdrop-blur md:hidden">
        {tabs.map((tab) => (
          <NavLink key={tab.to} to={tab.to} end={tab.end}
            className={({ isActive }) => cx("relative grid min-h-12 justify-items-center gap-0.5 text-[0.7rem] font-semibold transition", isActive ? "text-clay" : "text-ink-2", tab.scan && "-translate-y-5")}>
            {tab.scan ? (
              <span className="grid size-14 place-items-center rounded-galet bg-saffron text-on-saffron shadow-lift transition active:scale-90"><tab.icon size={28} weight="bold" aria-hidden /></span>
            ) : (
              <tab.icon size={26} aria-hidden weight={loc.pathname === tab.to || (tab.to !== "/" && loc.pathname.startsWith(tab.to)) ? "fill" : "regular"} />
            )}
            <span className={tab.scan ? "-mt-0.5 text-ink" : ""}>{tab.label}</span>
          </NavLink>
        ))}
      </nav>
    </>
  );
}

/** Mise en page sans barre de navigation (connexion, scan, courses en magasin…). */
export function Bare() {
  return <main id="main" className="mx-auto min-h-dvh max-w-5xl px-4 py-6 md:px-8"><Outlet /></main>;
}
