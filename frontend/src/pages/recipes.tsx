import { useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { CalendarPlus, Check, Clock, CookingPot, DownloadSimple, Fire, LinkSimple, PencilSimple, Plus, Trash, Users, WarningCircle, X } from "@phosphor-icons/react";
import { IngredientLinkSheet, type LinkedProduct } from "@/components/IngredientLink";
import { PhotoField } from "@/components/PhotoField";
import { removePhoto, uploadPhoto } from "@/lib/photo";
import type { FoodRef } from "@/lib/foods";
import { ChooseListSheet } from "@/components/ChooseList";
import { MissingSheet, type Choices } from "@/components/MissingSheet";
import { Button, Card, Chip, EmptyState, Field, IconButton, LinkButton, PageHeader, ProductThumb, Row, SectionTitle, Segmented, Sheet, Skeleton, Switch, cx, useToast } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { useErrorText } from "@/lib/errors";
import { amount, amountLabel, todayIso } from "@/lib/format";
import { addUtensil, cookRecipe, createRecipe, deleteRecipe, deleteUtensil, importRecipe, recipesKey, recipeToList, setUtensil, updateRecipe, useOnlineRecipes, useRecipe, useRecipes, useUtensils, utensilsKey, type Recipe, type RecipeInput, type RecipeSummary } from "@/lib/recipes";
import { listKey, listsKey } from "@/lib/shopping";
import { parseQuantity, stockKey } from "@/lib/stock";
import { useDebounced } from "@/lib/useDebounced";

const Alert = ({ text }: { text: string }) => <p role="alert" className="rounded-field bg-clay-soft p-3 text-sm font-semibold text-up">{text}</p>;

/* ───────── Recettes ───────── */
export function Recipes() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const errorText = useErrorText();
  const [mode, setMode] = useState<"can" | "all">("can");
  const [quick, setQuick] = useState(false);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const q = useDebounced(text.trim());
  const recipes = useRecipes({ q, cookable: mode === "can" && !q, quick });
  // rien de cuisinable avec le stock actuel : on montre plutôt les recettes les plus proches de ce qu'on a
  const fallback = mode === "can" && !q && recipes.data?.length === 0;
  const closest = useRecipes({ q: "", cookable: false, quick }, fallback);
  const online = useOnlineRecipes(q);

  async function add(source: string, external_id: string) {
    setError("");
    try {
      const r = await importRecipe({ source, external_id });
      nav(`/recipes/${r.id}`);
    } catch (e) {
      setError(errorText(e));
    }
  }

  return (
    <div>
      <PageHeader title={t("Recipes")} subtitle={t("Based on what's in your kitchen")} actions={<LinkButton to="/recipes/new" variant="secondary"><Plus size={18} aria-hidden />{t("New recipe")}</LinkButton>} />
      <div className="mb-3"><Field label={t("Search recipes")} type="search" value={text} onChange={(e) => setText(e.target.value)} /></div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Segmented label={t("Show")} value={mode} onChange={setMode} options={[{ value: "can", label: t("I can cook") }, { value: "all", label: t("All recipes") }]} />
        <div className="flex min-h-11 items-center gap-2 font-semibold"><Switch checked={quick} onChange={setQuick} label={t("Under 20 minutes")} /><span aria-hidden>{t("Under 20 min")}</span></div>
      </div>
      {error && <div className="mb-3"><Alert text={error} /></div>}
      {recipes.isPending ? <div role="status" aria-label={t("Loading")} className="grid gap-3"><Skeleton className="h-28" /><Skeleton className="h-28" /></div> : recipes.isError ? (
        <div role="alert" className="grid justify-items-start gap-3 rounded-card bg-clay-soft p-4"><p className="font-semibold">{t("We couldn't load your recipes")}</p><Button onClick={() => void recipes.refetch()}>{t("Try again")}</Button></div>
      ) : fallback && closest.data?.length ? (
        <>
          <div role="status" className="mb-4 grid justify-items-start gap-2 rounded-card bg-surface-2 p-4">
            <p className="font-semibold">{t("Not enough at home yet to cook a recipe.")}</p>
            <p className="text-sm text-ink-2">{t("Here are the closest to what you have. Add your groceries to the stock to see more.")}</p>
            <Button variant="secondary" onClick={() => setMode("all")}>{t("See all recipes")}</Button>
          </div>
          <RecipeCards recipes={closest.data.slice(0, 20)} />
        </>
      ) : fallback && closest.isPending ? (
        <div role="status" aria-label={t("Loading")} className="grid gap-3"><Skeleton className="h-28" /><Skeleton className="h-28" /></div>
      ) : recipes.data.length === 0 ? (
        !online.data?.length && <EmptyState emoji="🍳" title={t("No recipe matches")} text={t("Search online, add your own, or restock a few basics.")} />
      ) : (
        <RecipeCards recipes={recipes.data} />
      )}
      {!!online.data?.length && (
        <>
          <SectionTitle>{t("Found online")}</SectionTitle>
          <Card className="py-1">
            {online.data.map((r) => (
              <Row key={`${r.source}-${r.external_id}`}>
                <ProductThumb src={r.image_url} size={48} emoji="🍳" />
                <span className="min-w-0 flex-1 font-semibold">{r.name}</span>
                {r.imported_id ? <LinkButton variant="ghost" className="min-h-11 px-4 text-sm" to={`/recipes/${r.imported_id}`}>{t("Open")}</LinkButton> : <IconButton label={t("Import {{name}}", { name: r.name })} className="size-11" onClick={() => void add(r.source, r.external_id)}><DownloadSimple size={20} /></IconButton>}
              </Row>
            ))}
          </Card>
        </>
      )}
    </div>
  );
}

function RecipeCards({ recipes }: { recipes: RecipeSummary[] }) {
  const { t } = useTranslation();
  return (
    <div className="grid gap-4 md:grid-cols-2">
          {recipes.map((r) => {
            const pct = r.total ? Math.round((r.have / r.total) * 100) : 0;
            return (
              <Link key={r.id} to={`/recipes/${r.id}`}>
                <Card className="grid gap-3 transition hover:shadow-lift">
                  <div className="flex items-center gap-4">
                    <ProductThumb src={r.image_url} size={72} emoji="🍳" />
                    <div className="min-w-0 flex-1">
                      <h2 className="text-xl">{r.name}</h2>
                      <p className="flex flex-wrap gap-x-3 text-sm text-ink-2">
                        {r.minutes !== null && <span className="inline-flex items-center gap-1"><Clock size={14} aria-hidden />{r.minutes} min</span>}
                        {r.kcal !== null && <span className="inline-flex items-center gap-1"><Fire size={14} aria-hidden />{r.kcal} kcal</span>}
                        <span className="inline-flex items-center gap-1"><Users size={14} aria-hidden />{r.servings}</span>
                      </p>
                    </div>
                  </div>
                  <div>
                    <div className="mb-1 flex justify-between text-sm"><span className="font-semibold">{t("{{have}} of {{total}} ingredients at home", { have: r.have, total: r.total })}</span><span className="tnum text-ink-2">{pct}%</span></div>
                    <div aria-hidden className="h-2 rounded-full bg-surface-2"><div className={cx("h-full rounded-full", pct === 100 ? "bg-sage" : "bg-saffron")} style={{ width: `${pct}%` }} /></div>
                  </div>
                  {r.missing_utensils.length > 0 && <div className="flex flex-wrap gap-2">{r.missing_utensils.map((u) => <Chip key={u} tone="clay" className="text-xs"><WarningCircle size={12} aria-hidden />{t("Needs {{name}}", { name: t(u) })}</Chip>)}</div>}
                </Card>
              </Link>
            );
          })}
    </div>
  );
}

/* ───────── Détail ───────── */
export function RecipeDetail() {
  const { t } = useTranslation();
  const { id } = useParams();
  const nav = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const errorText = useErrorText();
  const [people, setPeople] = useState<number | undefined>();
  const recipe = useRecipe(id, people);
  const [choosing, setChoosing] = useState(false);
  const [choices, setChoices] = useState<Choices>([]);
  const [listing, setListing] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState("");

  if (recipe.isPending) return <div role="status" aria-label={t("Loading")} className="grid gap-3"><Skeleton className="h-10 w-1/2" /><Skeleton className="h-40" /></div>;
  if (recipe.isError) {
    if (recipe.error instanceof ApiError && recipe.error.status === 404) return <EmptyState emoji="🍳" title={t("Recipe not found")} text={t("It may have been deleted.")} action={<LinkButton to="/recipes">{t("Back to recipes")}</LinkButton>} />;
    return <div role="alert" className="grid justify-items-start gap-3 rounded-card bg-clay-soft p-4"><p className="font-semibold">{t("We couldn't load this recipe")}</p><Button onClick={() => void recipe.refetch()}>{t("Try again")}</Button></div>;
  }
  const r = recipe.data;
  const missing = r.ingredients.filter((i) => !i.have);
  const portions = people ?? r.people;

  async function toList(listId: number) {
    setError("");
    try {
      const res = await recipeToList(r.id, { list_id: listId, people: portions, choices });
      await Promise.all([qc.invalidateQueries({ queryKey: listsKey }), qc.invalidateQueries({ queryKey: listKey(listId) })]);
      setListing(false);
      toast(res.added === 1 ? t("1 item added to {{name}}", { name: res.list_name }) : t("{{n}} items added to {{name}}", { n: res.added, name: res.list_name }));
    } catch (e) {
      setListing(false);
      setError(errorText(e));
    }
  }
  async function cooked() {
    setError("");
    try {
      await cookRecipe(r.id, portions);
      await Promise.all([qc.invalidateQueries({ queryKey: stockKey }), qc.invalidateQueries({ queryKey: recipesKey })]);
      toast(t("Enjoy! Ingredients removed from stock"));
    } catch (e) {
      setError(errorText(e));
    }
  }
  async function remove() {
    try {
      await deleteRecipe(r.id);
      nav("/recipes");
      void qc.invalidateQueries({ queryKey: [...recipesKey, "list"] });
    } catch (e) {
      setRemoving(false);
      setError(errorText(e));
    }
  }

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader back="/recipes" title={r.name} subtitle={[r.minutes !== null ? `${r.minutes} min` : "", r.kcal !== null ? `${r.kcal} kcal` : "", r.source === "manual" ? t("My recipes") : "TheMealDB"].filter(Boolean).join(" · ")} />
      {error && <div className="mb-3"><Alert text={error} /></div>}
      <div className="mb-4 flex flex-wrap items-center gap-4">
        <ProductThumb src={r.image_url} size={88} emoji="🍳" />
        <div className="flex items-center gap-3"><span className="font-semibold">{t("Servings")}</span>
          <IconButton label={t("Fewer")} className="size-11 border border-line" disabled={portions <= 1} onClick={() => setPeople(portions - 1)}>−</IconButton><span className="tnum w-6 text-center font-heading text-2xl">{portions}</span><IconButton label={t("More")} className="size-11 border border-line" onClick={() => setPeople(portions + 1)}>+</IconButton></div>
        {r.utensils.map((u) => <Chip key={u.name} tone={u.owned ? "neutral" : "clay"}><CookingPot size={14} aria-hidden />{t(u.name)}</Chip>)}
      </div>
      <Card className="py-1">
        {r.ingredients.map((i) => (
          <Row key={i.name}>
            <span aria-hidden className={cx("grid size-7 place-items-center rounded-full", i.have ? "bg-sage-soft text-sage" : "bg-clay-soft text-up")}>{i.have ? <Check size={16} weight="bold" /> : <X size={16} weight="bold" />}</span>
            <div className="min-w-0 flex-1">
              <span className="font-medium">{i.name}</span>
              {i.staple && <span className="ml-2 text-sm text-ink-2">{t("Staple")}</span>}
              {!i.have && <span className="ml-2 text-sm text-up">{i.missing_amount != null && i.missing_unit ? t("{{amount}} missing", { amount: amountLabel(i.missing_amount, i.missing_unit) }) : t("Missing")}</span>}
              {i.uncertain && <span className="ml-2 text-xs text-ink-2">{t("To check")}</span>}
              {!!i.substitutes?.length && <span className="block text-sm text-ink-2">{t("At home instead: {{names}}", { names: i.substitutes.join(", ") })}</span>}
            </div>
            {i.quantity !== null && <span className="tnum text-ink-2">{[amount(i.quantity), i.unit].filter(Boolean).join(" ")}</span>}
          </Row>
        ))}
      </Card>
      <div className="mt-4 flex flex-wrap gap-3">
        <Button disabled={!missing.length} onClick={() => setChoosing(true)}><Plus size={18} aria-hidden />{t("Add {{n}} missing to list", { n: missing.length })}</Button>
        <LinkButton variant="secondary" to={`/planner/${todayIso()}/evening?recipe=${r.id}`}><CalendarPlus size={18} aria-hidden />{t("Plan this meal")}</LinkButton>
        <Button variant="spark" onClick={() => void cooked()}>{t("I cooked it")}</Button>
      </div>
      {r.steps.length > 0 && (
        <>
          <SectionTitle>{t("Method")}</SectionTitle>
          <ol className="grid gap-3">{r.steps.map((s, i) => <li key={i} className="flex gap-4"><span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-galet bg-clay-soft font-heading text-lg font-semibold">{i + 1}</span><p className="min-w-0 pt-1">{s}</p></li>)}</ol>
        </>
      )}
      {r.mine !== false ? (
        <div className="mt-5 flex flex-wrap gap-2">
          <LinkButton variant="ghost" to={`/recipes/${r.id}/edit`}><PencilSimple size={18} aria-hidden />{t("Edit")}</LinkButton>
          <Button variant="ghost" onClick={() => setRemoving(true)}><Trash size={18} aria-hidden />{t("Delete")}</Button>
        </div>
      ) : (
        <p className="mt-5 text-sm text-ink-2">{t("Imported recipe, shared by every household: it can't be changed.")}</p>
      )}
      <MissingSheet recipeId={r.id} people={portions} open={choosing} onClose={() => setChoosing(false)} onDone={(c) => { setChoices(c); setChoosing(false); setListing(true); }} />
      <ChooseListSheet open={listing} onClose={() => setListing(false)} onChoose={(l) => toList(l.id)} />
      <Sheet open={removing} onClose={() => setRemoving(false)} title={t("Delete {{name}}?", { name: r.name })}>
        <div className="flex flex-wrap gap-3">
          <Button variant="danger" onClick={() => void remove()}>{t("Delete")}</Button>
          <Button variant="secondary" onClick={() => setRemoving(false)}>{t("Cancel")}</Button>
        </div>
      </Sheet>
    </div>
  );
}

/* ───────── Création et modification ───────── */
type IngredientRow = { name: string; quantity: string; unit: string; product_id: number | null; product: LinkedProduct | null; food: FoodRef | null };
const blank = (): IngredientRow => ({ name: "", quantity: "", unit: "", product_id: null, product: null, food: null });

export function RecipeForm() {
  const { t } = useTranslation();
  const { id } = useParams();
  const recipe = useRecipe(id);
  if (id && recipe.isPending) return <div role="status" aria-label={t("Loading")}><Skeleton className="h-40" /></div>;
  if (id && recipe.isError) return <EmptyState emoji="🍳" title={t("Recipe not found")} text={t("It may have been deleted.")} action={<LinkButton to="/recipes">{t("Back to recipes")}</LinkButton>} />;
  return <RecipeEditor recipe={id ? recipe.data : undefined} />;
}

function RecipeEditor({ recipe }: { recipe?: Recipe }) {
  const { t } = useTranslation();
  const nav = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const errorText = useErrorText();
  const utensils = useUtensils();
  const [name, setName] = useState(recipe?.name ?? "");
  const [servings, setServings] = useState(String(recipe?.servings ?? 4));
  const [minutes, setMinutes] = useState(recipe?.minutes != null ? String(recipe.minutes) : "");
  const [ingredients, setIngredients] = useState<IngredientRow[]>(recipe?.ingredients.map((i) => ({
    name: i.name, quantity: i.quantity !== null ? amount(i.quantity) : "", unit: i.unit, product_id: i.product_id,
    product: i.product_id ? { id: i.product_id, name: i.product_name ?? i.name } : null, food: i.food ?? null,
  })) ?? [blank()]);
  const [steps, setSteps] = useState<string[]>(recipe?.steps.length ? recipe.steps : [""]);
  const [picked, setPicked] = useState<string[]>(recipe?.utensils.map((u) => u.name) ?? []);
  const [errors, setErrors] = useState<{ name?: string; servings?: string; minutes?: string; ingredients?: string }>({});
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [linking, setLinking] = useState<number | null>(null);
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoRemoved, setPhotoRemoved] = useState(false);
  const setRow = (i: number, patch: Partial<IngredientRow>) => setIngredients(ingredients.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  async function submit(e: FormEvent) {
    e.preventDefault();
    const rows = ingredients.filter((r) => r.name.trim());
    const quantities = rows.map((r) => (r.quantity.trim() ? parseQuantity(r.quantity) : null));
    const badQuantity = rows.some((r, i) => r.quantity.trim() && !quantities[i]);
    const next = {
      name: name.trim() ? undefined : t("A name is required"),
      servings: /^[1-9]\d?$/.test(servings.trim()) ? undefined : t("Enter a number from 1 to 99"),
      minutes: !minutes.trim() || /^\d{1,4}$/.test(minutes.trim()) ? undefined : t("Enter a number of minutes"),
      ingredients: !rows.length ? t("Add at least one ingredient") : badQuantity ? t("Enter a quantity above 0 and below 1000, with at most 3 decimals") : undefined,
    };
    setErrors(next);
    if (Object.values(next).some(Boolean)) return;
    const input: RecipeInput = {
      name: name.trim(), servings: Number(servings), minutes: minutes.trim() ? Number(minutes) : null, kcal: recipe?.kcal ?? null,
      steps: steps.filter((s) => s.trim()), ingredients: rows.map((r, i) => ({ name: r.name.trim(), quantity: quantities[i], unit: r.unit.trim(), product_id: r.product?.id ?? null, food_id: r.food?.id ?? null })),
      utensils: picked, image_url: recipe?.image_url ?? "",
    };
    setError("");
    setPending(true);
    try {
      let saved = recipe ? await updateRecipe(recipe.id, input) : await createRecipe(input);
      if (photo) saved = await uploadPhoto<Recipe>(`/recipes/${saved.id}/photo`, photo);
      else if (photoRemoved && saved.image_url) saved = await removePhoto<Recipe>(`/recipes/${saved.id}/photo`);
      await qc.invalidateQueries({ queryKey: recipesKey });
      toast(t("Recipe saved"));
      nav(`/recipes/${saved.id}`, { replace: true });
    } catch (err) {
      setError(errorText(err));
      setPending(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader back title={recipe ? t("Edit the recipe") : t("New recipe")} />
      <form className="grid gap-4" onSubmit={submit} noValidate>
        {error && <Alert text={error} />}
        <PhotoField current={recipe?.image_url ?? ""} picked={photo} removed={photoRemoved} emoji="🍳"
          onPick={(f) => { setPhoto(f); setPhotoRemoved(false); }} onRemove={() => { setPhoto(null); setPhotoRemoved(true); }} />
        <Field label={t("Recipe name")} maxLength={200} value={name} onChange={(e) => setName(e.target.value)} error={errors.name} />
        <div className="grid grid-cols-2 items-start gap-3">
          <Field label={t("Servings")} inputMode="numeric" value={servings} onChange={(e) => setServings(e.target.value)} error={errors.servings} />
          <Field label={t("Time (min)")} inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value)} error={errors.minutes} />
        </div>
        <SectionTitle>{t("Ingredients")}</SectionTitle>
        {errors.ingredients && <Alert text={errors.ingredients} />}
        {ingredients.map((r, i) => (
          <div key={i} className="grid grid-cols-[1fr_4.5rem_4.5rem_auto] items-end gap-2 max-sm:grid-cols-[1fr_1fr_auto]">
            <div className="min-w-0 max-sm:col-span-3"><Field label={t("Ingredient {{n}}", { n: i + 1 })} maxLength={120} value={r.name} onChange={(e) => setRow(i, { name: e.target.value })} /></div>
            <div className="min-w-0"><Field label={t("Quantity {{n}}", { n: i + 1 })} inputMode="decimal" value={r.quantity} onChange={(e) => setRow(i, { quantity: e.target.value })} /></div>
            <div className="min-w-0"><Field label={t("Unit {{n}}", { n: i + 1 })} maxLength={20} value={r.unit} onChange={(e) => setRow(i, { unit: e.target.value })} /></div>
            <IconButton label={t("Remove ingredient {{n}}", { n: i + 1 })} onClick={() => setIngredients(ingredients.length > 1 ? ingredients.filter((_, j) => j !== i) : [blank()])}><Trash size={20} /></IconButton>
            <div className="col-span-full -mt-1 flex flex-wrap items-center gap-2 text-sm">
              {r.product || r.food ? (
                <>
                  <Chip tone="sage">{r.product ? t("Product: {{name}}", { name: r.product.name }) : t("Food: {{name}}", { name: r.food!.name })}</Chip>
                  <button type="button" className="tap font-semibold text-clay underline" onClick={() => setLinking(i)}>{t("Change")}</button>
                  <IconButton label={t("Unlink ingredient {{n}}", { n: i + 1 })} className="size-9" onClick={() => setRow(i, { product: null, product_id: null, food: null })}><X size={16} /></IconButton>
                </>
              ) : (
                <button type="button" className="tap inline-flex items-center gap-1 font-semibold text-clay" onClick={() => setLinking(i)}>
                  <LinkSimple size={16} aria-hidden />{t("Link ingredient {{n}} to a food or a product", { n: i + 1 })}
                </button>
              )}
            </div>
          </div>
        ))}
        <IngredientLinkSheet open={linking !== null} ingredient={linking !== null ? ingredients[linking]?.name ?? "" : ""} onClose={() => setLinking(null)}
          onPick={(target) => { if (linking !== null) setRow(linking, { food: target.food, product: target.product, product_id: target.product?.id ?? null }); setLinking(null); }} />
        <Button variant="secondary" onClick={() => setIngredients([...ingredients, blank()])}><Plus size={18} aria-hidden />{t("Add an ingredient")}</Button>
        <SectionTitle>{t("Method")}</SectionTitle>
        {steps.map((s, i) => <Field key={i} label={t("Step {{n}}", { n: i + 1 })} value={s} onChange={(e) => setSteps(steps.map((y, j) => (j === i ? e.target.value : y)))} />)}
        <Button variant="secondary" onClick={() => setSteps([...steps, ""])}><Plus size={18} aria-hidden />{t("Add a step")}</Button>
        {!!utensils.data?.length && (
          <>
            <SectionTitle>{t("Utensils")}</SectionTitle>
            <div className="flex flex-wrap gap-2">{utensils.data.map((u) => {
              const on = picked.includes(u.name);
              return <button key={u.id} type="button" aria-pressed={on} onClick={() => setPicked(on ? picked.filter((x) => x !== u.name) : [...picked, u.name])} className={cx("min-h-11 rounded-full border-2 px-4 font-semibold transition active:scale-95", on ? "border-clay bg-clay-soft" : "border-line bg-surface")}>{t(u.name)}</button>;
            })}</div>
          </>
        )}
        <div className="flex justify-end gap-3"><Button variant="ghost" onClick={() => nav(-1)}>{t("Cancel")}</Button><Button type="submit" disabled={pending}>{t("Save recipe")}</Button></div>
      </form>
    </div>
  );
}

/* ───────── Ustensiles ───────── */
export function Utensils() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const errorText = useErrorText();
  const utensils = useUtensils();
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const act = async (fn: () => Promise<unknown>) => {
    setError("");
    try {
      await fn();
      await Promise.all([qc.invalidateQueries({ queryKey: utensilsKey }), qc.invalidateQueries({ queryKey: recipesKey })]);
    } catch (e) {
      setError(errorText(e));
    }
  };
  function add(e: FormEvent) {
    e.preventDefault();
    const n = name.trim();
    if (n) void act(async () => { await addUtensil(n); setName(""); });
  }
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader back="/settings" title={t("Utensils")} subtitle={t("Recipes are filtered to what you can cook.")} />
      {error && <div className="mb-3"><Alert text={error} /></div>}
      {utensils.isPending ? <Skeleton className="h-40" /> : (
        <Card className="py-1">{utensils.data?.map((u) => (
          <Row key={u.id}>
            <span className="min-w-0 flex-1 font-semibold">{t(u.name)}</span>
            <IconButton label={t("Delete {{name}}", { name: t(u.name) })} className="size-11" onClick={() => void act(() => deleteUtensil(u.id))}><Trash size={18} /></IconButton>
            <Switch label={t(u.name)} checked={u.owned} onChange={(v) => void act(() => setUtensil(u.id, v))} />
          </Row>
        ))}</Card>
      )}
      <form className="mt-4 flex items-start gap-2" onSubmit={add} noValidate>
        <div className="min-w-0 flex-1"><Field label={t("Add a utensil")} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} /></div>
        <Button type="submit" className="mt-[1.65rem]" disabled={!name.trim()}>{t("Add")}</Button>
      </form>
    </div>
  );
}
