import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Plus } from "@phosphor-icons/react";
import { Button, Field, Sheet, Skeleton } from "@/components/ui";
import { useErrorText } from "@/lib/errors";
import { createList, useLists } from "@/lib/shopping";

type Choice = { id: number; name: string };

/** Choisir une liste active, ou en créer une. `onNew`, si fourni, reçoit le nom au lieu de créer la liste ici. */
export function ChooseListSheet({ open, onClose, onChoose, onNew }: { open: boolean; onClose: () => void; onChoose: (l: Choice) => Promise<unknown> | void; onNew?: (name: string) => Promise<unknown> | void }) {
  const { t } = useTranslation();
  return <Sheet open={open} onClose={onClose} title={t("Add to a list")}><Content onChoose={onChoose} onNew={onNew} /></Sheet>;
}

function Content({ onChoose, onNew }: { onChoose: (l: Choice) => Promise<unknown> | void; onNew?: (name: string) => Promise<unknown> | void }) {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const lists = useLists(false);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function run(fn: () => Promise<unknown> | void) {
    if (pending) return;
    setError("");
    setPending(true);
    try {
      await fn();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setPending(false);
    }
  }
  function create(e: FormEvent) {
    e.preventDefault();
    const n = name.trim();
    if (n) void run(async () => { if (onNew) await onNew(n); else await onChoose(await createList(n)); });
  }

  return (
    <div className="grid gap-4">
      {error && <p role="alert" className="rounded-field bg-clay-soft p-3 text-sm font-semibold text-up">{error}</p>}
      {lists.isPending ? <Skeleton className="h-12" /> : (
        <ul className="grid gap-2">
          {lists.data?.map((l) => <li key={l.id}><Button variant="secondary" className="w-full justify-between" disabled={pending} onClick={() => void run(() => onChoose(l))}>{l.name}<span className="text-sm font-normal text-ink-2">{l.item_count === 1 ? t("1 item") : t("{{n}} items", { n: l.item_count })}</span></Button></li>)}
        </ul>
      )}
      <form className="flex items-start gap-2" onSubmit={create} noValidate>
        <div className="min-w-0 flex-1"><Field label={t("New list name")} value={name} onChange={(e) => setName(e.target.value)} /></div>
        <Button type="submit" className="mt-[1.65rem]" disabled={pending || !name.trim()}><Plus size={18} aria-hidden />{t("Create and add")}</Button>
      </form>
    </div>
  );
}
