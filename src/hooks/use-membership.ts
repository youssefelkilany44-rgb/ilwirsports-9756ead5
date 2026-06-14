/**
 * useMembership() — single hook for the current user's effective tier.
 *
 * Hydrates the in-memory `_setCachedTier` cache so existing synchronous
 * `getMembershipTier(userId)` call sites (player card visuals, etc.) keep
 * working. Fail-OPEN: on any error/loading we return tier="free" and
 * isReady=false so callers can decide whether to render a fallback.
 */
import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useAuthReady } from "@/hooks/use-user-id";
import { _setCachedTier, hasPerk, type MembershipTier, type PerkKey } from "@/lib/membership-perks";
import { getMyMembership } from "@/lib/membership.functions";

export function useMembership() {
  const { user, isReady } = useAuthReady();
  const fetchFn = useServerFn(getMyMembership);

  const q = useQuery({
    queryKey: ["membership", user?.id ?? null],
    queryFn: async () => {
      try {
        const r = await fetchFn();
        return (r?.tier ?? "free") as MembershipTier;
      } catch {
        return "free" as MembershipTier;
      }
    },
    enabled: isReady && !!user?.id,
    staleTime: 60_000,
  });

  useEffect(() => {
    if (user?.id && q.data) _setCachedTier(user.id, q.data);
  }, [user?.id, q.data]);

  const tier: MembershipTier = q.data ?? "free";
  return {
    tier,
    isReady: isReady && q.isFetched,
    isLoading: q.isLoading,
    has: (perk: PerkKey) => hasPerk(tier, perk),
  };
}
