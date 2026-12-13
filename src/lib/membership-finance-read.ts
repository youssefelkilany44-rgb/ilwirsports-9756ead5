/**
 * The legacy admin_membership_kpis RPC sums current tier list prices for
 * active memberships, including grants/trials, and does not attest currency,
 * payment mode, settlement or renewal cadence. Never publish this as MRR.
 */
/**
 * The admin strip reads four separate figures from `admin_membership_kpis`:
 * live revenue (the sum of reconciled live charge receipts), sandbox members,
 * grant members, and unreconciled members. They are never added together: one
 * number that mixes money that exists with money that does not is how a
 * revenue figure stops being true.
 *
 * `live_revenue_cents` is null when the receipts disagree on currency, and the
 * strip shows "-" rather than a sum of ringgit and dollars.
 */
export function projectMembershipKpis(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Membership KPIs unavailable");
  }
  const kpis = { ...(value as Record<string, number | string | null>) };
  const cents = kpis.live_revenue_cents;
  const ccy =
    typeof kpis.live_revenue_currency === "string" ? kpis.live_revenue_currency : "MYR";
  const amount =
    typeof cents === "number" && Number.isSafeInteger(cents) && cents >= 0 ? cents : null;
  return {
    ...kpis,
    live_revenue_amount: amount === null ? "—" : `${ccy} ${(amount / 100).toFixed(2)}`,
    live_revenue_state: amount === null ? ("unavailable" as const) : ("known" as const),
    // Legacy key: the RPC now computes this from reconciled live receipts only.
    mrr_cents: amount,
    mrr_basis: "reconciled_live_receipts" as const,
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
