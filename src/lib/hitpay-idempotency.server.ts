/**
 * HitPay webhook idempotency helper.
 *
 * HitPay retries webhook deliveries on non-2xx responses (and sometimes even
 * after 2xx). Without a dedupe gate, a retried "completed" event would
 * re-activate the same flex_players row and double-insert payment_audit_logs.
 *
 * Strategy: insert into `hitpay_webhook_events(payment_request_id, event_type)`
 * which has a UNIQUE constraint. Postgres returns SQLSTATE 23505 on duplicate
 * → we short-circuit the handler. Any other error is treated as soft (logged,
 * processing continues) to avoid losing legitimate events on a transient DB
 * hiccup.
 *
 * The caller (route handler) MUST call this AFTER HMAC verification but
 * BEFORE any DB writes (orders/payments/flex_players/audit).
 */
export interface HitpayAdminLike {
  from: (table: string) => {
    insert: (
      row: Record<string, unknown>,
    ) => Promise<{ error: { code?: string; message?: string } | null }>;
  };
}

export async function recordHitpayWebhookEvent(
  admin: HitpayAdminLike,
  args: { paymentRequestId: string; eventType: string; payload: unknown },
): Promise<{ duplicate: boolean }> {
  const { error } = await admin.from("hitpay_webhook_events").insert({
    payment_request_id: args.paymentRequestId,
    event_type: args.eventType,
    raw_payload: args.payload as any,
  });
  if (!error) return { duplicate: false };
  if (error.code === "23505") return { duplicate: true };
  console.warn("[hitpay] idempotency insert error:", error.message);
  return { duplicate: false };
}
