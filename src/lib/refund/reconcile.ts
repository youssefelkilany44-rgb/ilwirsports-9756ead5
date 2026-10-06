/**
 * Refund Reconciliation Read (FR-048)
 * Compares provider refund state against local payments and refund_requests records.
 *
 * CRITICAL ARCHITECTURAL INVARIANT:
 * This module is STRICTLY READ-ONLY. It performs NO write operations.
 * Auto-correcting reconcilers mask bugs. This module reveals drift.
 */

export type DriftType =
  | "unverified_reference"
  | "ledger_mismatch"
  | "provider_unrecorded"
  | "amount_mismatch";

export interface RefundDriftItem {
  orderId: string;
  paymentId: string;
  railId: string;
  providerRef: string | null;
  paymentStatus: string;
  refundLedgerStatus: string | null;
  amountCents: number;
  driftType: DriftType;
  message: string;
  detectedAt: string;
}

export interface ReconcileResult {
  ok: boolean;
  checkedCount: number;
  driftCount: number;
  drifts: RefundDriftItem[];
}

/**
 * Reconcile refund state strictly via READ queries.
 * Returns any drift detected between payments and the refund idempotency ledger.
 */
export async function reconcileRefundState(
  supabase: {
    from: (table: string) => {
      select: (columns: string) => any;
    };
  },
  orderIds?: string[],
): Promise<ReconcileResult> {
  // 1. Read refund requests
  let reqQuery = supabase
    .from("refund_requests")
    .select("id, order_id, rail_id, amount_cents, status, provider_ref, created_at");

  if (orderIds && orderIds.length > 0) {
    reqQuery = reqQuery.in("order_id", orderIds);
  }

  const { data: refundRows, error: reqErr } = await reqQuery;
  if (reqErr) {
    throw new Error(`RECONCILIATION_READ_FAILED: Failed to query refund_requests: ${reqErr.message}`);
  }

  // 2. Read corresponding payment rows
  let payQuery = supabase
    .from("payments")
    .select("id, order_id, provider, amount_cents, status, provider_ref, created_at");

  if (orderIds && orderIds.length > 0) {
    payQuery = payQuery.in("order_id", orderIds);
  }

  const { data: paymentRows, error: payErr } = await payQuery;
  if (payErr) {
    throw new Error(`RECONCILIATION_READ_FAILED: Failed to query payments: ${payErr.message}`);
  }

  const paymentsByOrder = new Map<string, any>();
  // In-memory filter over rows already read (no DB enum cast here), so the
  // legacy labels stay harmless; the live enum only ever yields succeeded/refunded.
  const settledStatuses = new Set(["paid", "succeeded", "partially_refunded", "refunded"]);
  for (const p of (paymentRows as any[]) || []) {
    // Failed/pending attempts are not captures, regardless of their recency.
    if (p.order_id && settledStatuses.has(p.status) && p.amount_cents > 0) {
      const current = paymentsByOrder.get(p.order_id);
      if (!current || String(p.created_at ?? "") > String(current.created_at ?? "") ||
        (p.created_at === current.created_at && String(p.id) > String(current.id))) {
        paymentsByOrder.set(p.order_id, p);
      }
    }
  }

  const drifts: RefundDriftItem[] = [];
  const now = new Date().toISOString();

  // R1: cumulative settled totals per order. A legitimate partial refund
  // leaves the payment row in its paid state by design, so one refunded
  // ledger row must NOT drift while the cumulative settled total is still
  // strictly below capture. Equality (full refund not yet flipped) and
  // over-capture remain true drift.
  const refundedTotalByOrder = new Map<string, number>();
  for (const r of (refundRows as any[]) || []) {
    if (r.status === "refunded" && r.order_id) {
      refundedTotalByOrder.set(
        r.order_id,
        (refundedTotalByOrder.get(r.order_id) ?? 0) + (r.amount_cents ?? 0),
      );
    }
  }

  // Audit each refund request against payment row
  for (const r of (refundRows as any[]) || []) {
    const payment = paymentsByOrder.get(r.order_id);

    if (!payment) {
      drifts.push({
        orderId: r.order_id,
        paymentId: "",
        railId: r.rail_id,
        providerRef: r.provider_ref,
        paymentStatus: "missing",
        refundLedgerStatus: r.status,
        amountCents: r.amount_cents,
        driftType: "ledger_mismatch",
        message: `Refund ledger record exists for order ${r.order_id}, but no payment record was found.`,
        detectedAt: now,
      });
      continue;
    }

    // An in-flight or unknown outcome is not reconciled, even with a reference.
    if (r.status === "processing" || r.status === "UNVERIFIED" ||
      (!r.provider_ref?.trim() && r.status === "refunded")) {
      drifts.push({
        orderId: r.order_id,
        paymentId: payment.id,
        railId: r.rail_id,
        providerRef: r.provider_ref,
        paymentStatus: payment.status,
        refundLedgerStatus: r.status,
        amountCents: r.amount_cents,
        driftType: "unverified_reference",
        message: `Refund on order ${r.order_id} requires reconciliation (ledger status: ${r.status}; provider outcome or reference unverified).`,
        detectedAt: now,
      });
    }

    // Check for status mismatch between ledger and payments table.
    // R1 partial-refund guard: a refunded ledger row against a paid-like
    // payment row is expected while the cumulative settled total stays
    // strictly below the captured amount — not drift.
    if (r.status === "refunded") {
      const cumulative = refundedTotalByOrder.get(r.order_id) ?? r.amount_cents ?? 0;
      const captured = payment.amount_cents ?? 0;
      // Overcapture is drift even if the payment has already flipped to refunded.
      if (cumulative > captured) {
        drifts.push({
          orderId: r.order_id,
          paymentId: payment.id,
          railId: r.rail_id,
          providerRef: r.provider_ref,
          paymentStatus: payment.status,
          refundLedgerStatus: r.status,
          amountCents: r.amount_cents,
          driftType: "amount_mismatch",
          message: `Cumulative refunded total (${cumulative}) exceeds captured payment amount (${captured}) for order ${r.order_id}.`,
          detectedAt: now,
        });
      } else if (payment.status !== "refunded" && cumulative === captured) {
        drifts.push({
          orderId: r.order_id,
          paymentId: payment.id,
          railId: r.rail_id,
          providerRef: r.provider_ref,
          paymentStatus: payment.status,
          refundLedgerStatus: r.status,
          amountCents: r.amount_cents,
          driftType: "ledger_mismatch",
          message: `Ledger reports refunded for order ${r.order_id}, but payments row status is "${payment.status}".`,
          detectedAt: now,
        });
      }
    }
  }

  // Audit payments marked refunded without a ledger entry
  const refundOrderSet = new Set(((refundRows as any[]) || []).map((r) => r.order_id));
  for (const p of (paymentRows as any[]) || []) {
    if (p.status === "refunded" && !refundOrderSet.has(p.order_id)) {
      drifts.push({
        orderId: p.order_id,
        paymentId: p.id,
        railId: p.provider || "unknown",
        providerRef: p.provider_ref || null,
        paymentStatus: p.status,
        refundLedgerStatus: null,
        amountCents: p.amount_cents ?? 0,
        driftType: "provider_unrecorded",
        message: `Payment for order ${p.order_id} is marked refunded, but no refund_requests entry exists.`,
        detectedAt: now,
      });
    }
  }

  return {
    ok: drifts.length === 0,
    checkedCount: ((refundRows as any[]) || []).length + ((paymentRows as any[]) || []).length,
    driftCount: drifts.length,
    drifts,
  };
}
