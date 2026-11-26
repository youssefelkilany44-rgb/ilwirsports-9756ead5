/**
 * The legacy admin_membership_kpis RPC sums current tier list prices for
 * active memberships, including grants/trials, and does not attest currency,
 * payment mode, settlement or renewal cadence. Never publish this as MRR.
 */
export function projectMembershipKpis(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Membership KPIs unavailable");
  }
  const kpis = {...value as Record<string, number | string | null>};
  return {
    ...kpis,
    mrr_cents: null,
    mrr_basis: "unavailable_no_reconciled_recurring_payment_ledger" as const,
  };
}

/** A billing intent is a request, not a confirmed receipt or revenue. */
export function describeMembershipIntentMoney(row: {
  amount_cents?: unknown;
  currency?: unknown;
  payment_mode?: unknown;
}): { amount: string; mode: "live" | "sandbox" | "unknown" } {
  const currency = row.currency;
  const cents = row.amount_cents;
  const mode = row.payment_mode === "live" || row.payment_mode === "sandbox" ? row.payment_mode : "unknown";
  if (typeof currency !== "string" || !/^[A-Z]{3}$/.test(currency) ||
      typeof cents !== "number" || !Number.isSafeInteger(cents) || cents < 0) {
    return {amount:"Unverified amount",mode};
  }
  return {amount:currency + " " + (cents / 100).toFixed(2),mode};
}
