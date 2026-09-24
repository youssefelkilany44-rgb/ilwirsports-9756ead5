/**
 * HitPay webhook idempotency helper.
 *
 * HitPay retries webhook deliveries on non-2xx responses (and sometimes even
 * after 2xx). Without a dedupe gate, a retried "completed" event would
 * re-activate the same flex_players row and double-insert payment_audit_logs.
 *
 * Strategy: insert into `hitpay_webhook_events(payment_request_id, event_type)`
 * which has a UNIQUE constraint. Postgres returns SQLSTATE 23505 on duplicate
 * → we short-circuit the handler. Any other error is retryable infrastructure
 * failure: it must stop the handler before financial writes. Treating an
 * unavailable recorder as "not duplicate" would allow a webhook through with
 * no durable replay claim.
 *
 * The caller (route handler) MUST call this AFTER HMAC verification but
 * BEFORE any DB writes (orders/payments/flex_players/audit).
 */
import { parseMajorUnitsToCents } from "@/lib/provider-amount-check";

/** Same charge, different cumulative refunds must have different durable claims. */
export function hitpayDedupeEventType(status: string | null, refundedAmount: string | undefined): string | null {
  if (status !== "refunded" && status !== "partially_refunded") return status;
  const cents = parseMajorUnitsToCents(refundedAmount);
  return cents === null ? status : `refund:${status}:${cents}`;
}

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
  // Fail closed on caller error too: an empty key would claim one shared row
  // for every keyless delivery and turn the dedupe gate into a global latch
  // that answers "duplicate" to unrelated events.
  if (!args.paymentRequestId || !args.eventType) {
    throw new Error(
      "HITPAY_DEDUPE_UNAVAILABLE: refusing to claim a webhook event without a dedupe key",
    );
  }
  let result: { error: { code?: string; message?: string } | null };
  try {
    result = await admin.from("hitpay_webhook_events").insert({
      payment_request_id: args.paymentRequestId,
      event_type: args.eventType,
      raw_payload: args.payload as any,
    });
  } catch (e) {
    // The transport threw instead of returning `{ error }`: a dropped
    // connection, a timeout, a rejecting client. That is the same unavailable
    // gate, not a new case — same named error and same fail-closed handling
    // upstream, never a raw exception the caller did not plan for.
    const message = e instanceof Error ? e.message : String(e);
    throw new Error(`HITPAY_DEDUPE_UNAVAILABLE: ${message || "webhook event could not be recorded"}`);
  }
  const { error } = result;
  if (!error) return { duplicate: false };
  if (error.code === "23505") return { duplicate: true };
  throw new Error(`HITPAY_DEDUPE_UNAVAILABLE: ${error.message ?? "webhook event could not be recorded"}`);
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
): Promise<{ released: boolean; error?: string }> {
  try {
    const table = admin.from("hitpay_webhook_events");
    if (typeof table.delete !== "function") {
      return { released: false, error: "delete_not_available" };
    }
    const result = await table
      .delete()
      .eq("payment_request_id", args.paymentRequestId)
      .eq("event_type", args.eventType);
    if (result?.error) {
      const message = (result.error as { message?: string }).message ?? "delete failed";
      console.warn("[hitpay] idempotency release failed:", message);
      return { released: false, error: message };
    }
    return { released: true };
  } catch (e) {
    // A release must never throw: fulfilment already succeeded or the caller
    // already decided to retry, and an exception here would mask that outcome.
    // Non-Error throws (a string, a timeout object) still get a message.
    const message = e instanceof Error ? e.message : String(e);
    console.warn("[hitpay] idempotency release failed:", message);
    return { released: false, error: message };
  }
}
