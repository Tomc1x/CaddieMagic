import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ShoppingCartSimple, Recycle, Plus } from "@phosphor-icons/react";
import { Button, Card, Chip, Field, PageHeader, Segmented, Select, Switch, Row, useToast, cx } from "@/components/ui";
import { plan, planDays, recipes } from "@/data/mock";
import { longDate } from "@/lib/format";

const meals = ["morning", "noon", "evening"] as const;
const mealLabel = { morning: "Morning", noon: "Noon", evening: "Evening" };
const weekday = (iso: string) => new Intl.DateTimeFormat(document.documentElement.lang === "fr" ? "fr-FR" : "en-GB", { weekday: "short", day: "numeric", timeZone: "UTC" }).format(new Date(iso));

/* ───────── Planning de la semaine ───────── */
export function Planner() {
  const { t } = useTranslation();
  const toast = useToast();
  return (
    <div>
      <PageHeader title={t("Meal planner")} subtitle={t("2 – 8 November")} actions={<Button onClick={() => toast(t("9 ingredients added to Saturday shop"))}><ShoppingCartSimple size={18} />{t("Generate shopping list")}</Button>} />
      {/* Téléphone : une carte par jour, repas empilés (pas de tableau à faire défiler) */}
      <div className="grid gap-3 md:hidden">
        {planDays.map((d) => (
          <section key={d} aria-label={weekday(d)} className={cx("rounded-card border bg-surface p-3 shadow-soft", d === "2026-11-04" ? "border-clay" : "border-line")}>
            <h2 className="mb-1 flex items-center gap-2 font-heading text-lg">{weekday(d)}{d === "2026-11-04" && <Chip tone="clay" className="text-xs">{t("Today")}</Chip>}</h2>
            {meals.map((m) => {
              const meal = plan[d]?.[m]; const r = recipes.find((x) => x.id === meal?.recipeId);
              return (
                <Link key={m} to={`/planner/${d}/${m}`} className="flex min-h-14 items-center gap-3 border-t border-dashed border-line py-2">
                  <span className="w-14 shrink-0 text-xs font-semibold uppercase tracking-wide text-ink-2">{t(mealLabel[m])}</span>
                  {meal ? (
                    <>
                      <span aria-hidden className="text-2xl">{r?.emoji ?? "🍽️"}</span>
                      <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{r ? t(r.name) : t(meal.label ?? "")}</span>
                        <span className="flex items-center gap-1 text-xs text-ink-2">{t("{{n}} people", { n: meal.people })}{meal.leftovers ? <><Recycle size={12} aria-hidden /> {meal.leftovers}</> : null}</span></span>
                    </>
                  ) : <span className="flex flex-1 items-center gap-1 text-ink-2"><Plus size={16} aria-hidden />{t("Add a meal")}</span>}
                </Link>
              );
            })}
          </section>
        ))}
      </div>
      <div className="hidden overflow-x-auto pb-2 md:block">
        <table className="w-full min-w-[44rem] border-separate border-spacing-2 text-left">
          <caption className="sr-only">{t("Weekly meal plan")}</caption>
          <thead><tr><th className="w-20" />{planDays.map((d) => <th key={d} scope="col" className={cx("rounded-field py-2 text-center font-heading text-base", d === "2026-11-04" && "bg-clay-soft")}>{weekday(d)}</th>)}</tr></thead>
          <tbody>
            {meals.map((m) => (
              <tr key={m}><th scope="row" className="text-sm font-semibold text-ink-2">{t(mealLabel[m])}</th>
                {planDays.map((d) => {
                  const meal = plan[d]?.[m]; const r = recipes.find((x) => x.id === meal?.recipeId);
                  return (
                    <td key={d} className="align-top">
                      <Link to={`/planner/${d}/${m}`} aria-label={`${weekday(d)} ${t(mealLabel[m])}`}
                        className={cx("block min-h-24 rounded-field border-2 p-2 text-sm transition hover:shadow-lift", meal ? "border-transparent bg-surface shadow-soft" : "border-dashed border-line text-ink-2")}>
                        {meal ? (<><span aria-hidden className="text-xl">{r?.emoji ?? "🍽️"}</span><span className="mt-1 block font-semibold leading-tight">{r ? t(r.name) : t(meal.label ?? "")}</span>
                          <span className="mt-1 flex items-center gap-1 text-xs text-ink-2">{meal.people} · {meal.leftovers ? <Recycle size={12} aria-label={t("Leftovers")} /> : null}{meal.leftovers ? meal.leftovers : ""}</span></>) : <Plus size={18} className="mx-auto mt-6" aria-label={t("Add a meal")} />}
                      </Link>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ───────── Éditer un repas ───────── */
export function MealEdit() {
  const { t } = useTranslation();
  const { day = "2026-11-06", meal = "evening" } = useParams();
  const nav = useNavigate();
  const toast = useToast();
  const cur = plan[day]?.[meal as (typeof meals)[number]];
  const [source, setSource] = useState<"recipe" | "free">(cur?.label ? "free" : "recipe");
  const [people, setPeople] = useState(cur?.people ?? 2);
  const [left, setLeft] = useState(!!cur?.leftovers);
  const [repeat, setRepeat] = useState(false);
  return (
    <div className="mx-auto max-w-xl">
      <PageHeader back="/planner" title={t(mealLabel[meal as keyof typeof mealLabel] ?? "Meal")} subtitle={longDate(day)} />
      <Card className="grid gap-4">
        <Segmented label={t("Dish")} value={source} onChange={setSource} options={[{ value: "recipe", label: t("From a recipe") }, { value: "free", label: t("Free text") }]} />
        {source === "recipe" ? <Select label={t("Recipe")} defaultValue={cur?.recipeId}>{recipes.map((r) => <option key={r.id} value={r.id}>{r.emoji} {t(r.name)}</option>)}</Select> : <Field label={t("Dish")} defaultValue={cur?.label} />}
        <div className="flex items-center justify-between"><span className="font-semibold">{t("People")}</span><div className="flex items-center gap-3"><Button variant="secondary" aria-label={t("Fewer")} onClick={() => setPeople(Math.max(1, people - 1))}>−</Button><span className="tnum w-6 text-center font-heading text-2xl">{people}</span><Button variant="secondary" aria-label={t("More")} onClick={() => setPeople(people + 1)}>+</Button></div></div>
        <Row><div className="flex-1"><p className="font-semibold">{t("Plan for leftovers")}</p><p className="text-sm text-ink-2">{t("Extra portions appear in another meal.")}</p></div><Switch label={t("Plan for leftovers")} checked={left} onChange={setLeft} /></Row>
        <Row><div className="flex-1"><p className="font-semibold">{t("Repeat every week")}</p></div><Switch label={t("Repeat every week")} checked={repeat} onChange={setRepeat} /></Row>
        {left && <Chip tone="sage" className="w-fit"><Recycle size={14} />{t("1 portion for tomorrow's lunch")}</Chip>}
        <div className="flex justify-end gap-3"><Button variant="ghost" onClick={() => nav(-1)}>{t("Cancel")}</Button><Button onClick={() => { toast(t("Meal saved")); nav("/planner"); }}>{t("Save meal")}</Button></div>
      </Card>
    </div>
  );
}

/* ───────── Habitudes du foyer ───────── */
export function Habits() {
  const { t } = useTranslation();
  const toast = useToast();
  const [home, setHome] = useState<Record<string, boolean>>({ morning: true, noon: false, evening: true });
  const [days, setDays] = useState<string[]>(["Sat"]);
  const all = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader back="/settings" title={t("Household habits")} subtitle={t("The planner and the next-trip suggestion learn from these.")} />
      <Card className="grid gap-1 py-2">
        <h2 className="px-1 pb-1 text-xl">{t("Meals eaten at home")}</h2>
        {meals.map((m) => <Row key={m}><span className="flex-1 font-semibold">{t(mealLabel[m])}</span><Switch label={t(mealLabel[m])} checked={home[m]} onChange={(v) => setHome({ ...home, [m]: v })} /></Row>)}
      </Card>
      <Card className="mt-4 grid gap-3">
        <h2 className="text-xl">{t("Usual shopping days")}</h2>
        <div className="flex flex-wrap gap-2">{all.map((d) => { const on = days.includes(d); return (
          <button key={d} aria-pressed={on} onClick={() => setDays(on ? days.filter((x) => x !== d) : [...days, d])} className={cx("min-h-11 min-w-14 rounded-full border-2 px-3 font-semibold transition active:scale-95", on ? "border-clay bg-clay-soft" : "border-line bg-surface")}>{t(d)}</button>); })}</div>
        <Field label={t("Average portions per person")} inputMode="decimal" defaultValue="1" />
      </Card>
      <div className="mt-4 flex justify-end"><Button onClick={() => toast(t("Habits saved"))}>{t("Save")}</Button></div>
    </div>
  );
}
