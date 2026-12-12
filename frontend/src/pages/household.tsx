import { useEffect, useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ArrowsClockwise, Check, Key, Trash, UserPlus, X } from "@phosphor-icons/react";
import { Button, Card, Chip, Field, IconButton, PageHeader, SectionTitle, Select, Sheet, Skeleton } from "@/components/ui";
import { CopyLink } from "@/components/CopyLink";
import { useErrorText } from "@/lib/errors";
import { useUser } from "@/lib/auth";
import { shortDate } from "@/lib/format";
import {
  createInvitation, decideJoin, householdKey, inviteLink, issuePasswordReset, joinRequestsKey, newJoinCode, resetLink, invitationsKey, membersKey, removeMember,
  revokeInvitation, saveHousehold, setMemberRole, useHousehold, useInvitations, useJoinRequests, useMembers, type InvitationCreated, type Member,
} from "@/lib/household";

const isEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());

export function Household() {
  const { t } = useTranslation();
  const me = useUser();
  const qc = useQueryClient();
  const isAdmin = me.role === "admin";
  const household = useHousehold();
  const members = useMembers();
  const invitations = useInvitations(isAdmin);
  const joinRequests = useJoinRequests(isAdmin);

  const [actionError, setActionError] = useState("");
  const [inviteOpen, setInviteOpen] = useState(false);
  const [toRemove, setToRemove] = useState<Member | null>(null);
  const [resetFor, setResetFor] = useState<Member | null>(null);
  const msg = useErrorText();
  const refreshMembers = () => qc.invalidateQueries({ queryKey: membersKey });

  const roleM = useMutation({
    mutationFn: (v: { id: number; role: "admin" | "member" }) => setMemberRole(v.id, v.role),
    onSuccess: () => setActionError(""),
    onError: (e) => setActionError(msg(e)),
    onSettled: refreshMembers,
  });
  const removeM = useMutation({
    mutationFn: (id: number) => removeMember(id),
    onSuccess: () => { setActionError(""); setToRemove(null); },
    onError: (e) => { setActionError(msg(e)); setToRemove(null); },
    onSettled: refreshMembers,
  });
  const codeM = useMutation({
    mutationFn: newJoinCode,
    onSuccess: (h) => qc.setQueryData(householdKey, h),
    onError: (e) => setActionError(msg(e)),
  });
  const decideM = useMutation({
    mutationFn: (v: { id: number; accept: boolean }) => decideJoin(v.id, v.accept),
    onSuccess: () => setActionError(""),
    onError: (e) => setActionError(msg(e)),
    onSettled: () => { void qc.invalidateQueries({ queryKey: joinRequestsKey }); void refreshMembers(); },
  });
  const revokeM = useMutation({
    mutationFn: (id: number) => revokeInvitation(id),
    onError: (e) => setActionError(msg(e)),
    onSettled: () => qc.invalidateQueries({ queryKey: invitationsKey }),
  });

  if (household.isError || members.isError) {
    return (
      <div>
        <PageHeader back="/settings" title={t("Household")} />
        <div role="alert" className="grid justify-items-start gap-3 rounded-card bg-clay-soft p-4">
          <p className="font-semibold">{t("We couldn't load your household")}</p>
          <Button onClick={() => { void household.refetch(); void members.refetch(); }}>{t("Try again")}</Button>
        </div>
      </div>
    );
  }
  if (household.isPending || members.isPending) {
    return (
      <div>
        <PageHeader back="/settings" title={t("Household")} />
        <div role="status" aria-label={t("Loading")} className="grid gap-3"><Skeleton className="h-14" /><Skeleton className="h-14" /><Skeleton className="w-1/2" /></div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader back="/settings" title={t("Household")} subtitle={household.data.name}
        actions={isAdmin ? <Button onClick={() => setInviteOpen(true)}><UserPlus size={18} aria-hidden />{t("Invite")}</Button> : undefined} />

      {actionError && <p role="alert" className="mb-4 rounded-field bg-clay-soft p-3 text-sm font-semibold text-up">{actionError}</p>}

      <Card className="py-1">
        <ul>
          {members.data.map((m) => (
            <li key={m.id} className="flex min-h-14 flex-wrap items-center gap-3 border-b border-dashed border-line py-2 last:border-0">
              <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-galet bg-sage-soft font-heading text-lg font-semibold">{(m.name || m.email)[0].toUpperCase()}</span>
              <div className="min-w-0 flex-1 basis-40">
                <p className="font-semibold">{m.name || m.email} {m.is_you && <Chip className="ml-1 text-xs">{t("You")}</Chip>}</p>
                <p className="truncate text-sm text-ink-2">{m.email}</p>
              </div>
              {isAdmin && !m.is_you ? (
                <>
                  <div className="[&>div>label]:sr-only">
                    <Select label={t("Role of {{name}}", { name: m.name || m.email })} value={m.role} disabled={roleM.isPending}
                      onChange={(e) => roleM.mutate({ id: m.id, role: e.target.value as "admin" | "member" })}>
                      <option value="member">{t("Member")}</option>
                      <option value="admin">{t("Admin")}</option>
                    </Select>
                  </div>
                  <IconButton label={t("Reset password for {{name}}", { name: m.name || m.email })} onClick={() => setResetFor(m)}><Key size={20} /></IconButton>
                  <IconButton label={t("Remove {{name}}", { name: m.name || m.email })} onClick={() => setToRemove(m)}><Trash size={20} /></IconButton>
                </>
              ) : (
                <Chip tone={m.role === "admin" ? "sage" : "neutral"}>{m.role === "admin" ? t("Admin") : t("Member")}</Chip>
              )}
            </li>
          ))}
        </ul>
      </Card>

      {isAdmin && joinRequests.data && joinRequests.data.length > 0 && (
        <>
          <SectionTitle>{t("Requests to join")}</SectionTitle>
          <Card className="py-1">
            <ul>
              {joinRequests.data.map((r) => (
                <li key={r.id} className="flex min-h-14 flex-wrap items-center gap-3 border-b border-dashed border-line py-2 last:border-0">
                  <div className="min-w-0 flex-1 basis-40"><p className="font-semibold">{r.name || r.email}</p><p className="truncate text-sm text-ink-2">{r.email}</p></div>
                  <Button variant="ghost" disabled={decideM.isPending} onClick={() => decideM.mutate({ id: r.id, accept: false })}><X size={18} aria-hidden />{t("Refuse")}</Button>
                  <Button disabled={decideM.isPending} onClick={() => decideM.mutate({ id: r.id, accept: true })}><Check size={18} aria-hidden />{t("Accept")}</Button>
                </li>
              ))}
            </ul>
          </Card>
        </>
      )}

      {isAdmin && household.data.join_code && (
        <>
          <SectionTitle action={
            <Button variant="ghost" disabled={codeM.isPending} onClick={() => codeM.mutate()}><ArrowsClockwise size={18} aria-hidden />{t("New code")}</Button>
          }>{t("Household code")}</SectionTitle>
          <Card className="grid gap-2 p-4">
            <p className="text-sm text-ink-2">{t("Share this code: whoever enters it can ask to join. You accept or refuse each request.")}</p>
            <CopyLink value={household.data.join_code} label={t("Household code")} />
          </Card>
        </>
      )}

      {isAdmin && invitations.data && invitations.data.length > 0 && (
        <>
          <SectionTitle>{t("Pending invitations")}</SectionTitle>
          <Card className="py-1">
            <ul>
              {invitations.data.map((i) => (
                <li key={i.id} className="flex min-h-14 items-center gap-3 border-b border-dashed border-line py-2 last:border-0">
                  <div className="min-w-0 flex-1"><p className="truncate font-semibold">{i.email}</p><p className="text-sm text-ink-2">{t("Expires {{date}}", { date: shortDate(i.expires_at) })}</p></div>
                  <IconButton label={t("Revoke invitation for {{email}}", { email: i.email })} onClick={() => revokeM.mutate(i.id)}><X size={20} /></IconButton>
                </li>
              ))}
            </ul>
          </Card>
        </>
      )}

      <SectionTitle>{t("Household details")}</SectionTitle>
      <DetailsForm key={household.data.id + household.data.name + household.data.people_count} isAdmin={isAdmin} initial={household.data} />

      <InviteSheet open={inviteOpen} onClose={() => { setInviteOpen(false); void qc.invalidateQueries({ queryKey: invitationsKey }); }} />

      <ResetSheet member={resetFor} onClose={() => setResetFor(null)} />

      <Sheet open={!!toRemove} onClose={() => setToRemove(null)} title={t("Remove {{name}}?", { name: toRemove?.name || toRemove?.email || "" })}>
        <p className="mb-4 text-ink-2">{t("They'll lose access to your household's lists, stock and planning.")}</p>
        <div className="flex justify-end gap-3">
          <Button variant="ghost" onClick={() => setToRemove(null)}>{t("Cancel")}</Button>
          <Button variant="danger" disabled={removeM.isPending} onClick={() => toRemove && removeM.mutate(toRemove.id)}>{t("Remove")}</Button>
        </div>
      </Sheet>
    </div>
  );
}

function DetailsForm({ isAdmin, initial }: { isAdmin: boolean; initial: { name: string; people_count: number } }) {
  const { t } = useTranslation();
  const msg = useErrorText();
  const qc = useQueryClient();
  const [name, setName] = useState(initial.name);
  const [people, setPeople] = useState(String(initial.people_count));
  const [errors, setErrors] = useState<{ name?: string; people?: string }>({});
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (!saved) return;
    const id = window.setTimeout(() => setSaved(false), 2500);
    return () => window.clearTimeout(id);
  }, [saved]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (pending) return;
    const n = Number(people);
    const next: typeof errors = {};
    if (!name.trim()) next.name = t("A name is required");
    if (!Number.isInteger(n) || n < 1 || n > 20) next.people = t("Enter a number between 1 and 20");
    setErrors(next);
    if (Object.keys(next).length) return;
    setPending(true);
    setError("");
    try {
      await saveHousehold({ name: name.trim(), people_count: n });
      await qc.invalidateQueries({ queryKey: householdKey });
      setSaved(true);
    } catch (err) {
      setError(msg(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate>
      <Card className="grid gap-4">
        {error && <p role="alert" className="rounded-field bg-clay-soft p-3 text-sm font-semibold text-up">{error}</p>}
        <Field label={t("Household name")} value={name} readOnly={!isAdmin} onChange={(e) => setName(e.target.value)} error={errors.name} />
        <Field label={t("People at the table")} inputMode="numeric" value={people} readOnly={!isAdmin} onChange={(e) => setPeople(e.target.value)} error={errors.people} />
        {isAdmin && (
          <div className="flex items-center gap-3">
            <Button type="submit" disabled={pending}>{t("Save")}</Button>
            <p role="status" className="text-sm font-semibold text-sage">{saved ? t("Saved") : ""}</p>
          </div>
        )}
      </Card>
    </form>
  );
}

function InviteSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const msg = useErrorText();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"member" | "admin">("member");
  const [emailError, setEmailError] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [created, setCreated] = useState<InvitationCreated | null>(null);

  // Réinitialise le formulaire à chaque ouverture.
  useEffect(() => {
    if (open) { setEmail(""); setRole("member"); setEmailError(""); setError(""); setCreated(null); }
  }, [open]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (pending) return;
    setError("");
    if (!isEmail(email)) return setEmailError(t("Enter a valid email address"));
    setEmailError("");
    setPending(true);
    try {
      setCreated(await createInvitation(email.trim(), role));
    } catch (err) {
      setError(msg(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title={t("Invite a member")}>
      {created ? (
        <div className="grid gap-3">
          <p className="font-semibold">{created.email}</p>
          <p className="text-sm text-ink-2">
            {created.emailed ? t("We emailed them this link. You can also share it — it's shown only once.") : t("Send them this link — it's shown only once.")}
          </p>
          <CopyLink value={inviteLink(created.token)} />
          <div className="flex justify-end"><Button onClick={onClose}>{t("Done")}</Button></div>
        </div>
      ) : (
        <form className="grid gap-4" onSubmit={submit} noValidate>
          {error && <p role="alert" className="rounded-field bg-clay-soft p-3 text-sm font-semibold text-up">{error}</p>}
          <Field label={t("Email")} type="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} error={emailError} />
          <Select label={t("Role")} value={role} onChange={(e) => setRole(e.target.value as "member" | "admin")}>
            <option value="member">{t("Member")}</option>
            <option value="admin">{t("Admin")}</option>
          </Select>
          <Button type="submit" disabled={pending}>{t("Create invitation")}</Button>
        </form>
      )}
    </Sheet>
  );
}

function ResetSheet({ member, onClose }: { member: Member | null; onClose: () => void }) {
  const { t } = useTranslation();
  const msg = useErrorText();
  const [token, setToken] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const name = member?.name || member?.email || "";

  // Repart de zéro à chaque ouverture : un lien n'est jamais réaffiché.
  useEffect(() => {
    if (member) { setToken(null); setError(""); }
  }, [member]);

  async function create() {
    if (!member || pending) return;
    setPending(true);
    setError("");
    try {
      setToken((await issuePasswordReset(member.id)).token);
    } catch (err) {
      setError(msg(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <Sheet open={!!member} onClose={onClose} title={t("Reset password for {{name}}", { name })}>
      {token ? (
        <div className="grid gap-3">
          <p className="text-sm text-ink-2">{t("Send this link to {{name}}. It's valid for 24 hours and shown only once. Creating a new one cancels this one.", { name })}</p>
          <CopyLink value={resetLink(token)} />
          <div className="flex justify-end"><Button onClick={onClose}>{t("Done")}</Button></div>
        </div>
      ) : (
        <div className="grid gap-4">
          {error && <p role="alert" className="rounded-field bg-clay-soft p-3 text-sm font-semibold text-up">{error}</p>}
          <p>{t("This creates a link that lets {{name}} choose a new password. Their current password keeps working until they use it.", { name })}</p>
          <Button onClick={create} disabled={pending}>{t("Create reset link")}</Button>
        </div>
      )}
    </Sheet>
  );
}
