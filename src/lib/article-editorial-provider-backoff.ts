/**
 * Spec036 R214: source-independent provider reliability circuit breaker.
 *
 * Pause an editorial generation when TWO consecutive recent provider
 * failures occur. Prevent burning the remaining daily AI claims on an outage
 * without changing any writer, readiness, manual-lock or publishing gate.
 * Completed/skipped work interrupts the streak. No article body is inspected.
 */
export type EditorialRunReceipt = {
  status: string | null;
  detail: string | null;
  claimed_at: string | null;
};

const PROVIDER_FAILURE = /(?:timeout|timed?\s*out|abort(?:ed)?|invalid[ _-]?json|editorial_response_(?:empty|schema_invalid|oversized)|editorial_output_truncated|editorial_gateway_http_(?:429|500|502|503|504)|editorial_finish_reason_)/i;
const WINDOW_MS = 3 * 60 * 60 * 1000;

export function editorialProviderShouldPause(
  receipts: readonly EditorialRunReceipt[],
  now: Date = new Date(),
): boolean {
  const time = now.getTime();
  if (!Number.isFinite(time)) return true;
  const recent = receipts
    .filter((r) => {
      const stamp = Date.parse(r.claimed_at ?? "");
      return Number.isFinite(stamp) && stamp <= time && stamp >= time - WINDOW_MS;
    })
    .sort((a, b) => Date.parse(b.claimed_at ?? "") - Date.parse(a.claimed_at ?? ""));

  let streak = 0;
  for (const receipt of recent) {
    if (receipt.status !== "failed" || !PROVIDER_FAILURE.test(receipt.detail ?? "")) break;
    streak++;
    if (streak >= 2) return true;
  }
  return false;
}
