export type MembershipPaymentPresentation = "ready" | "checking" | "paused" | "unavailable";
export function membershipPaymentPresentation(input: {available: boolean; checking: boolean; paused: boolean; error: boolean}): MembershipPaymentPresentation {
  if (input.checking) return "checking";
  if (input.error) return "unavailable";
  if (input.paused) return "paused";
  return input.available ? "ready" : "unavailable";
}
export const membershipPaymentLabel: Record<Exclude<MembershipPaymentPresentation,"ready">,string> = {
  checking: "Checking payment options...",
  paused: "Checkout is paused",
  unavailable: "Checkout unavailable",
};
export function membershipPlanButtonLabel(input:{isCurrent:boolean;payment:MembershipPaymentPresentation;redirecting:boolean;actionLabel:string}):string {
  if(input.isCurrent) return "Current plan";
  if(input.redirecting) return "Redirecting...";
  if(input.payment!=="ready") return membershipPaymentLabel[input.payment];
  return input.actionLabel;
}
/**
 * Caption under the tier avatar on the plan cards. Only the plan the member
 * already holds is captioned; every other card is simply the plan it sells.
 * "Preview" was a design-review word that reached the live purchase screen
 * (22 Dec 2026), where it read as an unfinished feature on the row that takes
 * money, so it is gone rather than gated.
 */
export function membershipPreviewLabel(isCurrent:boolean, label:string):string {
  return isCurrent ? "Your plan · "+label : label;
}


type ReturnPaidTier = "plus" | "pro" | "elite";
export type MembershipReturnPresentation =
  | { ok: true; tier: ReturnPaidTier; state: "active" }
  | { ok: false; tier: null; state: "sandbox_confirmed"; reason: "sandbox_no_entitlement" }
  | { ok: false; tier: null; state: "pending"; reason: "payment_confirmation_pending" };

/** Only a committed, explicitly Live receipt may unlock the production arrival. */
export function membershipReturnPresentation(raw: unknown): MembershipReturnPresentation {
  const pending = { ok: false, tier: null, state: "pending", reason: "payment_confirmation_pending" } as const;
  if (!raw || typeof raw !== "object") return pending;
  const receipt = raw as Record<string, unknown>;
  if (receipt.ok !== true || (receipt.tier !== "plus" && receipt.tier !== "pro" && receipt.tier !== "elite")) return pending;
  if (receipt.payment_mode === "sandbox") return { ok: false, tier: null, state: "sandbox_confirmed", reason: "sandbox_no_entitlement" };
  if (receipt.payment_mode !== "live") return pending;
  return { ok: true, tier: receipt.tier, state: "active" };
}
