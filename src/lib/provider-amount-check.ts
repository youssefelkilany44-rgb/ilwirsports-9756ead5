/**
 * Did the provider actually collect what the order says it is worth?
 *
 * The webhook marked an order `paid` on the strength of a verified signature
 * and a "completed" status, and never once compared the amount HitPay reported
 * against `orders.total_cents`. A valid signature proves the message came from
 * the merchant account. It does not prove the sum.
 *
 * That gap matters in ordinary operation, not only under attack: a payment
 * request created against an older total, a partial capture, or a payment
 * settled in a different currency all arrive correctly signed and would have
 * been fulfilled as if they were exact.
 *
 * The rule this encodes:
 *
 *   MISMATCH  -> refuse. The order stays pending for a human.
 *   MATCH     -> proceed.
 *   ABSENT    -> proceed, and say so. Some topics legitimately omit the amount,
 *                and refusing to fulfil a real payment because a field is
 *                missing would be a worse bug than the one being closed.
 *
 * Pure and integer-only. The provider sends major units as a decimal string
 * ("212.63"); floats are used to parse it and never to decide anything.
 */

export type ProviderAmountVerdict =
  | { state: "match"; amountCents: number; currency: string }
  | { state: "absent"; detail: string }
  | { state: "mismatch"; detail: string };

/** "212.63" -> 21263. Returns null for anything not exactly a money literal. */
export function parseMajorUnitsToCents(raw: string | null | undefined): number | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  // Deliberately strict: no currency symbols, no thousands separators, no
  // exponent form. A value this function cannot read is reported as absent
  // rather than guessed at.
  if (!/^\d{1,12}(\.\d{1,2})?$/.test(trimmed)) return null;
  const [whole, fraction = ""] = trimmed.split(".");
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return Number.isSafeInteger(cents) ? cents : null;
}

export function verifyProviderAmount(
  payload: Record<string, string | undefined>,
  order: { total_cents?: number | null; currency?: string | null },
): ProviderAmountVerdict {
  const reportedCents = parseMajorUnitsToCents(payload.amount);
  const reportedCurrency = (payload.currency ?? "").trim().toUpperCase();

  if (reportedCents === null && !reportedCurrency) {
    return { state: "absent", detail: "provider payload carried no amount or currency" };
  }

  const expectedCents = order.total_cents;
  const expectedCurrency = (order.currency ?? "").trim().toUpperCase();

  // An order with no total or no currency cannot be checked against anything.
  // That is a data problem worth naming, not a reason to call the payment good.
  if (!Number.isSafeInteger(expectedCents ?? NaN) || !expectedCurrency) {
    return { state: "mismatch", detail: `order has no comparable total (total_cents=${String(expectedCents)}, currency=${expectedCurrency || "unset"})` };
  }

  if (reportedCurrency && reportedCurrency !== expectedCurrency) {
    return {
      state: "mismatch",
      detail: `currency ${reportedCurrency} does not match order currency ${expectedCurrency}`,
    };
  }

  if (reportedCents === null) {
    return {
      state: "absent",
      detail: `provider amount "${String(payload.amount ?? "")}" could not be read as money; currency ${reportedCurrency} matched`,
    };
  }

  if (reportedCents !== expectedCents) {
    return {
      state: "mismatch",
      detail: `provider collected ${reportedCurrency || expectedCurrency} ${(reportedCents / 100).toFixed(2)} but the order total is ${expectedCurrency} ${((expectedCents as number) / 100).toFixed(2)}`,
    };
  }

  return { state: "match", amountCents: reportedCents, currency: expectedCurrency };
}
