/** Honest Malaysia-day Article Brain publishing receipts. No paid AI calls. */
export type HubRunReceipt = {
  status: string | null;
  detail: string | null;
  run_day: string;
};
export type HubDayEvidence = {
  day: string; attemptBudget: number; reserved: number; published: number;
  failed: number; qualitySkipped: number; inFlight: number;
  unresolvedCompleted: number; remainingSlots: number;
  caveat: string;
};
/** Legacy per-kind ledger only; the activated pipeline uses its combined DB policy. */
export function editorialLimitForHealth(value: string | undefined): number {
  if (value === undefined) return 5;
  if (!/^[0-9]+$/.test(value.trim())) return 0;
  return Math.max(0, Math.min(10, Number(value)));
}
export function summarizeHubDayReceipts(
  day: string, rows: readonly HubRunReceipt[], limit: number,
): HubDayEvidence {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error("Invalid Malaysia run day");
  const active = rows.filter(row => row.run_day === day);
  let published = 0, failed = 0, qualitySkipped = 0, inFlight = 0;
  let unresolvedCompleted = 0;
  for (const row of active) {
    if (row.status === "failed") {failed++;continue}
    if (row.status === "skipped") {qualitySkipped++;continue}
    if (row.status === "claimed") {inFlight++;continue}
    if (row.status === "completed") {
      let receipt: unknown = null;
      try {receipt = JSON.parse(row.detail ?? "");}catch{/* unverified receipt */}
      if (receipt && typeof receipt === "object" &&
        (receipt as { published?: unknown }).published === true) published++;
      else unresolvedCompleted++;
    }
  }
  return {
    day, attemptBudget:limit,reserved:active.length,published,failed,
    qualitySkipped,inFlight,unresolvedCompleted,
    remainingSlots:Math.max(0,limit-active.length),
    caveat:"A reserved AI generation attempt is not a published article. Cron dispatch success does not confirm publication. This count only includes persisted hub receipts for the specified Malaysia day.",
  };
}
