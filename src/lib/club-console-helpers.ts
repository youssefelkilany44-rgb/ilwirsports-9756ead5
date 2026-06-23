/**
 * Pure helpers for the Club console (`/clubs/$clubId/manage`).
 * Extracted so Slice 6 tests can assert behaviour without rendering the route.
 */

export type MembershipStatus =
  | "pending_payment"
  | "active"
  | "expired"
  | "rejected"
  | "cancelled"
  | string;

export type MembershipPillState =
  | { kind: "actions" } // pending → show approve / reject buttons
  | { kind: "label"; label: string }; // anything else → status pill

/**
 * Decide what to render on the right side of a membership row.
 * Pending payments get inline approve/reject; everything else gets a pill.
 */
export function membershipPillState(status: MembershipStatus): MembershipPillState {
  if (status === "pending_payment") return { kind: "actions" };
  return { kind: "label", label: String(status) };
}

/** Canonical returnTo for the Club console upgrade CTA. */
export function clubConsoleReturnTo(clubId: string): string {
  return `/clubs/${clubId}/manage`;
}

/** Analytics payload shape for the upgrade CTA click. */
export function upgradeCtaAnalyticsPayload(args: {
  clubId: string;
  tier: string;
}) {
  return {
    clubId: args.clubId,
    current_tier: args.tier,
    source: "club_console_hero" as const,
  };
}
