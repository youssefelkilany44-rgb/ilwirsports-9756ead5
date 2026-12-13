/**
 * One durable place to record that a money-adjacent step did not do what the
 * customer was told it did.
 *
 * The HitPay webhook already learned this lesson: eight of its side effects
 * were `catch { console.warn(...) }` and nothing else, so a customer whose
 * receipt never sent left no trace anywhere a person could query. Those now
 * write `payment_audit_logs` rows.
 *
 * The same shape existed in the membership cancel path — `hitpayCancelRecurring`
 * returned `false` when HitPay was not configured, all three callers discarded
 * the return value, and the caller answered `{ ok: true }`. The subscription was
 * never cancelled and the customer kept being charged.
 *
 * So this is deliberately NOT a new subsystem. It is the webhook's recorder,
 * lifted out of that one route file so every path that takes or stops money
 * writes to the same table an operator already reads.
 *
 * Server-only. Never throws: an audit write must not be the thing that fails a
 * transaction it is only describing.
 */

export type PaymentAuditRow = {
  payment_id?: string | null;
  actor_id?: string | null;
  /** Commerce/webhook observations belong in webhook_events, not participant-payment audit. */
  subject_type?: "participant_payment" | "commerce_webhook";
  provider_reference?: string | null;
  order_id?: string | null;
  action: string;
  previous_status?: string | null;
  new_status?: string | null;
  reason?: string | null;
  /**
   * Only meaningful for commerce_webhook rows. Omitted means true - the row describes a delivery that
   * passed signature verification, which is what every webhook call site means. A caller recording
   * something that never authenticated passes null rather than inherit a true it did not earn.
   */
  signature_valid?: boolean | null;
  /** Omitted means 200, the status a verified delivery returns. */
  http_status?: number | null;
};

export async function logPaymentAudit(row: PaymentAuditRow): Promise<void> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const query = row.subject_type === "commerce_webhook"
      ? supabaseAdmin.from("webhook_events").insert({
          provider: "hitpay",
          event_type: row.action,
          order_id: row.order_id ?? null,
          payment_id: null,
          signature_valid: row.signature_valid ?? true,
          http_status: row.http_status ?? 200,
          payload: {
            subject_type: row.subject_type,
            provider_reference: row.provider_reference ?? null,
            previous_status: row.previous_status ?? null,
            new_status: row.new_status ?? null,
          },
          error: row.reason ?? null,
        } as any)
      : supabaseAdmin.from("payment_audit_logs").insert({
          payment_id: row.payment_id ?? null,
          actor_id: row.actor_id ?? null,
          action: row.action,
          previous_status: row.previous_status ?? null,
          new_status: row.new_status ?? null,
          reason: row.reason ?? null,
        } as any);
    const { error } = await query;
    if (error) throw error;
  } catch (error) {
    console.warn("[payment-audit] insert failed", (error as Error).message);
  }
}

/**
 * A background step failed and the surrounding action must survive it — but
 * nobody should have to read a server log to find out. On a Worker that console
 * line is the only trace and it is gone by morning.
 */
export async function reportNonFatalPaymentStep(
  step: string,
  subject: string | null,
  error: unknown,
  actorId: string | null = null,
): Promise<void> {
  const message = error instanceof Error ? error.message : String(error);
  console.warn(`[payment] ${step} failed`, message);
  await logPaymentAudit({
    actor_id: actorId,
    subject_type: "commerce_webhook",
    provider_reference: subject,
    action: `payment_step_failed:${step}`,
    reason: `${subject ?? "unknown"}: ${message}`.slice(0, 500),
    // Not a delivery: nothing authenticated, and nothing answered with a status.
    signature_valid: null,
    http_status: null,
  });
}
