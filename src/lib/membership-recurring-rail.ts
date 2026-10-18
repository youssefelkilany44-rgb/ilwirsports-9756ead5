/**
 * 021 T051 / FR-032 — the recurring rail a membership checkout will use. Pure, so the rule is testable without the
 * HitPay gateway. A tier with a HitPay plan ID uses `plan`. A tier without one uses `adhoc`, which needs a positive
 * amount. Otherwise the rail is `none`, and checkout fails closed. This helper does not re-check the amount on the
 * plan path: the positive-amount guard in the billing module runs first, so an invalid price never reaches here.
 */
export type RecurringRail = "plan" | "adhoc" | "none";

export function recurringRailFor(input: {
  planId: string | null | undefined;
  amountCents: number | null | undefined;
}): RecurringRail {
  if (typeof input.planId === "string" && input.planId.trim().length > 0) return "plan";
  if (typeof input.amountCents === "number" && Number.isInteger(input.amountCents) && input.amountCents > 0) {
    return "adhoc";
  }
  return "none";
}
