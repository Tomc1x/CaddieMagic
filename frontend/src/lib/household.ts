import { useQuery, type QueryClient } from "@tanstack/react-query";
import { api, ApiError } from "@/lib/api";

export type Household = { id: number; name: string; people_count: number; onboarded: boolean; join_code: string | null };
export type Member = { id: number; name: string; email: string; role: "admin" | "member"; is_you: boolean };
export type Invitation = { id: number; email: string; role: "admin" | "member"; expires_at: string; accepted: boolean };
export type InvitationCreated = Invitation & { token: string; emailed: boolean };
export type JoinRequest = { id: number; name: string; email: string; created_at: string };
export type MyJoinRequest = { id: number; household_name: string; status: "pending" | "accepted" | "refused"; created_at: string };

export const householdKey = ["household"] as const;
export const membersKey = ["household", "members"] as const;
export const invitationsKey = ["household", "invitations"] as const;
export const joinRequestsKey = ["household", "join-requests"] as const;
export const myJoinRequestKey = ["my-join-request"] as const;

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

/* Sans foyer : créer le sien ou demander à en rejoindre un (code + accord d'un admin) */
export const createHousehold = (data: { name: string; people_count: number }) => api<Household>("POST", "/households", data);
export const requestJoin = (code: string) => api<MyJoinRequest>("POST", "/households/join", { code });
export const cancelJoin = () => api<void>("DELETE", "/households/join");
export const useMyJoinRequest = () =>
  useQuery({
    queryKey: myJoinRequestKey,
    queryFn: async () => {
      try {
        return await api<MyJoinRequest>("GET", "/households/join");
      } catch (e) {
        if (e instanceof ApiError && e.status === 404) return null;
        throw e;
      }
    },
    refetchInterval: (q) => (q.state.data ? 15_000 : false), // l'admin peut répondre pendant qu'on attend
  });

/* Admin : code du foyer et demandes d'adhésion */
export const newJoinCode = () => api<Household>("POST", "/household/join-code");
export const useJoinRequests = (enabled: boolean) => useQuery({ queryKey: joinRequestsKey, queryFn: () => api<JoinRequest[]>("GET", "/household/join-requests"), enabled });
export const decideJoin = (id: number, accept: boolean) => api<void>("POST", `/household/join-requests/${id}`, { accept });

export const refreshHousehold = (qc: QueryClient) => qc.invalidateQueries({ queryKey: householdKey });
