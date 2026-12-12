import { useState, type FormEvent } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { CaretLeft, CaretRight, Plus, Recycle, ShoppingCartSimple, Trash } from "@phosphor-icons/react";
import { ChooseListSheet } from "@/components/ChooseList";
import { Button, Card, Chip, Field, IconButton, LinkButton, PageHeader, ProductThumb, Row, Segmented, Select, Skeleton, Switch, cx, useToast } from "@/components/ui";
import { useErrorText } from "@/lib/errors";
import { addDays, longDate, shortDate, todayIso, weekdayLabel } from "@/lib/format";
import { useHousehold } from "@/lib/household";
import { generateList, habitsKey, plannerKey, removeMeal, saveHabits, setMeal, useHabits, useLeftovers, useRecipes, useWeek, type Habits as HabitsData, type MealName, type Slot } from "@/lib/recipes";
import { listsKey } from "@/lib/shopping";

const meals: MealName[] = ["morning", "noon", "evening"];
const mealLabel: Record<MealName, string> = { morning: "Morning", noon: "Noon", evening: "Evening" };
const Alert = ({ text }: { text: string }) => <p role="alert" className="rounded-field bg-clay-soft p-3 text-sm font-semibold text-up">{text}</p>;

/** Lundi de la semaine d'une date. */
function mondayOf(day: string) {
  const weekday = (new Date(day).getUTCDay() + 6) % 7;
  return addDays(day, -weekday);
}

/* ───────── Planning de la semaine ───────── */
export function Planner() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const errorText = useErrorText();
  const [start, setStart] = useState<string | undefined>();
  const week = useWeek(start);
  const habits = useHabits();
  const [choosing, setChoosing] = useState(false);
  const [error, setError] = useState("");
  const today = todayIso();

  if (week.isPending) return <div role="status" aria-label={t("Loading")} className="grid gap-3"><Skeleton className="h-10 w-1/2" /><Skeleton className="h-40" /></div>;
  if (week.isError) return <div role="alert" className="grid justify-items-start gap-3 rounded-card bg-clay-soft p-4"><p className="font-semibold">{t("We couldn't load your meal plan")}</p><Button onClick={() => void week.refetch()}>{t("Try again")}</Button></div>;
  const w = week.data;
  const find = (d: string, m: MealName) => w.slots.find((s) => s.day === d && s.meal === m);
  const shown = (s: Slot) => s.name;
  // Habitude du foyer : ce repas se prend ailleurs (cantine, travail…) ; on peut quand même en prévoir un.
  const away = (m: MealName) => habits.data?.meals_home?.[m] === false;
  const dayKcal = (d: string) => {
    const day = w.kcal_by_day?.[d];
    return day?.kcal ? <span className="ml-auto block font-body text-xs font-normal text-ink-2">{day.unknown ? `≈ ${day.kcal} kcal +` : `≈ ${day.kcal} kcal`}</span> : null;
  };

  async function generate(listId: number | null, name: string, open: boolean) {
    setError("");
    try {
      const r = await generateList({ start: w.start, list_id: listId, name });
      await qc.invalidateQueries({ queryKey: listsKey });
      setChoosing(false);
      toast(r.added === 1 ? t("1 item added to {{name}}", { name: r.name }) : t("{{n}} items added to {{name}}", { n: r.added, name: r.name }));
      if (open) nav(`/lists/${r.list_id}`);
    } catch (e) {
      setChoosing(false);
      setError(errorText(e));
    }
  }

  return (
    <div>
      <PageHeader title={t("Meal planner")} subtitle={`${shortDate(w.days[0])} – ${shortDate(w.days[6])}`}
        actions={<>
          <LinkButton to="/menus" variant="secondary">{t("Prepare menus")}</LinkButton>
          <IconButton label={t("Previous week")} className="size-11 border border-line" onClick={() => setStart(addDays(w.start, -7))}><CaretLeft size={18} /></IconButton>
          <IconButton label={t("Next week")} className="size-11 border border-line" onClick={() => setStart(addDays(w.start, 7))}><CaretRight size={18} /></IconButton>
          <Button onClick={() => setChoosing(true)}><ShoppingCartSimple size={18} aria-hidden />{t("Generate shopping list")}</Button>
        </>} />
      {error && <div className="mb-3"><Alert text={error} /></div>}
      {w.kcal_target && <p className="mb-3 text-sm text-ink-2">{t("Guideline: {{kcal}} kcal per day", { kcal: w.kcal_target })}</p>}
      {/* Téléphone : une carte par jour, repas empilés (pas de tableau à faire défiler) */}
      <div className="grid gap-3 md:hidden">
        {w.days.map((d) => (
          <section key={d} aria-label={weekdayLabel(d)} className={cx("rounded-card border bg-surface p-3 shadow-soft", d === today ? "border-clay" : "border-line")}>
            <h2 className="mb-1 flex items-center gap-2 font-heading text-lg">{weekdayLabel(d)}{d === today && <Chip tone="clay" className="text-xs">{t("Today")}</Chip>}{dayKcal(d)}</h2>
            {meals.map((m) => {
              const s = find(d, m);
              return (
                <Link key={m} to={`/planner/${d}/${m}`} className="flex min-h-14 items-center gap-3 border-t border-dashed border-line py-2">
                  <span className="w-14 shrink-0 text-xs font-semibold uppercase tracking-wide text-ink-2">{t(mealLabel[m])}</span>
                  {s ? (
                    <>
                      <ProductThumb src={s.image_url} size={36} emoji="🍽️" />
                      <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{shown(s)}</span>
                        <span className="flex items-center gap-1 text-xs text-ink-2">{t("{{n}} people", { n: s.people })}{s.leftovers > 0 && <><Recycle size={12} aria-hidden /> {s.leftovers}</>}{s.from_leftovers && <Recycle size={12} aria-label={t("Leftovers")} />}</span></span>
                    </>
                  ) : away(m) ? <span className="flex-1 text-sm italic text-ink-2">{t("Not at home")}</span>
                    : <span className="flex flex-1 items-center gap-1 text-ink-2"><Plus size={16} aria-hidden />{t("Add a meal")}</span>}
                </Link>
              );
            })}
          </section>
        ))}
      </div>
      <div className="hidden overflow-x-auto pb-2 md:block">
        <table className="w-full min-w-[44rem] border-separate border-spacing-2 text-left">
          <caption className="sr-only">{t("Weekly meal plan")}</caption>
          <thead><tr><th className="w-20" />{w.days.map((d) => <th key={d} scope="col" className={cx("rounded-field py-2 text-center font-heading text-base", d === today && "bg-clay-soft")}>{weekdayLabel(d)}{dayKcal(d)}</th>)}</tr></thead>
          <tbody>
            {meals.map((m) => (
              <tr key={m}><th scope="row" className="text-sm font-semibold text-ink-2">{t(mealLabel[m])}</th>
                {w.days.map((d) => {
                  const s = find(d, m);
                  return (
                    <td key={d} className="align-top">
                      <Link to={`/planner/${d}/${m}`} aria-label={`${weekdayLabel(d)} ${t(mealLabel[m])}${s ? ` ${shown(s)}` : ""}`}
                        className={cx("block min-h-24 rounded-field border-2 p-2 text-sm transition hover:shadow-lift", s ? "border-transparent bg-surface shadow-soft" : "border-dashed border-line text-ink-2")}>
                        {s ? (<><span className="block font-semibold leading-tight">{shown(s)}</span>
                          <span className="mt-1 flex items-center gap-1 text-xs text-ink-2">{s.people}{(s.leftovers > 0 || s.from_leftovers) && <Recycle size={12} aria-label={t("Leftovers")} />}</span></>)
                          : away(m) ? <span className="mt-6 block text-center text-xs italic">{t("Not at home")}</span> : <Plus size={18} className="mx-auto mt-6" aria-hidden />}
                      </Link>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ChooseListSheet open={choosing} onClose={() => setChoosing(false)} onChoose={(l) => generate(l.id, "", false)} onNew={(name) => generate(null, name, true)} />
    </div>
  );
}

/* ───────── Éditer un repas ───────── */
export function MealEdit() {
  const { t } = useTranslation();
  const { day = todayIso(), meal = "evening" } = useParams();
  const week = useWeek(mondayOf(day));
  const recipes = useRecipes();
  const household = useHousehold();
  if (week.isPending || recipes.isPending || household.isPending) return <div role="status" aria-label={t("Loading")}><Skeleton className="h-40" /></div>;
  const slot = week.data?.slots.find((s) => s.day === day && s.meal === meal);
  const people = household.data?.people_count ?? 2;
  return <MealForm key={`${day}-${meal}-${slot?.name ?? ""}`} day={day} meal={meal as MealName} slot={slot} recipes={recipes.data ?? []} defaultPeople={people} />;
}

function MealForm({ day, meal, slot, recipes, defaultPeople }: { day: string; meal: MealName; slot?: Slot; recipes: { id: number; name: string }[]; defaultPeople: number }) {
  const { t } = useTranslation();
  const nav = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const errorText = useErrorText();
  const [params] = useSearchParams();
  const leftovers = useLeftovers(day);
  const preset = params.get("recipe") ?? "";
  const [source, setSource] = useState<"recipe" | "free">(slot && !slot.recipe_id ? "free" : "recipe");
  const [recipeId, setRecipeId] = useState(slot?.recipe_id ? String(slot.recipe_id) : preset);
  const [label, setLabel] = useState(slot && !slot.recipe_id ? slot.name : "");
  const [people, setPeople] = useState(slot?.people ?? defaultPeople);
  const [extra, setExtra] = useState((slot?.leftovers ?? 0) > 0);
  const [fromLeftovers, setFromLeftovers] = useState(slot?.from_leftovers ?? false);
  const [repeat, setRepeat] = useState(false);
  const [fieldError, setFieldError] = useState("");
  const [error, setError] = useState("");

  async function run(fn: () => Promise<unknown>) {
    setError("");
    try {
      await fn();
      await qc.invalidateQueries({ queryKey: plannerKey });
      nav("/planner");
    } catch (e) {
      setError(errorText(e));
    }
  }
  function save(e: FormEvent) {
    e.preventDefault();
    if (source === "recipe" && !recipeId) return setFieldError(t("Choose a recipe"));
    if (source === "free" && !label.trim()) return setFieldError(t("Name the dish"));
    setFieldError("");
    void run(async () => {
      await setMeal(day, meal, { recipe_id: source === "recipe" ? Number(recipeId) : null, label: source === "free" ? label.trim() : "", people, leftovers: extra ? 1 : 0, from_leftovers: source === "recipe" && fromLeftovers, repeat });
      toast(t("Meal saved"));
    });
  }

  return (
    <div className="mx-auto max-w-xl">
      <PageHeader back="/planner" title={t(mealLabel[meal] ?? "Meal")} subtitle={longDate(day)} />
      <Card>
        <form className="grid gap-4" onSubmit={save} noValidate>
          {error && <Alert text={error} />}
          <Segmented label={t("Kind of dish")} value={source} onChange={(v) => { setSource(v); setFieldError(""); }} options={[{ value: "recipe", label: t("From a recipe") }, { value: "free", label: t("Free text") }]} />
          {source === "recipe" ? (
            <div className="grid gap-1">
              <Select label={t("Recipe")} value={recipeId} onChange={(e) => { setRecipeId(e.target.value); setFromLeftovers(false); setFieldError(""); }}>
                <option value="">{t("Choose a recipe")}</option>
                {recipes.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </Select>
              {fieldError && <span className="text-xs font-semibold text-up">{fieldError}</span>}
            </div>
          ) : <Field label={t("Dish")} maxLength={200} value={label} onChange={(e) => setLabel(e.target.value)} error={fieldError} />}
          {!!leftovers.data?.length && (
            <div className="grid gap-2">
              <p className="text-sm font-semibold">{t("Leftovers available")}</p>
              <div className="flex flex-wrap gap-2">{leftovers.data.map((l) => {
                const on = fromLeftovers && recipeId === String(l.recipe_id);
                return <button key={`${l.day}-${l.meal}`} type="button" aria-pressed={on} aria-label={t("Use leftovers: {{name}}", { name: l.name })} onClick={() => { setSource("recipe"); setRecipeId(String(l.recipe_id)); setFromLeftovers(!on); }} className={cx("inline-flex min-h-11 items-center gap-2 rounded-full border-2 px-4 text-sm font-semibold", on ? "border-sage bg-sage-soft" : "border-line bg-surface")}><Recycle size={16} aria-hidden />{l.name} · {l.portions}</button>;
              })}</div>
            </div>
          )}
          <div className="flex items-center justify-between"><span className="font-semibold">{t("People")}</span><div className="flex items-center gap-3"><IconButton label={t("Fewer")} className="size-11 border border-line" disabled={people <= 1} onClick={() => setPeople(people - 1)}>−</IconButton><span className="tnum w-6 text-center font-heading text-2xl">{people}</span><IconButton label={t("More")} className="size-11 border border-line" onClick={() => setPeople(people + 1)}>+</IconButton></div></div>
          <Row><div className="min-w-0 flex-1"><p className="font-semibold">{t("Plan for leftovers")}</p><p className="text-sm text-ink-2">{t("One extra portion, offered for the next meals.")}</p></div><Switch label={t("Plan for leftovers")} checked={extra} onChange={setExtra} /></Row>
          <Row><div className="min-w-0 flex-1"><p className="font-semibold">{t("Repeat every week")}</p><p className="text-sm text-ink-2">{t("The next 3 weeks, without replacing a planned meal.")}</p></div><Switch label={t("Repeat every week")} checked={repeat} onChange={setRepeat} /></Row>
          <div className="flex flex-wrap justify-end gap-3">
            {slot && <Button variant="ghost" onClick={() => void run(() => removeMeal(day, meal))}><Trash size={18} aria-hidden />{t("Remove this meal")}</Button>}
            <Button variant="ghost" onClick={() => nav("/planner")}>{t("Cancel")}</Button>
            <Button type="submit">{t("Save meal")}</Button>
          </div>
        </form>
      </Card>
    </div>
  );
}

/* ───────── Habitudes du foyer ───────── */
export function Habits() {
  const { t } = useTranslation();
  const habits = useHabits();
  if (habits.isPending) return <div role="status" aria-label={t("Loading")}><Skeleton className="h-40" /></div>;
  if (habits.isError) return <div role="alert" className="grid justify-items-start gap-3 rounded-card bg-clay-soft p-4"><p className="font-semibold">{t("We couldn't load your habits")}</p><Button onClick={() => void habits.refetch()}>{t("Try again")}</Button></div>;
  return <HabitsForm initial={habits.data} />;
}

function HabitsForm({ initial }: { initial: HabitsData }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const toast = useToast();
  const errorText = useErrorText();
  const [home, setHome] = useState(initial.meals_home);
  const [days, setDays] = useState(initial.shopping_days);
  const [portions, setPortions] = useState(String(initial.portions));
  const [country, setCountry] = useState(initial.country ?? "France");
  const [kcal, setKcal] = useState(String(initial.kcal_target ?? 2000));
  const [kcalError, setKcalError] = useState("");
  const [portionError, setPortionError] = useState("");
  const [error, setError] = useState("");
  const all = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

  async function save() {
    const n = Number(portions.trim().replace(",", "."));
    if (!portions.trim() || Number.isNaN(n) || n <= 0 || n > 10) return setPortionError(t("Enter a number above 0"));
    setPortionError("");
    const target = Number(kcal.trim());
    if (!Number.isInteger(target) || target < 500 || target > 10000) return setKcalError(t("Enter a number from 500 to 10000"));
    setKcalError("");
    setError("");
    try {
      await saveHabits({ meals_home: home, shopping_days: days, portions: n, country: country.trim() || "France", kcal_target: target });
      await qc.invalidateQueries({ queryKey: habitsKey });
      toast(t("Habits saved"));
    } catch (e) {
      setError(errorText(e));
    }
  }

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader back="/settings" title={t("Household habits")} subtitle={t("The next-trip suggestion uses these.")} />
      {error && <div className="mb-3"><Alert text={error} /></div>}
      <Card className="grid gap-1 py-2">
        <h2 className="px-1 pb-1 text-xl">{t("Meals eaten at home")}</h2>
        {meals.map((m) => <Row key={m}><span className="flex-1 font-semibold">{t(mealLabel[m])}</span><Switch label={t(mealLabel[m])} checked={home[m]} onChange={(v) => setHome({ ...home, [m]: v })} /></Row>)}
      </Card>
      <Card className="mt-4 grid gap-3">
        <h2 className="text-xl">{t("Usual shopping days")}</h2>
        <div className="flex flex-wrap gap-2">{all.map((d) => { const on = days.includes(d); return (
          <button key={d} type="button" aria-pressed={on} onClick={() => setDays(on ? days.filter((x) => x !== d) : [...days, d])} className={cx("min-h-11 min-w-14 rounded-full border-2 px-3 font-semibold transition active:scale-95", on ? "border-clay bg-clay-soft" : "border-line bg-surface")}>{t(d)}</button>); })}</div>
        <Field label={t("Average portions per person")} inputMode="decimal" value={portions} onChange={(e) => setPortions(e.target.value)} error={portionError} />
        <Field label={t("Calorie guideline per person per day")} inputMode="numeric" hint={t("A simple guide, to adjust as you like.")} value={kcal} onChange={(e) => setKcal(e.target.value)} error={kcalError} />
        <Field label={t("Your country")} hint={t("Ready-made dishes are only tolerated when made here.")} value={country} onChange={(e) => setCountry(e.target.value)} />
      </Card>
      <div className="mt-4 flex justify-end"><Button onClick={() => void save()}>{t("Save")}</Button></div>
    </div>
  );
}
