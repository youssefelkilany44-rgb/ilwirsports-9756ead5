import type { MembershipTier } from "@/lib/membership-perks";

export type FlexRatingMembershipState = MembershipTier | "visitor" | "unknown" | "unavailable";

export type FlexRatingAccess = {
  state: FlexRatingMembershipState;
  canViewHistory: boolean;
  showUnavailable: boolean;
};

/**
 * Keep the public profile honest while the viewer's membership query settles.
 * A visitor may see the bounded event count; an authenticated viewer whose
 * tier is unresolved must not be treated as Free or receive premium history.
 */
export function resolveFlexRatingAccess(input: {
  hasViewer: boolean;
  isResolved: boolean;
  isError: boolean;
  isLoading: boolean;
  isReady: boolean;
  tier: MembershipTier | null;
}): FlexRatingAccess {
  if (!input.hasViewer) {
    return { state: "visitor", canViewHistory: false, showUnavailable: false };
  }
  if (input.isError || (input.isReady && !input.tier)) {
    return { state: "unavailable", canViewHistory: false, showUnavailable: true };
  }
  if (input.isResolved && (input.tier === "pro" || input.tier === "elite")) {
    return { state: input.tier, canViewHistory: true, showUnavailable: false };
  }
  if (input.isResolved && input.tier) {
    return { state: input.tier, canViewHistory: false, showUnavailable: false };
  }
  // The authenticated query is still unresolved. Never label this Free.
  return { state: "unknown", canViewHistory: false, showUnavailable: true };
}

export function flexProfileQueryKey(userId: string, state: FlexRatingMembershipState) {
  return ["flex-profile", userId, state] as const;
}

export function formatBoundedMatchCount(count: number, capped: boolean): string {
  return `${Math.max(0, count)}${capped ? "+" : ""}`;
}
