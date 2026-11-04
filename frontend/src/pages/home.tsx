import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Barcode, CaretRight, Sparkle, WarningCircle, Clock } from "@phosphor-icons/react";
import { Card, Chip, LinkButton, ProductPic, SectionTitle, Trend, Row } from "@/components/ui";
import { lists, stock, productById, trendFor, recipes, plan, nextTrip, stores } from "@/data/mock";
import { moreLinks } from "@/layout/Shell";
import { useUser } from "@/lib/auth";
import { longDate } from "@/lib/format";

export function Home() {
  const { t } = useTranslation();
  const user = useUser();
  const list = lists[0];
  const done = list.items.filter((i) => i.checked).length;
  const expiring = stock.filter((s) => s.expires && s.expires <= "2026-11-08");
  const low = stock.filter((s) => s.qty <= s.min && s.min > 0);
  const drops = [["pasta", "centre"], ["yogurt", "nord"]].map(([p, s]) => ({ p: productById(p)!, ...trendFor(p, s), store: stores.find((x) => x.id === s)! })).filter((d) => d.dir === "down");
  const meal = plan["2026-11-04"]?.evening;
  const recipe = recipes.find((r) => r.id === meal?.recipeId);
  return (
    <div className="grid gap-6">
      <header>
        <p className="text-ink-2">{longDate("2026-11-04")}</p>
        <h1 className="text-4xl md:text-5xl">{t("Hello, {{name}}", { name: (user.name || user.email.split("@")[0]).trim().split(/\s+/)[0] })} <span aria-hidden>👋</span></h1>
      </header>

      <div className="grid gap-4 md:grid-cols-2">
        <Link to={`/lists/${list.id}`} className="group block">
          <Card className="h-full transition group-hover:shadow-lift">
            <div className="flex items-start justify-between"><h2 className="text-xl">{list.name}</h2><CaretRight size={20} className="text-ink-2" /></div>
            <p className="mt-1 text-ink-2">{t("{{done}} of {{total}} items in the basket", { done, total: list.items.length })}</p>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-valuenow={done} aria-valuemax={list.items.length}><div className="h-full rounded-full bg-sage transition-all" style={{ width: `${(done / list.items.length) * 100}%` }} /></div>
            <div className="mt-3 flex gap-2"><Chip tone="sage">{t("Shared")}</Chip><Chip>{stores.find((s) => s.id === list.storeId)?.name}</Chip></div>
          </Card>
        </Link>

        <Card className="border-transparent bg-saffron text-on-saffron">
          <div className="flex items-center gap-2 text-sm font-bold"><Sparkle weight="fill" size={18} /> {t("Suggested next trip")}</div>
          <p className="mt-2 font-heading text-2xl font-semibold">{longDate(nextTrip.date)}</p>
          <p className="mt-1">{t("Save about {{amount}} at {{store}}", { amount: nextTrip.savings.toFixed(2) + " €", store: stores.find((s) => s.id === nextTrip.store)?.name })}</p>
          <LinkButton to="/next-trip" variant="secondary" className="mt-4 border-transparent">{t("See why")}</LinkButton>
        </Card>
      </div>

      <section aria-labelledby="att">
        <SectionTitle>{t("Needs your attention")}</SectionTitle>
        <Card className="py-1">
          {expiring.map((s) => { const p = productById(s.productId)!; return (
            <Row key={s.id} to={`/stock/${s.id}`}><ProductPic emoji={p.emoji} size={44} /><span className="flex-1 font-semibold">{t(p.name)}</span><Chip tone="up"><Clock size={14} />{t("Expires {{date}}", { date: longDate(s.expires!) })}</Chip></Row>); })}
          {low.map((s) => { const p = productById(s.productId)!; return (
            <Row key={s.id} to={`/stock/${s.id}`}><ProductPic emoji={p.emoji} size={44} /><span className="flex-1 font-semibold">{t(p.name)}</span><Chip tone="clay"><WarningCircle size={14} />{t("Low stock")}</Chip></Row>); })}
        </Card>
      </section>

      <div className="grid gap-4 md:grid-cols-2">
        <section>
          <SectionTitle action={<Link to="/products/pasta/prices" className="tap text-sm font-semibold text-clay">{t("All prices")}</Link>}>{t("Price drops")}</SectionTitle>
          <Card className="py-1">
            {drops.map((d) => (
              <Row key={d.p.id} to={`/products/${d.p.id}`}><ProductPic emoji={d.p.emoji} size={44} />
                <div className="flex-1"><p className="font-semibold">{t(d.p.name)}</p><p className="text-sm text-ink-2">{d.store.name}</p></div><Trend dir={d.dir} pct={d.pct} /></Row>
            ))}
          </Card>
        </section>
        <section>
          <SectionTitle action={<Link to="/planner" className="tap text-sm font-semibold text-clay">{t("Planner")}</Link>}>{t("Tonight")}</SectionTitle>
          {recipe && (
            <Link to={`/recipes/${recipe.id}`}><Card className="flex items-center gap-4 transition hover:shadow-lift"><ProductPic emoji={recipe.emoji} size={64} />
              <div><h3 className="text-lg">{t(recipe.name)}</h3><p className="text-ink-2">{t("{{n}} people · {{min}} min", { n: meal!.people, min: recipe.minutes })}</p></div></Card></Link>
          )}
        </section>
      </div>

      <LinkButton to="/scan" variant="spark" className="md:hidden"><Barcode size={22} /> {t("Scan a product")}</LinkButton>
    </div>
  );
}

export function More() {
  const { t } = useTranslation();
  return (
    <div>
      <h1 className="mb-5 text-4xl">{t("More")}</h1>
      <Card className="py-1">
        {moreLinks.map((l) => <Row key={l.to} to={l.to}><l.icon size={24} className="text-clay" aria-hidden /><span className="flex-1 text-lg font-semibold">{t(l.label)}</span><CaretRight size={18} className="text-ink-2" /></Row>)}
      </Card>
    </div>
  );
}
