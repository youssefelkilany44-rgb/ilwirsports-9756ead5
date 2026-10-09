/**
 * D-196: `notification_history.delivered_at` carries `DEFAULT now()`, so a row
 * inserted without an explicit value already has delivered_at = created_at
 * (both defaults read the same transaction timestamp). A device delivery ack
 * is still outstanding while delivered_at is NULL (outbox rows insert NULL) or
 * still equal to created_at. Any later value means a device already stamped it.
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
