/**
 * useMembership() — single hook for the current user's effective tier.
 *
 * Returns tier + the underlying membership row id / period_start so callers
 * (e.g. the Playbook) can react to a brand-new cycle vs. the same one.
 * Hydrates `_setCachedTier` for the existing synchronous lookups. A realtime
 * subscription on the user's `memberships` rows invalidates the query so
 * admin actions reflect without a manual refresh.
 *
 * Fail-OPEN: any error returns tier="free" so callers can degrade gracefully.
 */
import { useEffect, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useAuthReady } from "@/hooks/use-user-id";
import { supabase } from "@/integrations/supabase/client";
import { _setCachedTier, hasPerk, type MembershipTier, type PerkKey } from "@/lib/membership-perks";
import { getMyMembership } from "@/lib/membership.functions";

export function useMembership() {
  const { user, isReady } = useAuthReady();
  const fetchFn = useServerFn(getMyMembership);
  const qc = useQueryClient();

  const q = useQuery({
    queryKey: ["membership", user?.id ?? null],
    queryFn: async () => {
      try {
        const r = await fetchFn();
        return {
          tier: (r?.tier ?? "free") as MembershipTier,
          membership_id: r?.membership_id ?? null,
          period_start: r?.period_start ?? null,
        };
      } catch {
        return { tier: "free" as MembershipTier, membership_id: null, period_start: null };
      }
    },
    enabled: isReady && !!user?.id,
    staleTime: 60_000,
  });

  useEffect(() => {
    if (user?.id && q.data?.tier) _setCachedTier(user.id, q.data.tier);
  }, [user?.id, q.data?.tier]);

  // Realtime: any change to this user's membership rows refreshes the query
  // so cancel / reset / re-subscribe propagate without a manual refresh.
  // Per-instance suffix avoids "cannot add postgres_changes callbacks after
  // subscribe()" when multiple components mount this hook (or StrictMode
  // double-invokes the effect) on the same user id.
  const instanceIdRef = useRef<string>(Math.random().toString(36).slice(2));
  useEffect(() => {
    if (!user?.id) return;
    const ch = supabase
      .channel(`membership:${user.id}:${instanceIdRef.current}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "memberships", filter: `user_id=eq.${user.id}` },
        () => {
          qc.invalidateQueries({ queryKey: ["membership", user.id] });
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [user?.id, qc]);

  const tier: MembershipTier = q.data?.tier ?? "free";
  return {
    tier,
    membershipId: q.data?.membership_id ?? null,
    periodStart: q.data?.period_start ?? null,
    isReady: isReady && q.isFetched,
    isLoading: q.isLoading,
    has: (perk: PerkKey) => hasPerk(tier, perk),
  };
}
