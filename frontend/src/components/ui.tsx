import { createContext, useCallback, useContext, useId, useState, type ComponentProps, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "motion/react";
import { twMerge } from "tailwind-merge";
import { useTranslation } from "react-i18next";
import { ArrowLeft, CaretUp, CaretDown, Minus, Check, X } from "@phosphor-icons/react";
import { money, shortDate } from "@/lib/format";

export type ChartPoint = { date: string; storeId: string | number; price: number };

export const cx = (...a: (string | false | null | undefined)[]) => twMerge(a.filter(Boolean).join(" "));

/* ───────── Boutons ───────── */
type Variant = "primary" | "secondary" | "ghost" | "spark" | "danger";
const variants: Record<Variant, string> = {
  primary: "bg-clay text-on-clay shadow-soft hover:bg-clay-hover hover:shadow-lift",
  secondary: "bg-surface text-ink border-line hover:border-ink-2",
  ghost: "bg-transparent text-clay hover:bg-clay-soft",
  spark: "bg-saffron text-on-saffron shadow-soft hover:shadow-lift",
  danger: "bg-surface text-up border-up hover:bg-clay-soft",
};
const btnBase = "inline-flex min-h-12 items-center justify-center gap-2 rounded-full border-2 border-transparent px-5 font-semibold transition active:scale-[0.96] disabled:opacity-50 disabled:pointer-events-none";

export function Button({ variant = "primary", className, ...p }: ComponentProps<"button"> & { variant?: Variant }) {
  return <button type="button" className={cx(btnBase, variants[variant], className)} {...p} />;
}
export function LinkButton({ variant = "primary", className, ...p }: ComponentProps<typeof Link> & { variant?: Variant }) {
  return <Link className={cx(btnBase, variants[variant], className)} {...p} />;
}
export function IconButton({ label, className, children, ...p }: ComponentProps<"button"> & { label: string }) {
  return (
    <button type="button" aria-label={label} title={label}
      className={cx("grid size-12 shrink-0 place-items-center rounded-full text-ink transition hover:bg-surface-2 active:scale-90", className)} {...p}>
      {children}
    </button>
  );
}

/* ───────── Surfaces ───────── */
export function Card({ className, ...p }: ComponentProps<"div">) {
  return <div className={cx("rounded-card border border-line bg-surface p-4 shadow-soft", className)} {...p} />;
}
export function Chip({ tone = "neutral", className, ...p }: ComponentProps<"span"> & { tone?: "neutral" | "clay" | "sage" | "spark" | "up" }) {
  const tones = { neutral: "bg-surface-2 border-line", clay: "bg-clay-soft border-transparent", sage: "bg-sage-soft text-sage border-transparent", spark: "bg-saffron text-on-saffron border-transparent", up: "bg-clay-soft text-up border-transparent" };
  return <span className={cx("inline-flex items-center gap-1 rounded-full border px-3 py-1 text-sm font-semibold", tones[tone], className)} {...p} />;
}
export function Skeleton({ className }: { className?: string }) {
  return <div className={cx("h-3.5 animate-pulse rounded-lg bg-line/60", className)} />;
}
export function ProductPic({ emoji, size = 64 }: { emoji: string; size?: number }) {
  return (
    <div aria-hidden className="grid shrink-0 place-items-center rounded-galet bg-clay-soft" style={{ width: size, height: size, fontSize: size * 0.5 }}>
      {emoji}
    </div>
  );
}

/** Photo du produit, ou la vignette par défaut si elle manque ou ne charge pas (réseau faible en magasin). */
export function ProductThumb({ src, size = 48, emoji = "🛒" }: { src?: string; size?: number; emoji?: string }) {
  const [failed, setFailed] = useState("");
  if (!src || failed === src) return <ProductPic emoji={emoji} size={size} />;
  return <img src={src} alt="" loading="lazy" onError={() => setFailed(src)} className="shrink-0 rounded-galet bg-clay-soft object-cover" style={{ width: size, height: size }} />;
}

/* ───────── Champs ───────── */
export function Field({ label, hint, error, className, ...p }: ComponentProps<"input"> & { label: string; hint?: string; error?: string }) {
  const id = useId();
  return (
    <div className="grid gap-1">
      <label htmlFor={id} className="text-sm font-semibold">{label}</label>
      <input id={id} aria-invalid={!!error} aria-describedby={hint || error ? id + "-h" : undefined}
        className={cx("min-h-12 w-full min-w-0 rounded-field border-2 bg-surface-2 px-4 transition hover:border-line focus-visible:border-focus focus-visible:bg-surface focus-visible:outline-none", error ? "border-up" : "border-transparent", className)} {...p} />
      {(hint || error) && <span id={id + "-h"} className={cx("text-xs", error ? "font-semibold text-up" : "text-ink-2")}>{error ?? hint}</span>}
    </div>
  );
}
export function Select({ label, children, ...p }: ComponentProps<"select"> & { label: string }) {
  const id = useId();
  return (
    <div className="grid gap-1">
      <label htmlFor={id} className="text-sm font-semibold">{label}</label>
      <select id={id} className="min-h-12 w-full min-w-0 rounded-field border-2 border-transparent bg-surface-2 px-3 focus-visible:border-focus focus-visible:outline-none" {...p}>{children}</select>
    </div>
  );
}
export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)}
      className="grid h-11 w-14 shrink-0 place-items-center">
      <span className={cx("relative h-8 w-14 rounded-full transition", checked ? "bg-sage" : "bg-line")}>
        <span className={cx("absolute top-1 size-6 rounded-full bg-paper shadow-soft transition-all", checked ? "left-7" : "left-1")} />
      </span>
    </button>
  );
}
export function Segmented<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex max-w-full overflow-x-auto rounded-full bg-surface-2 p-1 [scrollbar-width:none]">
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value} onClick={() => onChange(o.value)}
          className={cx("min-h-11 shrink-0 whitespace-nowrap rounded-full px-4 text-sm font-semibold transition", value === o.value ? "bg-surface text-ink shadow-soft" : "text-ink-2")}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
export function Checkbox({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="checkbox" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)}
      className="grid size-11 shrink-0 place-items-center">
      <span className={cx("grid size-8 place-items-center rounded-full border-2 transition", checked ? "scale-110 border-sage bg-sage text-paper" : "border-ink-2")}>
        {checked && <Check size={18} weight="bold" />}
      </span>
    </button>
  );
}

/* ───────── Nutri-Score : segments francs, le grade actif grandit et dépasse du cadre ───────── */
const nutriBg = { A: "bg-[var(--nutri-a)] text-white", B: "bg-[var(--nutri-b)]", C: "bg-[var(--nutri-c)]", D: "bg-[var(--nutri-d)]", E: "bg-[var(--nutri-e)] text-white" };
/** Texte clair sur les fonds foncés (A, E), foncé sur les autres : contraste d'au moins 4,5:1 sur chaque lettre. */
const nutriText: Record<"A" | "B" | "C" | "D" | "E", string> = {
  A: "text-white", B: "text-[oklch(18%_0.02_50)]", C: "text-[oklch(18%_0.02_50)]", D: "text-[oklch(18%_0.02_50)]", E: "text-white",
};

export function NutriScore({ grade }: { grade: "A" | "B" | "C" | "D" | "E" }) {
  const { t } = useTranslation();
  return (
    <div role="img" aria-label={t("Nutri-Score {{grade}}", { grade })} className="inline-flex h-[30px] items-center rounded-md border border-line bg-surface p-0.5">
      {(["A", "B", "C", "D", "E"] as const).map((g, i) => {
        const on = g === grade;
        return (
          <span key={g} className={cx("grid place-items-center font-bold", nutriBg[g], nutriText[g],
            on ? "relative z-10 h-[42px] w-[46px] rounded font-heading text-[1.35rem] font-extrabold shadow-lift ring-2 ring-surface" : cx("h-[26px] w-7 text-[0.8rem]", i === 0 && "rounded-l", i === 4 && "rounded-r"))}>
            {g}
          </span>
        );
      })}
    </div>
  );
}

/* ───────── Prix : tendance, graphique ───────── */
export function Trend({ dir, pct }: { dir: "up" | "down" | "flat"; pct?: number }) {
  const { t } = useTranslation();
  const label = dir === "up" ? t("Price up") : dir === "down" ? t("Price down") : t("Price stable");
  const color = dir === "up" ? "text-up" : dir === "down" ? "text-down" : "text-ink-2";
  const Icon = dir === "up" ? CaretUp : dir === "down" ? CaretDown : Minus;
  return (
    <span className={cx("inline-flex items-center gap-0.5 text-sm font-bold", color)}>
      <Icon weight="fill" size={14} aria-hidden />
      {pct !== undefined && dir !== "flat" && <span className="tnum">{pct > 0 ? "+" : ""}{pct.toFixed(0)}%</span>}
      <span className="sr-only">{label}</span>
    </span>
  );
}

const storeColors = ["var(--clay)", "var(--sage)", "oklch(60% 0.1 260)"];
export function PriceChart({ points, height = 180, names }: { points: ChartPoint[]; height?: number; names?: Record<string, string> }) {
  const { t } = useTranslation();
  const W = 600, H = height, pad = { l: 40, r: 12, t: 12, b: 24 };
  if (!points.length) return null;
  const times = points.map((p) => +new Date(p.date));
  const x0 = Math.min(...times), x1 = Math.max(...times) || x0 + 1;
  const prices = points.map((p) => p.price);
  const y0 = Math.min(...prices) * 0.97, y1 = Math.max(...prices) * 1.03;
  const X = (d: string) => pad.l + ((+new Date(d) - x0) / (x1 - x0 || 1)) * (W - pad.l - pad.r);
  const Y = (v: number) => pad.t + (1 - (v - y0) / (y1 - y0 || 1)) * (H - pad.t - pad.b);
  const ids = [...new Set(points.map((p) => p.storeId))];
  const ticks = [y0, (y0 + y1) / 2, y1];
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={t("Price history chart")}>
        {ticks.map((v) => (
          <g key={v}>
            <line x1={pad.l} x2={W - pad.r} y1={Y(v)} y2={Y(v)} stroke="var(--line)" strokeDasharray="3 4" />
            <text x={pad.l - 6} y={Y(v) + 4} textAnchor="end" fontSize="11" fill="var(--ink-2)">{v.toFixed(2)}</text>
          </g>
        ))}
        {ids.map((id, i) => {
          const pts = points.filter((p) => p.storeId === id).sort((a, b) => +new Date(a.date) - +new Date(b.date));
          const d = pts.map((p, j) => `${j ? "L" : "M"}${X(p.date).toFixed(1)} ${Y(p.price).toFixed(1)}`).join(" ");
          return (
            <g key={id} stroke={storeColors[i % 3]} fill={storeColors[i % 3]}>
              <path d={d} fill="none" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
              {pts.map((p) => <circle key={p.date} cx={X(p.date)} cy={Y(p.price)} r="3.5" />)}
            </g>
          );
        })}
        <text x={pad.l} y={H - 6} fontSize="11" fill="var(--ink-2)">{shortDate(new Date(x0).toISOString())}</text>
        <text x={W - pad.r} y={H - 6} fontSize="11" textAnchor="end" fill="var(--ink-2)">{shortDate(new Date(x1).toISOString())}</text>
      </svg>
      <figcaption className="mt-1 flex flex-wrap gap-3 text-sm">
        {ids.map((id, i) => (
          <span key={id} className="inline-flex items-center gap-1.5"><i className="size-3 rounded-full" style={{ background: storeColors[i % 3] }} />{names?.[String(id)]}</span>
        ))}
      </figcaption>
    </figure>
  );
}
export function Sparkline({ values, dir }: { values: number[]; dir: "up" | "down" | "flat" }) {
  const W = 120, H = 32;
  const min = Math.min(...values), max = Math.max(...values);
  const pts = values.map((v, i) => `${(i / (values.length - 1 || 1)) * W},${H - 4 - ((v - min) / (max - min || 1)) * (H - 8)}`).join(" ");
  const color = dir === "up" ? "var(--price-up)" : dir === "down" ? "var(--price-down)" : "var(--ink-2)";
  return <svg viewBox={`0 0 ${W} ${H}`} className="h-8 w-28" aria-hidden><polyline points={pts} fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}
export const Money = ({ value, className }: { value: number; className?: string }) => <span className={cx("tnum", className)}>{money(value)}</span>;

/* ───────── Structure de page ───────── */
export function PageHeader({ title, subtitle, back, actions }: { title: string; subtitle?: string; back?: boolean | string; actions?: ReactNode }) {
  const nav = useNavigate();
  const { t } = useTranslation();
  return (
    <header className="mb-5 flex flex-wrap items-start gap-x-2 gap-y-3">
      {back && <IconButton label={t("Back")} onClick={() => (typeof back === "string" ? nav(back) : nav(-1))} className="-ml-3 mt-[-0.25rem]"><ArrowLeft size={24} /></IconButton>}
      <div className="min-w-0 flex-1 basis-40">
        <h1 className="text-3xl md:text-4xl">{title}</h1>
        {subtitle && <p className="mt-1 text-ink-2">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 max-sm:w-full">{actions}</div>}
    </header>
  );
}
export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return <div className="mb-2 mt-6 flex items-baseline justify-between"><h2 className="text-xl">{children}</h2>{action}</div>;
}
export function EmptyState({ emoji, title, text, action }: { emoji: string; title: string; text: string; action?: ReactNode }) {
  return (
    <div className="grid justify-items-center gap-3 rounded-card border-2 border-dashed border-line px-6 py-12 text-center">
      <div aria-hidden className="grid size-20 place-items-center rounded-galet bg-clay-soft text-4xl">{emoji}</div>
      <h2 className="text-xl">{title}</h2>
      <p className="max-w-sm text-ink-2">{text}</p>
      {action}
    </div>
  );
}
export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: ReactNode }) {
  return (
    <Card className="grid gap-1">
      <span className="text-sm text-ink-2">{label}</span>
      <span className="font-heading text-3xl font-semibold">{value}</span>
      {hint && <span className="text-sm">{hint}</span>}
    </Card>
  );
}
export function Row({ children, className, to, onClick }: { children: ReactNode; className?: string; to?: string; onClick?: () => void }) {
  const c = cx("flex min-h-14 items-center gap-3 border-b border-dashed border-line py-2 last:border-0", (to || onClick) && "rounded-field transition hover:bg-surface-2/60", className);
  if (to) return <Link to={to} className={c}>{children}</Link>;
  if (onClick) return <button type="button" onClick={onClick} className={cx(c, "w-full text-left")}>{children}</button>;
  return <div className={c}>{children}</div>;
}

/* ───────── Feuille modale et toasts ───────── */
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const { t } = useTranslation();
  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center md:items-center" role="dialog" aria-modal="true" aria-label={title}>
          <motion.div className="absolute inset-0 bg-ink/40" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
          <motion.div className="relative max-h-[88dvh] w-full max-w-lg overflow-auto rounded-t-card bg-surface p-5 text-ink shadow-float md:rounded-card"
            initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "100%" }} transition={{ type: "spring", damping: 28, stiffness: 320 }}>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-xl">{title}</h2>
              <IconButton label={t("Close")} onClick={onClose}><X size={22} /></IconButton>
            </div>
            {children}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

type ToastCtx = (msg: string) => void;
const ToastContext = createContext<ToastCtx>(() => {});
export const useToast = () => useContext(ToastContext);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [msg, setMsg] = useState<string | null>(null);
  const show = useCallback((m: string) => { setMsg(m); window.setTimeout(() => setMsg(null), 2600); }, []);
  return (
    <ToastContext.Provider value={show}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-24 z-[60] grid justify-items-center px-4 md:bottom-6" role="status" aria-live="polite">
        <AnimatePresence>
          {msg && (
            <motion.div initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ opacity: 0 }}
              className="flex items-center gap-3 rounded-field bg-ink px-4 py-3 text-paper shadow-float">
              <Check size={18} weight="bold" aria-hidden /> {msg}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}
