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
    delete?: () => {
      eq: (column: string, value: unknown) => {
        eq: (column: string, value: unknown) => Promise<{ error: unknown }>;
      };
    };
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

/**
 * Undo the dedupe claim when fulfilment failed.
 *
 * The gate is taken BEFORE any writes, which is correct: it stops a retry from
 * fulfilling the same event twice. But it also means a delivery that verified,
 * claimed the key, then failed to move the order would be answered "duplicate
 * ignored" on every later retry - the order could never recover, and the
 * failure would be permanent and invisible.
 *
 * So: keep the claim when fulfilment succeeded, release it when it did not.
 * Idempotency protects a completed sale; it must not protect a failure.
 */
export async function releaseHitpayWebhookEvent(
  admin: HitpayAdminLike,
  args: { paymentRequestId: string; eventType: string },
): Promise<void> {
  try {
    const table = admin.from("hitpay_webhook_events");
    if (typeof table.delete !== "function") return;
    await table
      .delete()
      .eq("payment_request_id", args.paymentRequestId)
      .eq("event_type", args.eventType);
  } catch (e) {
    console.warn("[hitpay] idempotency release failed:", (e as Error).message);
  }
}
