/**
 * Pure heuristic for "is this payment row suspicious?". Extracted so it can be
 * unit-tested independently from the Payments Console route.
 *
 * @param row              participant_payments row (loose shape)
 * @param sessionFee       session fee in cents (for amount-mismatch check)
 * @param hashCounts       map of receipt_hash -> count across this session.
 *                         Any hash with count > 1 marks every member of that
 *                         group as suspicious (duplicate receipt).
 */
export function isSuspicious(
  row: any,
  sessionFee?: number,
  hashCounts?: Map<string, number>,
): boolean {
  if (row.method === "upload" && !row.receipt_url) return true;
  if (
    sessionFee != null &&
    row.amount_cents != null &&
    row.amount_cents !== sessionFee
  )
    return true;
  if (
    row.receipt_hash &&
    hashCounts &&
    (hashCounts.get(row.receipt_hash) ?? 0) > 1
  )
    return true;
  if (row.receipt_flags?.suspicious) return true;
  return false;
}

/** Build a map of receipt_hash -> occurrence count from a list of rows. */
export function buildHashCounts(rows: Array<{ receipt_hash?: string | null }>) {
  const counts = new Map<string, number>();
  for (const r of rows) {
    if (!r.receipt_hash) continue;
    counts.set(r.receipt_hash, (counts.get(r.receipt_hash) ?? 0) + 1);
  }
  return counts;
}
