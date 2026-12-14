/**
 * The one shape the membership page treats as a plan-switch request.
 *
 * resolve_membership_checkout_slot_v2 returns switch_required with a sibling tier
 * when the member already holds an active subscription on another plan. The server
 * passes it through as exactly `switch_required:<tier>`; anything wrapped around it
 * (for example `membership_resolve_unverified:switch_required`) is a different
 * failure and must not open the switch dialog.
 */
export type SwitchTier = "plus" | "pro" | "elite";

export function parseMembershipSwitchAsk(rawMsg: string): SwitchTier | null {
  const m = /^switch_required:(plus|pro|elite)$/.exec(typeof rawMsg === "string" ? rawMsg : "");
  return m ? (m[1] as SwitchTier) : null;
}
