/**
 * useMembership() — single hook for the current user's effective tier.
 *
 * Returns tier + the underlying membership row id / period_start so callers
 * (e.g. the Playbook) can react to a brand-new cycle vs. the same one.
 * Hydrates `_setCachedTier` for the existing synchronous lookups. A realtime
 * subscription on the user's `memberships` rows invalidates the query so
 * admin actions reflect without a manual refresh.
 *
 * Read failures are fail-closed for membership presentation. The safe
 * `has()` fallback still treats an unresolved user as free for gating, but
 * callers receive `tier: null` so a failed read can never be presented as a
 * confirmed Free membership.
 */
import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useAuthReady } from "@/hooks/use-user-id";
import { createSafeChannel } from "@/integrations/supabase/safe-channel";
import { _setCachedTier, hasPerk, type MembershipTier, type PerkKey } from "@/lib/membership-perks";
import { getMyMembership } from "@/lib/membership.functions";

type MembershipQueryData = {
  tier: MembershipTier | null;
  membership_id: string | null;
  period_start: string | null;
  /** D8-F2: status of the row that produced `tier` (active | cancelled | null). */
  status: string | null;
  /** D8-F2: end of the paid period the current tier is entitled to. */
  period_end: string | null;
  is_trial: boolean;
  trial_used: boolean;
  /** "memberships" | "provider" | null — which record produced the tier. */
  tier_source: string | null;
  ok: boolean;
  reason?: string;
};

export function useMembership() {
  const { user, isReady } = useAuthReady();
  const fetchFn = useServerFn(getMyMembership);
  const qc = useQueryClient();

  const q = useQuery({
    queryKey: ["membership", user?.id ?? null],
    queryFn: async (): Promise<MembershipQueryData> => {
      try {
        const r = await fetchFn();
        const ok = r?.ok === true;
        return {
          tier: ok ? ((r?.tier ?? null) as MembershipTier | null) : null,
          membership_id: r?.membership_id ?? null,
          period_start: r?.period_start ?? null,
          status: r?.status ?? null,
          period_end: r?.period_end ?? null,
          is_trial: r?.is_trial === true,
          trial_used: r?.trial_used === true,
          tier_source: (r?.tier_source ?? null) as string | null,
          ok,
          reason: ok ? undefined : "Membership status unavailable",
        };
      } catch {
        return {
          tier: null,
          membership_id: null,
          period_start: null,
          status: null,
          period_end: null,
          is_trial: false,
          trial_used: false,
          tier_source: null,
          ok: false,
          reason: "Membership status unavailable",
        };
      }
    },
    enabled: isReady && !!user?.id,
    staleTime: 60_000,
  });

  useEffect(() => {
    if (user?.id && q.data?.ok && q.data.tier) _setCachedTier(user.id, q.data.tier);
  }, [user?.id, q.data?.ok, q.data?.tier]);

  // Realtime: any change to this user's membership rows refreshes the query
  // so cancel / reset / re-subscribe propagate without a manual refresh.
  // createSafeChannel guarantees this can never crash the page.
  useEffect(() => {
    if (!user?.id) return;
    return createSafeChannel(`membership:${user.id}`, (ch) =>
      ch.on(
        "postgres_changes",
        { event: "*", schema: "public", table: "memberships", filter: `user_id=eq.${user.id}` },
        () => qc.invalidateQueries({ queryKey: ["membership", user.id] }),
      ),
    );
  }, [user?.id, qc]);

  // Focus / visibility fallback — when the tab regains focus, refetch
  // membership. Covers the case where realtime is unavailable or dropped.
  useEffect(() => {
    if (!user?.id || typeof window === "undefined") return;
    const refetch = () => {
      try {
        qc.invalidateQueries({ queryKey: ["membership", user.id] });
      } catch {
        /* ignore */
      }
    };
    const onVisibility = () => {
      if (typeof document !== "undefined" && document.visibilityState === "visible") refetch();
    };
    window.addEventListener("focus", refetch);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("focus", refetch);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [user?.id, qc]);

  const tier = q.data?.tier ?? null;
  const isReadyForMembership = isReady && q.isFetched;
  const isResolved = isReadyForMembership && q.data?.ok === true && tier !== null;
  const isError = isReadyForMembership && q.data?.ok === false;
  return {
    hasUser: !!user?.id,
    tier,
    membershipId: q.data?.membership_id ?? null,
    periodStart: q.data?.period_start ?? null,
    /** D8-F2: "active" | "cancelled" | null — the status of the effective row. */
    status: q.data?.status ?? null,
    /** D8-F2: ISO end of the paid period, for honest end-date copy. */
    periodEnd: q.data?.period_end ?? null,
    isTrial: q.data?.is_trial === true,
    /** Where the tier came from: the memberships table or the payment provider. */
    tierSource: q.data?.tier_source ?? null,
    trialUsed: q.data?.trial_used === true,
    isReady: isReadyForMembership,
    isResolved,
    isError,
    isLoading: q.isLoading,
    has: (perk: PerkKey) => hasPerk(tier ?? "free", perk),
  };
}
