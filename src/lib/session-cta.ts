/**
 * Pure primary-CTA label for the session-detail join button, in the
 * *direct-join* branch only (the flow reached when the viewer can join without
 * host approval — invite-gated and private-approval sessions render their own
 * branches upstream).
 *
 * D3.1: this branch performs an immediate join, so it must read "Join", never
 * "Request to Join" — that wording wrongly implied host approval for open/free
 * public sessions. Kept pure so the label contract is unit-testable without the
 * full route render harness.
 */
export function directJoinCtaLabel(state: { acting: boolean; full: boolean }): string {
  if (state.acting) return "Joining…";
  if (state.full) return "Join waitlist";
  return "Join session";
}
