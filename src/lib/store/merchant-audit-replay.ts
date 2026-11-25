/** Receipt checks for replaying a previously confirmed merchant operation.
 * The audit row is historical evidence, not current catalog state.
 * Fail closed if the stored target is absent, malformed, or different.
 */
function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

export function matchesKitPriceReceipt(after: unknown, prices: Record<string, number>): boolean {
  const stored = record(record(after)?.prices);
  return !!stored && Object.keys(stored).length === Object.keys(prices).length &&
    Object.entries(prices).every(([key, value]) => Object.hasOwn(stored, key) && stored[key] === value);
}

export function matchesShippingReceipt(
  after: unknown,
  change: { region: string; rate_cents: number; free_above_cents: number | null },
): boolean {
  const stored = record(record(after)?.updated_rate);
  return !!stored && stored.currency === "MYR" && stored.region === change.region &&
    stored.rate_cents === change.rate_cents && stored.free_above_cents === change.free_above_cents;
}
