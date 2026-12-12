import { useQuery, type QueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";

export type Household = { id: number; name: string; people_count: number; onboarded: boolean };
export type Member = { id: number; name: string; email: string; role: "admin" | "member"; is_you: boolean };
export type Invitation = { id: number; email: string; role: "admin" | "member"; expires_at: string; accepted: boolean };
export type InvitationCreated = Invitation & { token: string };

export const householdKey = ["household"] as const;
export const membersKey = ["household", "members"] as const;
export const invitationsKey = ["household", "invitations"] as const;

export const useHousehold = () => useQuery({ queryKey: householdKey, queryFn: () => api<Household>("GET", "/household") });
export const useMembers = () => useQuery({ queryKey: membersKey, queryFn: () => api<Member[]>("GET", "/household/members") });
export const useInvitations = (enabled: boolean) => useQuery({ queryKey: invitationsKey, queryFn: () => api<Invitation[]>("GET", "/household/invitations"), enabled });

export const saveHousehold = (data: { name: string; people_count: number }) => api<Household>("PUT", "/household", data);
export const completeOnboarding = () => api<Household>("POST", "/household/onboarded");
export const createInvitation = (email: string, role: "admin" | "member" = "member") => api<InvitationCreated>("POST", "/household/invitations", { email, role });
export const revokeInvitation = (id: number) => api<void>("DELETE", `/household/invitations/${id}`);
export const setMemberRole = (id: number, role: "admin" | "member") => api<Member>("PATCH", `/household/members/${id}`, { role });
export const removeMember = (id: number) => api<void>("DELETE", `/household/members/${id}`);

export type ResetIssued = { token: string; expires_at: string };
export const issuePasswordReset = (memberId: number) => api<ResetIssued>("POST", `/household/members/${memberId}/password-reset`);
/** Lien de réinitialisation à transmettre à un membre (valable 24 h, affiché une seule fois). */
export const resetLink = (token: string) => `${window.location.origin}/reset-password?token=${encodeURIComponent(token)}`;

/** Lien d'inscription à transmettre à la personne invitée. */
export const inviteLink = (token: string) => `${window.location.origin}/signup?invite=${encodeURIComponent(token)}`;

export const refreshHousehold = (qc: QueryClient) => qc.invalidateQueries({ queryKey: householdKey });
