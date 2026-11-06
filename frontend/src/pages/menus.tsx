import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ArrowsClockwise, Check, Heart, HeartBreak, Warning, X } from "@phosphor-icons/react";
import { FoodPicker } from "@/components/FoodPicker";
import { Button, Card, Chip, EmptyState, Field, IconButton, LinkButton, Money, PageHeader, ProductThumb, Row, SectionTitle, Segmented, Sheet, Skeleton, useToast } from "@/components/ui";
import { useErrorText } from "@/lib/errors";
import { money, weekdayLabel } from "@/lib/format";
import { alternatives, applyMenus, proposeMenus, setAvoid, tasteKey, useCards, useTaste, vote, type MenuSlot, type Proposal, type ProposeInput } from "@/lib/menus";
import { plannerKey } from "@/lib/recipes";
import { listsKey } from "@/lib/shopping";

const Alert = ({ text }: { text: string }) => <p role="alert" className="rounded-field bg-clay-soft p-3 text-sm font-semibold text-up">{text}</p>;
const PROTEINS: Record<string, string> = { red_meat: "Red meat", poultry: "Poultry", fish: "Fish", legume: "Legumes", egg: "Eggs", vegetarian: "Vegetarian" };
const MEALS: Record<string, string> = { morning: "Morning", noon: "Noon", evening: "Evening" };

/* ───────── Goûts ───────── */
export function TastePage() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const errorText = useErrorText();
  const cards = useCards();
  const taste = useTaste();
  const [index, setIndex] = useState(0);
  const [error, setError] = useState("");
  const [avoiding, setAvoiding] = useState(false);
  const card = cards.data?.[index];

  async function answer(value: -1 | 1) {
    setError("");
    try {
      await vote(card!.id, value);
      setIndex(index + 1);
      await qc.invalidateQueries({ queryKey: tasteKey, exact: true });
    } catch (e) {
      setError(errorText(e));
    }
  }
  async function more() {
    setIndex(0);
    await qc.invalidateQueries({ queryKey: [...tasteKey, "cards"] });
  }
  async function act(fn: () => Promise<unknown>) {
    setError("");
    try {
      await fn();
      await qc.invalidateQueries({ queryKey: tasteKey });
    } catch (e) {
      setError(errorText(e));
    }
  }
  const liked = taste.data?.tags.filter((x) => x.tag.startsWith("protein:") && x.score > 0) ?? [];

  return (
    <div className="mx-auto max-w-xl">
      <PageHeader title={t("Your tastes")} subtitle={t("Rate a few dishes: menus will look like you.")} actions={<LinkButton to="/menus" variant="secondary">{t("Prepare menus")}</LinkButton>} />
      {error && <div className="mb-3"><Alert text={error} /></div>}
      {cards.isPending ? <div role="status" aria-label={t("Loading")}><Skeleton className="h-72" /></div> : cards.isError ? (
        <div role="alert" className="grid justify-items-start gap-3 rounded-card bg-clay-soft p-4"><p className="font-semibold">{t("We couldn't load the dishes")}</p><Button onClick={() => void cards.refetch()}>{t("Try again")}</Button></div>
      ) : card ? (
        <Card className="grid justify-items-center gap-4 text-center">
          <ProductThumb src={card.image_url} size={180} emoji="🍽️" />
          <h2 className="text-2xl">{card.name}</h2>
          <div className="flex flex-wrap justify-center gap-2"><Chip>{t(PROTEINS[card.protein] ?? card.protein)}</Chip></div>
          <div className="flex gap-3">
            <Button variant="secondary" onClick={() => void answer(-1)}><HeartBreak size={20} aria-hidden />{t("Not for me")}</Button>
            <Button onClick={() => void answer(1)}><Heart size={20} weight="fill" aria-hidden />{t("I like it")}</Button>
          </div>
        </Card>
      ) : cards.data.length === 0 ? <EmptyState emoji="🍽️" title={t("No dish to rate")} text={t("Add or import recipes first.")} action={<LinkButton to="/recipes">{t("Recipes")}</LinkButton>} /> : (
        <Card className="grid justify-items-start gap-3"><p className="font-semibold">{t("Thanks, that's noted.")}</p><Button variant="secondary" onClick={() => void more()}>{t("Rate more dishes")}</Button></Card>
      )}
      {!!taste.data?.votes && <p className="mt-3 text-sm text-ink-2">{[taste.data.votes === 1 ? t("1 rating") : t("{{n}} ratings", { n: taste.data.votes }), liked.length ? t("You like: {{list}}", { list: liked.map((x) => t(PROTEINS[x.tag.slice(8)] ?? x.tag)).join(", ") }) : ""].filter(Boolean).join(" · ")}</p>}

      <SectionTitle>{t("Foods to avoid")}</SectionTitle>
      <p className="mb-2 text-sm text-ink-2">{t("Allergies or dislikes: dishes containing them are never proposed.")}</p>
      <div className="flex flex-wrap items-center gap-2">
        {taste.data?.avoided.map((f) => <span key={f.id} className="inline-flex items-center gap-1"><Chip tone="clay">{f.name}</Chip><IconButton label={t("Remove {{name}}", { name: f.name })} className="size-11" onClick={() => void act(() => setAvoid(f.id, false))}><X size={16} /></IconButton></span>)}
        <Button variant="secondary" className="min-h-11 px-4 text-sm" onClick={() => setAvoiding(true)}>{t("Add a food to avoid")}</Button>
      </div>
      <FoodPicker open={avoiding} title={t("Add a food to avoid")} onClose={() => setAvoiding(false)} onPick={async (f) => { await setAvoid(f.id, true); setAvoiding(false); await qc.invalidateQueries({ queryKey: tasteKey }); }} />
    </div>
  );
}

/* ───────── Menus ───────── */
export function Menus() {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const taste = useTaste();
  const [form, setForm] = useState<Omit<ProposeInput, "budget" | "people" | "seed">>({ period: "week", mode: "balanced" });
  const [people, setPeople] = useState("");
  const [budget, setBudget] = useState("");
  const [fieldError, setFieldError] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [seed, setSeed] = useState(0);

  async function run(nextSeed: number) {
    const peopleText = people.trim();
    const budgetText = budget.trim().replace(",", ".");
    const p = peopleText ? Number(peopleText) : null;
    const b = budgetText ? Number(budgetText) : null;
    if ((p !== null && (!Number.isInteger(p) || p <= 0)) || (b !== null && (Number.isNaN(b) || b <= 0))) return setFieldError(t("Enter a number above 0"));
    setFieldError("");
    setError("");
    setPending(true);
    try {
      setProposal(await proposeMenus({ ...form, people: p, budget: b, seed: nextSeed }));
      setSeed(nextSeed);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setPending(false);
    }
  }
  function submit(e: FormEvent) {
    e.preventDefault();
    void run(seed);
  }

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={t("Prepare menus")} subtitle={t("Dishes you like, balanced, for the lowest cost.")} />
      {error && <div className="mb-3"><Alert text={error} /></div>}
      {taste.data && taste.data.votes < 5 && <p className="mb-3 text-sm text-ink-2"><Link to="/taste" className="tap font-semibold text-clay">{t("Rate a few dishes")}</Link> {t("for menus closer to your tastes.")}</p>}
      <Card>
        <form className="grid gap-4" onSubmit={submit} noValidate>
          <Segmented label={t("Period")} value={form.period} onChange={(period) => setForm({ ...form, period })} options={[{ value: "week", label: t("A week") }, { value: "month", label: t("A month") }]} />
          <Segmented label={t("Priority")} value={form.mode} onChange={(mode) => setForm({ ...form, mode })} options={[{ value: "balanced", label: t("My tastes") }, { value: "cheapest", label: t("Cheapest") }]} />
          <div className="grid grid-cols-2 items-start gap-3">
            <Field label={t("People")} inputMode="numeric" placeholder={t("Household")} value={people} onChange={(e) => setPeople(e.target.value)} />
            <Field label={t("Budget (€)")} inputMode="decimal" placeholder={t("Optional")} value={budget} onChange={(e) => setBudget(e.target.value)} />
          </div>
          {fieldError && <p className="text-xs font-semibold text-up">{fieldError}</p>}
          <Button type="submit" disabled={pending}>{t("Propose menus")}</Button>
        </form>
      </Card>
      {proposal && <ProposalView key={`${proposal.start}-${seed}`} proposal={proposal} mode={form.mode} period={form.period} onAgain={() => void run(seed + 1)} pending={pending} />}
    </div>
  );
}

function ProposalView({ proposal, mode, period, onAgain, pending }: { proposal: Proposal; mode: string; period: string; onAgain: () => void; pending: boolean }) {
  const { t } = useTranslation();
  const nav = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const errorText = useErrorText();
  const [slots, setSlots] = useState(proposal.slots);
  const [swapping, setSwapping] = useState<number | null>(null);
  const [options, setOptions] = useState<MenuSlot[]>([]);
  const [name, setName] = useState(t("Menus"));
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  if (slots.length === 0) return <div className="mt-4"><EmptyState emoji="🍽️" title={t("No dish to propose")} text={t("Add or import recipes, or check your foods to avoid.")} action={<LinkButton to="/recipes">{t("Recipes")}</LinkButton>} /></div>;
  const total = slots.reduce((sum, s) => sum + s.cost, 0);
  const days = [...new Set(slots.map((s) => s.day))];
  const over = proposal.budget !== null && total > proposal.budget;

  async function openSwap(index: number) {
    setError("");
    setSwapping(index);
    setOptions([]);
    try {
      setOptions(await alternatives({ recipe_id: slots[index].recipe_id, taken: slots.map((s) => s.recipe_id), people: proposal.people, mode }));
    } catch (e) {
      setSwapping(null);
      setError(errorText(e));
    }
  }
  function swap(option: MenuSlot) {
    setSlots(slots.map((s, i) => (i === swapping ? { ...option, day: s.day, meal: s.meal } : s)));
    setSwapping(null);
  }
  async function apply(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setError(t("A name is required"));
    setError("");
    setSaving(true);
    try {
      const r = await applyMenus({ start: proposal.start, period, people: proposal.people, name: name.trim(), slots: slots.map((s) => ({ day: s.day, meal: s.meal, recipe_id: s.recipe_id })) });
      await Promise.all([qc.invalidateQueries({ queryKey: plannerKey }), qc.invalidateQueries({ queryKey: listsKey })]);
      toast(r.lists.length === 1 ? t("Planner filled and list created") : t("Planner filled and {{n}} lists created", { n: r.lists.length }));
      nav(`/lists/${r.lists[r.lists.length > 1 ? 1 : 0].id}`);
    } catch (err) {
      setError(errorText(err));
      setSaving(false);
    }
  }

  return (
    <div className="mt-4 grid gap-4">
      <Card className="grid gap-2">
        {proposal.priced_share > 0 ? (
          <>
            <div className="flex items-baseline justify-between gap-3"><span className="text-ink-2">{t("Estimated cost")}</span><span className="font-heading text-3xl font-semibold">≈ <Money value={total} /></span></div>
            <p className="text-sm text-ink-2">{t("{{pct}}% of ingredients have a known price", { pct: Math.round(proposal.priced_share * 100) })}</p>
          </>
        ) : <p className="font-semibold">{t("Cost unknown: scan or enter a few prices.")}</p>}
        {over && <p className="flex items-start gap-2 text-sm font-semibold"><Warning size={18} className="mt-0.5 shrink-0 text-up" aria-hidden />{t("Above your budget of {{amount}}: the balance of the week comes first.", { amount: money(proposal.budget!) })}</p>}
        {proposal.kcal_per_day !== null && <p className="text-sm">{t("About {{kcal}} kcal per person per day on planned meals, for a guideline of {{target}}.", { kcal: proposal.kcal_per_day, target: proposal.kcal_target })}</p>}
        {proposal.balance.map((w, i) => (
          <div key={i} className="flex flex-wrap items-center gap-2 text-sm">
            {proposal.balance.length > 1 && <span className="text-ink-2">{t("Week {{n}}", { n: i + 1 })}</span>}
            <Chip tone={w.ok ? "sage" : "clay"} className="text-xs">{w.ok ? t("Balanced") : t("To improve")}</Chip>
            <span className="text-ink-2">{t("{{fish}} fish · {{legume}} legumes · {{red}} red meat", { fish: w.fish, legume: w.legume, red: w.red_meat })}</span>
          </div>
        ))}
      </Card>
      {error && <Alert text={error} />}
      {days.map((d) => (
        <section key={d}>
          <h2 className="mb-1 font-heading text-lg">{weekdayLabel(d)}</h2>
          <Card className="py-1">
            {slots.map((s, i) => s.day === d && (
              <Row key={`${s.day}-${s.meal}`}>
                <ProductThumb src={s.image_url} size={44} emoji="🍽️" />
                <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{s.name}</span><span className="block text-sm text-ink-2">{[t(MEALS[s.meal]), s.kcal ? `${s.kcal} kcal` : "", s.cost ? money(s.cost) : ""].filter(Boolean).join(" · ")}</span></span>
                <IconButton label={t("Replace {{name}}", { name: s.name })} className="size-11" onClick={() => void openSwap(i)}><ArrowsClockwise size={18} /></IconButton>
              </Row>
            ))}
          </Card>
        </section>
      ))}
      <form className="grid gap-3" onSubmit={apply} noValidate>
        <Field label={t("List name")} maxLength={100} value={name} onChange={(e) => setName(e.target.value)} />
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={saving}><Check size={18} weight="bold" aria-hidden />{t("Use these menus")}</Button>
          <Button variant="secondary" disabled={pending} onClick={onAgain}><ArrowsClockwise size={18} aria-hidden />{t("Another proposal")}</Button>
        </div>
      </form>
      <Sheet open={swapping !== null} onClose={() => setSwapping(null)} title={t("Replace this dish")}>
        {options.length === 0 ? <Skeleton className="h-32" /> : (
          <ul className="grid gap-2">{options.map((o) => <li key={o.recipe_id}><Row onClick={() => swap(o)}><ProductThumb src={o.image_url} size={44} emoji="🍽️" /><span className="min-w-0 flex-1"><span className="block truncate font-semibold">{o.name}</span><span className="block text-sm text-ink-2">{[t(PROTEINS[o.protein] ?? o.protein), o.cost ? money(o.cost) : ""].filter(Boolean).join(" · ")}</span></span></Row></li>)}</ul>
        )}
      </Sheet>
    </div>
  );
}
