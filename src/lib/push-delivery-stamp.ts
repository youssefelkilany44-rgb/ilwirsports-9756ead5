/**
 * D-196: `notification_history.delivered_at` carries `DEFAULT now()`, so a row
 * inserted without an explicit value already has delivered_at = created_at
 * (both defaults read the same transaction timestamp). These legacy columns
 * cannot prove device delivery. Keep this compatibility predicate for old
 * diagnostics only; verified v2 metrics use push_received_at and receipts.
 */
export function isUnackedDelivery(row: {
  delivered_at: string | null;
  created_at: string;
}): boolean {
  if (row.delivered_at === null) return true;
  const d = Date.parse(row.delivered_at);
  const c = Date.parse(row.created_at);
  return Number.isFinite(d) && Number.isFinite(c) && d === c;
}

export function pushReceiptState(row: {
  push_metrics_version?: number;
  push_state?: string;
  push_received_at?: string | null;
  push_displayed_at?: string | null;
  push_opened_at?: string | null;
  push_clicked_at?: string | null;
}): string {
  if (row.push_metrics_version !== 2) return "legacy_ambiguous";
  if (row.push_clicked_at) return "clicked";
  if (row.push_opened_at) return "opened";
  if (row.push_displayed_at) return "displayed";
  if (row.push_received_at) return "device_received";
  return row.push_state ?? "unknown";
}
