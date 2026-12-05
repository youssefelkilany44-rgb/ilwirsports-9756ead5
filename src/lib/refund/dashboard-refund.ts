import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { assertRefundAdmin, CAPTURED_PAYMENT_STATUSES } from "./refund-order";

/**
 * Record-only "Mark as refunded".
 *
 * Refunds are issued ONLY in the HitPay dashboard. This records one that was
 * already issued there. It calls no provider API and moves no money. It writes
 * a confirmed refund_requests row (provider reference required, unique key per
 * order + reference) and settles it through the same settle_order_refund RPC
 * the verified webhook uses, so the order flips and analytics net out. If the
 * HitPay webhook also arrives, its cumulative snapshot equals the recorded
 * total and inserts nothing, so the refund is never counted twice.
 */
export const DASHBOARD_REFUND_NOTE = "refund issued in HitPay dashboard";

export interface RecordDashboardRefundInput {
  orderId: string;
  providerRef: string;
  /** Cents. Omit to record the full remaining captured amount. */
  amountCents?: number;
  note?: string;
}

export interface RecordDashboardRefundResult {
  status: "refunded";
  amountCents: number;
  providerRef: string;
  idempotencyKey: string;
  alreadyApplied: boolean;
  fullyRefunded: boolean;
}

export function dashboardRefundKey(orderId: string, providerRef: string): string {
  return `dashboard:${orderId}:${providerRef.trim().toLowerCase()}`;
}

export async function executeRecordDashboardRefund(
  input: RecordDashboardRefundInput,
  context: { supabase: any; userId: string },
  admin: any = supabaseAdmin,
): Promise<RecordDashboardRefundResult> {
  await assertRefundAdmin(context.supabase, context.userId);

  const providerRef = (input.providerRef ?? "").trim();
  if (providerRef.length < 3) {
    throw new Error(
      "REFERENCE_REQUIRED: enter the HitPay refund reference (from the dashboard) so this record can be matched to the provider.",
    );
  }
  if (input.amountCents !== undefined && (!Number.isInteger(input.amountCents) || input.amountCents <= 0)) {
    throw new Error("INVALID_AMOUNT: Refund amount must be a positive whole number of cents.");
  }
  const key = dashboardRefundKey(input.orderId, providerRef);

  const settle = async () => {
    const { data, error } = await admin.rpc("settle_order_refund", { _key: key });
    if (error || data?.settled !== true) {
      throw new Error(
        `REFUND_SETTLEMENT_RECONCILIATION_REQUIRED: ${error?.message ?? "settlement not confirmed"}. Retry the same reference; do not record another refund.`,
      );
    }
  };

  const { data: existing, error: existingErr } = await admin
    .from("refund_requests")
    .select("id, amount_cents, status, provider_ref")
    .eq("idempotency_key", key)
    .maybeSingle();
  if (existingErr) throw new Error(`REFUND_LEDGER_UNAVAILABLE: ${existingErr.message}`);

  const { data: payment, error: payErr } = await admin
    .from("payments")
    .select("id, amount_cents, status")
    .eq("order_id", input.orderId)
    .in("status", [...CAPTURED_PAYMENT_STATUSES])
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (payErr) throw new Error(`ORDER_PAYMENT_READ_FAILED: ${payErr.message}`);
  if (!payment) throw new Error(`ORDER_PAYMENT_NOT_FOUND: No captured payment found for order "${input.orderId}".`);
  const captured = Number(payment.amount_cents ?? 0);

  const { data: rows, error: rowsErr } = await admin
    .from("refund_requests")
    .select("amount_cents, status")
    .eq("order_id", input.orderId)
    .in("status", ["refunded", "processing", "UNVERIFIED"]);
  if (rowsErr) throw new Error(`REFUND_LEDGER_UNAVAILABLE: ${rowsErr.message}`);
  const ledger: Array<{ amount_cents: number; status: string }> = rows ?? [];
  const settled = ledger.filter((r) => r.status === "refunded").reduce((n, r) => n + Number(r.amount_cents || 0), 0);

  if (existing) {
    if (existing.status === "refunded") await settle();
    return {
      status: "refunded",
      amountCents: Number(existing.amount_cents),
      providerRef: String(existing.provider_ref ?? providerRef),
      idempotencyKey: key,
      alreadyApplied: true,
      fullyRefunded: settled >= captured,
    };
  }

  if (ledger.some((r) => r.status === "processing" || r.status === "UNVERIFIED")) {
    throw new Error(
      "REFUND_ALREADY_IN_FLIGHT: Another refund for this order is processing or UNVERIFIED. Reconcile it before recording another.",
    );
  }
  const remaining = captured - settled;
  if (remaining <= 0) {
    throw new Error("ALREADY_FULLY_REFUNDED: this order's captured amount is already fully refunded in the ledger.");
  }
  const amount = input.amountCents ?? remaining;
  if (amount > remaining) {
    throw new Error(
      `EXCEEDS_CAPTURED_AMOUNT: ${amount} cents is more than the ${remaining} cents still refundable on this order.`,
    );
  }

  const note = (input.note ?? "").replace(/\s+/g, " ").trim().slice(0, 200);
  const reason = note ? `${DASHBOARD_REFUND_NOTE} (${note})` : DASHBOARD_REFUND_NOTE;
  const { error: insErr } = await admin.from("refund_requests").insert({
    order_id: input.orderId,
    payment_id: payment.id,
    idempotency_key: key,
    rail_id: "hitpay-online",
    amount_cents: amount,
    status: "refunded",
    provider_ref: providerRef,
    restock_requested: false,
    reason,
  });
  if (insErr) {
    if ((insErr as any).code === "23505") {
      await settle();
      return {
        status: "refunded",
        amountCents: amount,
        providerRef,
        idempotencyKey: key,
        alreadyApplied: true,
        fullyRefunded: settled + amount >= captured,
      };
    }
    throw new Error(`REFUND_RECORD_FAILED: ${insErr.message}`);
  }
  await settle();

  try {
    const { logPaymentAudit } = await import("@/lib/payment-audit.server");
    await logPaymentAudit({
      payment_id: payment.id,
      actor_id: context.userId,
      action: "dashboard_refund_recorded",
      previous_status: payment.status,
      new_status: settled + amount >= captured ? "refunded" : payment.status,
      reason: `${reason}. Ref ${providerRef}. ${amount} of ${captured} cents.`,
    });
  } catch {
    /* audit is best-effort; the ledger row is the record */
  }

  return {
    status: "refunded",
    amountCents: amount,
    providerRef,
    idempotencyKey: key,
    alreadyApplied: false,
    fullyRefunded: settled + amount >= captured,
  };
}

export const recordDashboardRefund = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: any) =>
    z
      .object({
        orderId: z.string().uuid(),
        providerRef: z.string().trim().min(3).max(120),
        amountCents: z.number().int().positive().optional(),
        note: z.string().max(200).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => executeRecordDashboardRefund(data, context as any));
