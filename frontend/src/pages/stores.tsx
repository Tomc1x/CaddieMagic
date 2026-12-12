import { useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ArrowDown, ArrowUp, Crosshair, MagnifyingGlass, MapPin, PencilSimple, Plus, SortAscending, Star, Trash } from "@phosphor-icons/react";
import { Button, Card, Chip, EmptyState, Field, IconButton, LinkButton, Money, PageHeader, Row, SectionTitle, Sheet, Skeleton } from "@/components/ui";
import { GoButton } from "@/components/GoButton";
import { NearbyStores } from "@/components/NearbyStores";
import {
  assignAisle, createAisle, createStore, deleteAisle, deleteStore, followStore, orderAisles, renameAisle, storesKey, updateStore, useAisles, useStoreDirectory, useStores,
  useTrackedProducts, type Store, type StoreInput,
} from "@/lib/catalog";
import { useDebounced } from "@/lib/useDebounced";
import { useUser } from "@/lib/auth";
import { useErrorText } from "@/lib/errors";
import { getPosition, type GeoFailure, type Position } from "@/lib/geo";
import { qtyLabel } from "@/lib/format";

function useGeoMessage() {
  const { t } = useTranslation();
  return (f: GeoFailure, forForm: boolean) => {
    if (f === "denied") return forForm ? t("Location access was denied. You can enter the address by hand.") : t("Location access was denied. Sorting by distance needs your position.");
    if (f === "unsupported") return t("This device can't share its location. Enter the address by hand.");
    return t("We couldn't get your position. Try again, or enter the address by hand.");
  };
}

const retry = (q: { refetch: () => unknown }) => () => void q.refetch();

/* ───────── Mes magasins ───────── */
export function Stores() {
  const { t } = useTranslation();
  const [position, setPosition] = useState<Position | null>(null);
  const [geoError, setGeoError] = useState("");
  const [open, setOpen] = useState(false);
  const [finding, setFinding] = useState(false);
  const stores = useStores(position);
  const geoMessage = useGeoMessage();

  async function sortByDistance() {
    setGeoError("");
    try {
      setPosition(await getPosition());
    } catch (f) {
      setGeoError(geoMessage(f as GeoFailure, false));
    }
  }

  return (
    <div>
      <PageHeader title={t("Stores")} actions={
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => setFinding(true)}><MagnifyingGlass size={18} aria-hidden />{t("Find a known store")}</Button>
          <Button onClick={() => setOpen(true)}><Plus size={18} aria-hidden />{t("Add a store")}</Button>
        </div>
      } />
      {geoError && <p role="alert" className="mb-3 rounded-field bg-clay-soft p-3 text-sm font-semibold text-up">{geoError}</p>}

      {stores.isPending ? (
        <div role="status" aria-label={t("Loading")} className="grid gap-3"><Skeleton className="h-20" /><Skeleton className="h-20" /></div>
      ) : stores.isError ? (
        <div role="alert" className="grid justify-items-start gap-3 rounded-card bg-clay-soft p-4">
          <p className="font-semibold">{t("We couldn't load your stores")}</p>
          <Button onClick={retry(stores)}>{t("Try again")}</Button>
        </div>
      ) : stores.data.length === 0 ? (
        <EmptyState emoji="🏪" title={t("No stores yet")} text={t("Add the places you shop to compare prices and sort lists by aisle.")} action={<Button onClick={() => setOpen(true)}>{t("Add a store")}</Button>} />
      ) : (
        <>
          {stores.data.length > 1 && !position && (
            <Button variant="secondary" className="mb-3" onClick={() => void sortByDistance()}><SortAscending size={18} aria-hidden />{t("Sort by distance")}</Button>
          )}
          <div className="grid gap-3">
            {stores.data.map((s) => (
              <Link key={s.id} to={`/stores/${s.id}`}>
                <Card className="flex items-center gap-4 transition hover:shadow-lift">
                  <div aria-hidden className="grid size-14 shrink-0 place-items-center rounded-galet bg-sage-soft text-2xl">🏪</div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2"><h2 className="truncate text-lg">{s.name}</h2>{s.favorite && <Star weight="fill" size={16} className="shrink-0 text-saffron" aria-label={t("Favourite")} />}</div>
                    {s.address && <p className="truncate text-ink-2">{s.address}</p>}
                  </div>
                  {s.distance_km !== null && <Chip><MapPin size={14} aria-hidden />{s.distance_km} km</Chip>}
                </Card>
              </Link>
            ))}
          </div>
        </>
      )}
      <StoreSheet open={open} onClose={() => setOpen(false)} />
      <DirectorySheet open={finding} onClose={() => setFinding(false)} />
    </div>
  );
}

/* ───────── Magasins déjà connus (base commune à tous les foyers) ───────── */
function DirectorySheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const msg = useErrorText();
  const [q, setQ] = useState("");
  const [error, setError] = useState("");
  const query = useDebounced(q.trim());
  const found = useStoreDirectory(query, open);
  const geoMessage = useGeoMessage();
  const [position, setPosition] = useState<Position | null>(null);
  const [geoNote, setGeoNote] = useState("");

  async function locate() {
    setGeoNote("");
    try {
      setPosition(await getPosition());
    } catch (f) {
      setGeoNote(geoMessage(f as GeoFailure, true));
    }
  }

  async function follow(s: Store) {
    setError("");
    try {
      await followStore(s.id);
      await qc.invalidateQueries({ queryKey: storesKey });
      onClose();
    } catch (e) {
      setError(msg(e));
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title={t("Find a known store")}>
      <div className="grid gap-3">
        <p className="text-sm text-ink-2">{t("Stores, aisles and prices are shared by every household: add one already known instead of creating it again.")}</p>
        {error && <p role="alert" className="rounded-field bg-clay-soft p-3 text-sm font-semibold text-up">{error}</p>}
        {position ? <NearbyStores position={position} /> : <Button variant="secondary" onClick={() => void locate()}><Crosshair size={20} aria-hidden />{t("Find stores near me")}</Button>}
        {geoNote && <p role="status" className="text-sm text-ink-2">{geoNote}</p>}
        <Field label={t("Name or address")} value={q} onChange={(e) => setQ(e.target.value)} />
        {found.isPending ? (
          <div role="status" aria-label={t("Loading")} className="grid gap-2"><Skeleton className="h-12" /><Skeleton className="h-12" /></div>
        ) : found.data && found.data.length === 0 ? (
          <p className="text-ink-2">{t("No other store found. You can create it.")}</p>
        ) : (
          <ul className="grid gap-2">
            {found.data?.map((s) => (
              <li key={s.id} className="flex items-center gap-3 border-b border-dashed border-line py-2 last:border-0">
                <div className="min-w-0 flex-1"><p className="truncate font-semibold">{s.name}</p>{s.address && <p className="truncate text-sm text-ink-2">{s.address}</p>}</div>
                <Button variant="secondary" onClick={() => void follow(s)}><Plus size={18} aria-hidden />{t("Add")}</Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Sheet>
  );
}

/* ───────── Feuille création / modification ───────── */
function StoreSheet({ open, onClose, store }: { open: boolean; onClose: () => void; store?: Store }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const errorText = useErrorText();
  const geoMessage = useGeoMessage();
  const [name, setName] = useState(store?.name ?? "");
  const [address, setAddress] = useState(store?.address ?? "");
  const [hours, setHours] = useState(store?.opening_hours ?? "");
  const [favorite, setFavorite] = useState(store?.favorite ?? false);
  const [coords, setCoords] = useState<Position | null>(store && store.latitude !== null && store.longitude !== null ? { latitude: store.latitude, longitude: store.longitude } : null);
  const [captured, setCaptured] = useState(false);
  const [geoNote, setGeoNote] = useState("");
  const [nameError, setNameError] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function locate() {
    setGeoNote("");
    setCaptured(false);
    try {
      setCoords(await getPosition());
      setCaptured(true);
    } catch (f) {
      setGeoNote(geoMessage(f as GeoFailure, true));
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (pending) return;
    setError("");
    if (!name.trim()) return setNameError(t("A name is required"));
    setNameError("");
    const input: StoreInput = { name: name.trim(), address: address.trim(), latitude: coords?.latitude ?? null, longitude: coords?.longitude ?? null, favorite };
    if (store) input.opening_hours = hours.trim();
    setPending(true);
    try {
      if (store) await updateStore(store.id, input);
      else await createStore({ ...input, default_aisles: true });
      await qc.invalidateQueries({ queryKey: ["stores"] });
      onClose();
      if (!store) { setName(""); setAddress(""); setCoords(null); setCaptured(false); }
    } catch (err) {
      setError(errorText(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title={store ? t("Edit store") : t("Add a store")}>
      <form className="grid gap-4" onSubmit={submit} noValidate>
        {error && <p role="alert" className="rounded-field bg-clay-soft p-3 text-sm font-semibold text-up">{error}</p>}
        <Button variant="secondary" type="button" onClick={() => void locate()}><Crosshair size={20} aria-hidden />{t("Use my location")}</Button>
        {captured && <p role="status" className="text-sm font-semibold text-sage">{t("Position captured")}</p>}
        {!captured && coords && <p className="text-sm text-ink-2">{t("Position saved")}</p>}
        {geoNote && <p role="status" className="text-sm text-ink-2">{geoNote}</p>}
        <Field label={t("Store name")} value={name} onChange={(e) => setName(e.target.value)} error={nameError} />
        <Field label={t("Address")} value={address} onChange={(e) => setAddress(e.target.value)} hint={t("Used for the “Go there” button.")} />
        {store && <Field label={t("Opening hours")} value={hours} onChange={(e) => setHours(e.target.value)} placeholder="08:00–19:30" />}
        <label className="flex min-h-12 items-center gap-3"><input type="checkbox" className="size-5 accent-[var(--clay)]" checked={favorite} onChange={(e) => setFavorite(e.target.checked)} />{t("Favourite")}</label>
        <Button type="submit" disabled={pending}>{store ? t("Save") : t("Save store")}</Button>
      </form>
    </Sheet>
  );
}

/* ───────── Détail d'un magasin ───────── */
export function StoreDetail() {
  const { t } = useTranslation();
  const { id } = useParams();
  const nav = useNavigate();
  const qc = useQueryClient();
  const isAdmin = useUser().role === "admin";
  const errorText = useErrorText();
  const stores = useStores();
  const aisles = useAisles(id);
  const tracked = useTrackedProducts(id);
  const [edit, setEdit] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState("");

  if (stores.isPending) return <div role="status" aria-label={t("Loading")} className="grid gap-3"><Skeleton className="h-10 w-1/2" /><Skeleton className="h-32" /></div>;
  const s = stores.data?.find((x) => String(x.id) === id);
  if (!s) return <EmptyState emoji="🏪" title={t("Store not found")} text={t("It may have been removed.")} action={<LinkButton to="/stores">{t("Back to stores")}</LinkButton>} />;
  const aisleName = new Map((aisles.data ?? []).map((a) => [a.id, a.name]));

  async function setAisle(productId: number, aisleId: number | null) {
    setError("");
    try {
      await assignAisle(s!.id, productId, aisleId);
      await Promise.all([qc.invalidateQueries({ queryKey: ["store-products", String(id)] }), qc.invalidateQueries({ queryKey: ["aisles", String(id)] }), qc.invalidateQueries({ queryKey: ["list"] })]);
    } catch (e) {
      setError(errorText(e));
    }
  }

  async function remove() {
    try {
      await deleteStore(s!.id);
      await qc.invalidateQueries({ queryKey: ["stores"] });
      nav("/stores", { replace: true });
    } catch (e) {
      setError(errorText(e));
      setConfirm(false);
    }
  }

  return (
    <div>
      <PageHeader back="/stores" title={s.name} subtitle={s.address || undefined}
        actions={<><Button variant="secondary" onClick={() => setEdit(true)}><PencilSimple size={18} aria-hidden />{t("Edit")}</Button>{isAdmin && <Button variant="danger" onClick={() => setConfirm(true)}><Trash size={18} aria-hidden />{t("Delete store")}</Button>}</>} />
      {error && <p role="alert" className="mb-4 rounded-field bg-clay-soft p-3 text-sm font-semibold text-up">{error}</p>}

      <div className="grid gap-4 md:grid-cols-2">
        <Card className="grid content-start gap-3">
          <div className="flex flex-wrap gap-2">
            {s.opening_hours && <Chip tone="sage">{s.opening_hours}</Chip>}
            {s.latitude !== null && <Chip><MapPin size={14} aria-hidden />{t("Position saved")}</Chip>}
          </div>
          <GoButton store={s} className="w-full" />
          <LinkButton to={`/stores/${s.id}/aisles`} variant="secondary">{t("Edit aisles")}</LinkButton>
        </Card>
        <Card>
          <h2 className="text-xl">{t("Tracked products")}</h2>
          {tracked.isPending ? <Skeleton className="mt-3 h-10" /> : tracked.isError ? (
            <p role="alert" className="mt-2 text-up">{t("We couldn't load the products.")}</p>
          ) : tracked.data.length === 0 ? (
            <p className="py-3 text-ink-2">{t("Prices you record here will show up in this list.")}</p>
          ) : (
            <ul>
              {tracked.data.map((p) => (
                <li key={p.product_id}>
                  <Row>
                    <Link to={`/products/${p.product_id}`} className="min-w-0 flex-1"><p className="truncate font-semibold">{p.name}</p><p className="text-sm text-ink-2">{[p.brand, qtyLabel(p.quantity, p.unit)].filter(Boolean).join(" · ")}</p></Link>
                    {p.price !== null && <Money value={p.price} className="font-semibold" />}
                    <label className="sr-only" htmlFor={`aisle-${p.product_id}`}>{t("Aisle of {{name}}", { name: p.name })}</label>
                    <select id={`aisle-${p.product_id}`} value={p.aisle_id ?? ""} onChange={(e) => void setAisle(p.product_id, e.target.value === "" ? null : Number(e.target.value))}
                      className="min-h-11 max-w-[9rem] rounded-field border-2 border-transparent bg-surface-2 px-2 text-sm focus-visible:border-focus focus-visible:outline-none">
                      <option value="">{t("No aisle")}</option>
                      {(aisles.data ?? []).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                    </select>
                  </Row>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <StoreSheet key={`${s.id}-${s.name}-${s.latitude}`} open={edit} onClose={() => setEdit(false)} store={s} />
      <Sheet open={confirm} onClose={() => setConfirm(false)} title={t("Delete {{name}}?", { name: s.name })}>
        <p className="mb-4 text-ink-2">{t("Its aisles and price history will be deleted too. This can't be undone.")}</p>
        <div className="flex justify-end gap-3"><Button variant="ghost" onClick={() => setConfirm(false)}>{t("Cancel")}</Button><Button variant="danger" onClick={() => void remove()}>{t("Delete")}</Button></div>
      </Sheet>
    </div>
  );
}

/* ───────── Éditeur de rayons ───────── */
export function Aisles() {
  const { t } = useTranslation();
  const { id } = useParams();
  const qc = useQueryClient();
  const errorText = useErrorText();
  const stores = useStores();
  const aisles = useAisles(id);
  const [order, setOrder] = useState<number[] | null>(null);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [renaming, setRenaming] = useState<{ id: number; name: string } | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [removing, setRemoving] = useState<{ id: number; name: string } | null>(null);
  const [saved, setSaved] = useState(false);
  const refresh = () => Promise.all([qc.invalidateQueries({ queryKey: ["aisles", String(id)] }), qc.invalidateQueries({ queryKey: ["store-products", String(id)] })]);

  const storeName = stores.data?.find((x) => String(x.id) === id)?.name ?? "";
  const data = aisles.data ?? [];
  const ids = order ?? data.map((a) => a.id);
  const byId = new Map(data.map((a) => [a.id, a]));
  const dirty = order !== null && order.some((x, i) => x !== data[i]?.id);

  const move = (i: number, d: number) => {
    const next = [...ids];
    const j = i + d;
    if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j], next[i]];
    setOrder(next);
    setSaved(false);
  };
  const act = async (fn: () => Promise<unknown>, after?: () => void) => {
    setError("");
    try {
      await fn();
      after?.();
      await refresh();
    } catch (e) {
      setError(errorText(e));
    }
  };

  if (aisles.isPending) return <div role="status" aria-label={t("Loading")} className="mx-auto grid max-w-2xl gap-3"><Skeleton className="h-10 w-1/2" /><Skeleton className="h-14" /></div>;
  if (aisles.isError) return <div role="alert" className="rounded-card bg-clay-soft p-4 font-semibold">{t("We couldn't load the aisles")}</div>;

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader back={`/stores/${id}`} title={t("Aisles")} subtitle={t("Order them the way you walk through {{store}}.", { store: storeName })} />
      {error && <p role="alert" className="mb-3 rounded-field bg-clay-soft p-3 text-sm font-semibold text-up">{error}</p>}
      {ids.length === 0 ? <EmptyState emoji="🧺" title={t("No aisles yet")} text={t("Add the aisles in the order you walk through the store.")} /> : (
        <Card className="py-1">
          <ul>
            {ids.map((aid, i) => {
              const a = byId.get(aid)!;
              return (
                <li key={aid} className="flex min-h-14 items-center gap-2 border-b border-dashed border-line py-2 last:border-0">
                  <span className="tnum w-6 text-ink-2">{i + 1}</span>
                  <div className="min-w-0 flex-1"><p className="truncate font-semibold">{a.name}</p><p className="text-sm text-ink-2">{a.product_count === 1 ? t("1 product") : t("{{n}} products", { n: a.product_count })}</p></div>
                  <IconButton label={t("Move {{name}} up", { name: a.name })} onClick={() => move(i, -1)} disabled={i === 0}><ArrowUp size={18} /></IconButton>
                  <IconButton label={t("Move {{name}} down", { name: a.name })} onClick={() => move(i, 1)} disabled={i === ids.length - 1}><ArrowDown size={18} /></IconButton>
                  <IconButton label={t("Rename {{name}}", { name: a.name })} onClick={() => { setRenaming({ id: a.id, name: a.name }); setRenameValue(a.name); }}><PencilSimple size={18} /></IconButton>
                  <IconButton label={t("Delete {{name}}", { name: a.name })} onClick={() => setRemoving({ id: a.id, name: a.name })}><Trash size={18} /></IconButton>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
      <form className="mt-4 flex items-start gap-2" noValidate
        onSubmit={(e) => { e.preventDefault(); if (draft.trim()) void act(() => createAisle(id!, draft.trim()), () => setDraft("")); }}>
        <div className="min-w-0 flex-1"><Field label={t("New aisle")} value={draft} onChange={(e) => setDraft(e.target.value)} /></div>
        <Button type="submit" aria-label={t("Add")} className="mt-[1.65rem]"><Plus size={20} /></Button>
      </form>
      <SectionTitle>{t("Products in this store")}</SectionTitle>
      <p className="text-ink-2">{t("Products are placed in aisles automatically and remembered per store.")}</p>
      <div className="mt-5 flex items-center justify-end gap-3">
        {saved && <p role="status" className="text-sm font-semibold text-sage">{t("Aisles saved")}</p>}
        <Button disabled={!dirty} onClick={() => void act(() => orderAisles(id!, ids), () => { setOrder(null); setSaved(true); })}>{t("Save order")}</Button>
      </div>

      <Sheet open={!!renaming} onClose={() => setRenaming(null)} title={t("Rename aisle")}>
        <form className="grid gap-4" noValidate onSubmit={(e) => { e.preventDefault(); if (renaming && renameValue.trim()) void act(() => renameAisle(renaming.id, renameValue.trim()), () => setRenaming(null)); }}>
          <Field label={t("Aisle name")} value={renameValue} onChange={(e) => setRenameValue(e.target.value)} />
          <Button type="submit">{t("Save")}</Button>
        </form>
      </Sheet>
      <Sheet open={!!removing} onClose={() => setRemoving(null)} title={t("Delete {{name}}?", { name: removing?.name ?? "" })}>
        <p className="mb-4 text-ink-2">{t("Your products stay in your list; they will just have no aisle in this store.")}</p>
        <div className="flex justify-end gap-3">
          <Button variant="ghost" onClick={() => setRemoving(null)}>{t("Cancel")}</Button>
          <Button variant="danger" onClick={() => removing && void act(() => deleteAisle(removing.id), () => { setRemoving(null); setOrder(null); })}>{t("Delete")}</Button>
        </div>
      </Sheet>
    </div>
  );
}
