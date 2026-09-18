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
 *   ABSENT    -> do not fulfil. The caller records the delivery as needing
 *                reconciliation. A missing or unreadable amount, or a missing
 *                currency, is not payment authority.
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

  // Both fields are provider evidence, not optional display data. Currency is
  // intentionally checked before any order currency can be used as a fallback:
  // an omitted provider currency must never inherit the order's currency.
  if (!reportedCurrency) {
    return { state: "absent", detail: "provider payload carried no currency" };
  }

  if (reportedCents === null) {
    return {
      state: "absent",
      detail: payload.amount
        ? `provider amount "${payload.amount}" could not be read as money`
        : "provider payload carried no amount",
    };
  }

  // Zero or negative takings are never payment authority, even against a
  // zero-total order: fulfilling on 0.00 ships goods nobody paid for. A
  // negative literal cannot reach here today (the money regex rejects the
  // sign, so it reports absent above), but the fulfilment rule must not
  // depend on a parser detail — refuse non-positive sums explicitly.
  if (reportedCents <= 0) {
    return {
      state: "mismatch",
      detail: `provider amount must be greater than zero (got "${payload.amount}")`,
    };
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

  if (reportedCents !== expectedCents) {
    return {
      state: "mismatch",
      detail: `provider collected ${reportedCurrency || expectedCurrency} ${(reportedCents / 100).toFixed(2)} but the order total is ${expectedCurrency} ${((expectedCents as number) / 100).toFixed(2)}`,
    };
  }

  return { state: "match", amountCents: reportedCents, currency: expectedCurrency };
}

/**
 * Extract the provider's own event time from a webhook payload, if present.
 * HitPay charge payloads carry created_at/updated_at/closed_at (ISO 8601
 * with offset); subscription_updated carries updated_at. Preference order
 * follows event semantics: updated_at (last provider mutation) first.
 * Returns a normalized ISO string or null when absent/unparseable — never
 * fabricated. Null means "unorderable": the RPC applies legacy behavior.
 */
export function extractProviderEventTime(
  payload: Record<string, unknown> | null | undefined,
): string | null {
  if (!payload || typeof payload !== "object") return null;
  for (const k of ["updated_at", "closed_at", "created_at"] as const) {
    const raw = (payload as Record<string, unknown>)[k];
    if (typeof raw === "string" && raw.length >= 10) {
      const ms = Date.parse(raw);
      if (Number.isFinite(ms)) return new Date(ms).toISOString();
    }
  }
  return null;
}
