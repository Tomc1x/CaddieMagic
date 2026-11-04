import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Clock, Fire, Users, Plus, Check, X, CalendarPlus, CookingPot, Trash } from "@phosphor-icons/react";
import { Button, Card, Chip, EmptyState, Field, IconButton, LinkButton, PageHeader, ProductPic, Row, SectionTitle, Segmented, Switch, useToast, cx } from "@/components/ui";
import { recipes, utensilList, type Recipe } from "@/data/mock";

const feasibility = (r: Recipe) => r.ingredients.filter((i) => i.have).length / r.ingredients.length;

/* ───────── Recettes suggérées ───────── */
export function Recipes() {
  const { t } = useTranslation();
  const [mode, setMode] = useState<"can" | "all">("can");
  const [quick, setQuick] = useState(false);
  const mine = ["Large pot", "Pan", "Oven"];
  const list = recipes
    .filter((r) => r.utensils.every((u) => mine.includes(u)))
    .filter((r) => !quick || r.minutes <= 20)
    .filter((r) => mode === "all" || feasibility(r) >= 0.5)
    .sort((a, b) => feasibility(b) - feasibility(a));
  return (
    <div>
      <PageHeader title={t("Recipes")} subtitle={t("Based on what's in your kitchen")} actions={<LinkButton to="/recipes/new" variant="secondary"><Plus size={18} />{t("New recipe")}</LinkButton>} />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Segmented label={t("Show")} value={mode} onChange={setMode} options={[{ value: "can", label: t("I can cook") }, { value: "all", label: t("All recipes") }]} />
        <label className="flex min-h-10 items-center gap-2 font-semibold"><Switch checked={quick} onChange={setQuick} label={t("Under 20 minutes")} />{t("Under 20 min")}</label>
      </div>
      {list.length === 0 && <EmptyState emoji="🍳" title={t("No recipe matches")} text={t("Try another filter, or restock a few basics.")} />}
      <div className="grid gap-4 md:grid-cols-2">
        {list.map((r) => {
          const pct = Math.round(feasibility(r) * 100);
          return (
            <Link key={r.id} to={`/recipes/${r.id}`}>
              <Card className="grid gap-3 transition hover:shadow-lift">
                <div className="flex items-center gap-4"><ProductPic emoji={r.emoji} size={72} />
                  <div className="min-w-0 flex-1"><h2 className="text-xl">{t(r.name)}</h2>
                    <p className="flex flex-wrap gap-x-3 text-sm text-ink-2"><span className="inline-flex items-center gap-1"><Clock size={14} />{r.minutes} min</span><span className="inline-flex items-center gap-1"><Fire size={14} />{r.kcal} kcal</span><span className="inline-flex items-center gap-1"><Users size={14} />{r.servings}</span></p></div></div>
                <div><div className="mb-1 flex justify-between text-sm"><span className="font-semibold">{t("{{have}} of {{total}} ingredients at home", { have: r.ingredients.filter((i) => i.have).length, total: r.ingredients.length })}</span><span className="tnum text-ink-2">{pct}%</span></div>
                  <div className="h-2 rounded-full bg-surface-2"><div className={cx("h-full rounded-full", pct === 100 ? "bg-sage" : "bg-saffron")} style={{ width: `${pct}%` }} /></div></div>
              </Card>
            </Link>
          );
        })}
      </div>
    </div>
  );
}

/* ───────── Détail ───────── */
export function RecipeDetail() {
  const { t } = useTranslation();
  const { id } = useParams();
  const toast = useToast();
  const r = recipes.find((x) => x.id === id) ?? recipes[0];
  const [servings, setServings] = useState(r.servings);
  const missing = r.ingredients.filter((i) => !i.have);
  const scale = (q: string) => q.replace(/[\d.]+/, (n) => String(+(parseFloat(n) * (servings / r.servings)).toFixed(1)));
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader back="/recipes" title={t(r.name)} subtitle={`${r.minutes} min · ${r.kcal} kcal · ${r.source}`} />
      <div className="mb-4 flex flex-wrap items-center gap-4">
        <ProductPic emoji={r.emoji} size={88} />
        <div className="flex items-center gap-3"><span className="font-semibold">{t("Servings")}</span>
          <IconButton label={t("Fewer")} className="size-11 border border-line" onClick={() => setServings(Math.max(1, servings - 1))}>−</IconButton><span className="tnum w-6 text-center font-heading text-2xl">{servings}</span><IconButton label={t("More")} className="size-11 border border-line" onClick={() => setServings(servings + 1)}>+</IconButton></div>
        {r.utensils.map((u) => <Chip key={u}><CookingPot size={14} />{t(u)}</Chip>)}
      </div>
      <Card className="py-1">
        {r.ingredients.map((i) => (
          <Row key={i.name}><span className={cx("grid size-7 place-items-center rounded-full", i.have ? "bg-sage-soft text-sage" : "bg-clay-soft text-up")}>{i.have ? <Check size={16} weight="bold" /> : <X size={16} weight="bold" />}</span>
            <span className="flex-1 font-medium">{t(i.name)}</span><span className="tnum text-ink-2">{scale(i.qty)}</span><span className="sr-only">{i.have ? t("In stock") : t("Missing")}</span></Row>
        ))}
      </Card>
      <div className="mt-4 flex flex-wrap gap-3">
        <Button disabled={!missing.length} onClick={() => toast(t("{{n}} items added to Saturday shop", { n: missing.length }))}><Plus size={18} />{t("Add {{n}} missing to list", { n: missing.length })}</Button>
        <LinkButton variant="secondary" to="/planner/2026-11-06/evening"><CalendarPlus size={18} />{t("Plan this meal")}</LinkButton>
        <Button variant="spark" onClick={() => toast(t("Enjoy! Ingredients removed from stock"))}>{t("I cooked it")}</Button>
      </div>
      <SectionTitle>{t("Method")}</SectionTitle>
      <ol className="grid gap-3">{r.steps.map((s, i) => <li key={i} className="flex gap-4"><span className="grid size-9 shrink-0 place-items-center rounded-galet bg-clay-soft font-heading text-lg font-semibold">{i + 1}</span><p className="pt-1">{t(s)}</p></li>)}</ol>
    </div>
  );
}

/* ───────── Création ───────── */
export function RecipeForm() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const toast = useToast();
  const [ing, setIng] = useState([{ n: "", q: "" }]);
  const [steps, setSteps] = useState([""]);
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader back title={t("New recipe")} />
      <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); toast(t("Recipe saved")); nav("/recipes"); }}>
        <Field label={t("Recipe name")} /><div className="grid grid-cols-2 gap-3"><Field label={t("Servings")} inputMode="numeric" defaultValue="4" /><Field label={t("Time (min)")} inputMode="numeric" /></div>
        <SectionTitle>{t("Ingredients")}</SectionTitle>
        {ing.map((x, i) => (
          <div key={i} className="grid grid-cols-[1fr_6rem_auto] items-end gap-2"><div className="min-w-0"><Field label={t("Ingredient")} value={x.n} onChange={(e) => setIng(ing.map((y, j) => (j === i ? { ...y, n: e.target.value } : y)))} /></div>
            <div className="min-w-0"><Field label={t("Quantity")} value={x.q} onChange={(e) => setIng(ing.map((y, j) => (j === i ? { ...y, q: e.target.value } : y)))} /></div>
            <IconButton label={t("Remove")} onClick={() => setIng(ing.filter((_, j) => j !== i))}><Trash size={20} /></IconButton></div>
        ))}
        <Button variant="secondary" onClick={() => setIng([...ing, { n: "", q: "" }])}><Plus size={18} />{t("Add an ingredient")}</Button>
        <SectionTitle>{t("Method")}</SectionTitle>
        {steps.map((s, i) => <Field key={i} label={t("Step {{n}}", { n: i + 1 })} value={s} onChange={(e) => setSteps(steps.map((y, j) => (j === i ? e.target.value : y)))} />)}
        <Button variant="secondary" onClick={() => setSteps([...steps, ""])}><Plus size={18} />{t("Add a step")}</Button>
        <div className="flex justify-end gap-3"><Button variant="ghost" onClick={() => nav(-1)}>{t("Cancel")}</Button><Button type="submit">{t("Save recipe")}</Button></div>
      </form>
    </div>
  );
}

/* ───────── Ustensiles ───────── */
export function Utensils() {
  const { t } = useTranslation();
  const toast = useToast();
  const [mine, setMine] = useState<string[]>(["Large pot", "Pan", "Oven"]);
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader back="/settings" title={t("Utensils")} subtitle={t("Recipes are filtered to what you can cook.")} />
      <Card className="py-1">{utensilList.map((u) => (
        <Row key={u}><span className="flex-1 font-semibold">{t(u)}</span><Switch label={t(u)} checked={mine.includes(u)} onChange={(v) => setMine(v ? [...mine, u] : mine.filter((x) => x !== u))} /></Row>))}</Card>
      <div className="mt-4 flex justify-end"><Button onClick={() => toast(t("Utensils saved"))}>{t("Save")}</Button></div>
    </div>
  );
}
