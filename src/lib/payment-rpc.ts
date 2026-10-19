/**
 * Phase C — payment writes that RLS refuses to the caller's own client go
 * through narrow SECURITY DEFINER RPCs (20261019130000, 20261019140000,
 * 20261019150000, 20261019170000). Until the owner applies a migration its RPC does not exist,
 * and each call site falls back to the write it had before, so nothing
 * regresses between deploy and apply.
 *
 * A missing function is recognised by its name in the message. The code alone
 * is not enough: 42883 is also "operator does not exist", which is a real error
 * and must not be read as "RPC not applied".
 */

export interface RpcErrorLike {
  code?: string | null;
  message?: string | null;
}

export function isMissingRpc(error: RpcErrorLike | null | undefined, fn: string): boolean {
  if (!error) return false;
  const text = error.message ?? "";
  const names = text.includes(`public.${fn}(`) || text.includes(`public.${fn} `);
  return names && /could not find|does not exist/i.test(text);
}

/**
 * The only action record_payment_refund_event accepts (restricted 2026-10-20).
 * Decision and settlement rows are written atomically by decide_payment_with_ledger
 * and record_refund_with_ledger (20261019170000).
 */
export type RefundLedgerAction = "manual_host_refund";

export interface RefundLedgerRow {
  payment_id: string;
  action: RefundLedgerAction;
  note: string | null;
  amount_cents?: number | null;
  /** Only the legacy direct insert uses it; the RPC takes the actor from the session. */
  actor_id: string;
}

/**
 * Appends one manual_host_refund ledger row (issueManualRefund). A real RPC failure
 * throws. Before 20261019150000 is applied, the legacy direct insert runs (RLS refuses
 * it); its refusal is logged, not thrown, unless requireLedger is set, which keeps the
 * previous throw.
 */
export async function recordRefundLedgerRow(
  supabase: any,
  row: RefundLedgerRow,
  options: { requireLedger?: boolean } = {},
): Promise<void> {
  const { error } = await supabase.rpc("record_payment_refund_event", {
    _payment_id: row.payment_id,
    _action: row.action,
    _note: row.note,
    _amount_cents: row.amount_cents ?? null,
  });
  if (!error) return;
  if (!isMissingRpc(error, "record_payment_refund_event")) throw new Error(error.message);

  console.warn("[payment-rpc] record_payment_refund_event not applied yet; legacy direct insert");
  const { error: legacyErr } = await supabase.from("payment_refund_events").insert({
    payment_id: row.payment_id,
    action: row.action,
    actor_id: row.actor_id,
    note: row.note,
    amount_cents: row.amount_cents ?? null,
  });
  if (!legacyErr) return;
  if (options.requireLedger) throw new Error(legacyErr.message);
  console.error("[payment-rpc] legacy refund ledger insert refused", legacyErr.message);
}

/** The decisions a host records (the ledger's host vocabulary, minus refunds). */
export type PaymentDecision = "approved" | "rejected" | "reupload_requested";

/**
 * A decision or settlement row for the two-step write that the call sites run before
 * 20261019170000 is applied. record_payment_refund_event refuses these actions now, so
 * this is the direct insert those call sites ran before the ledger RPC existed. RLS
 * refuses it for a host; the refusal is logged, not thrown, so the decision keeps
 * working in that window.
 */
export interface LegacyLedgerRow {
  payment_id: string;
  action: PaymentDecision | "refunded";
  note: string | null;
  amount_cents?: number | null;
  actor_id: string;
}

export async function recordLegacyLedgerRow(supabase: any, row: LegacyLedgerRow): Promise<void> {
  const { error } = await supabase.from("payment_refund_events").insert({
    payment_id: row.payment_id,
    action: row.action,
    actor_id: row.actor_id,
    note: row.note,
    amount_cents: row.amount_cents ?? null,
  });
  if (error) console.error("[payment-rpc] legacy refund ledger insert refused", error.message);
}

export interface DecisionWrite {
  payment_id: string;
  decision: PaymentDecision;
  reason: string | null;
}

export interface RefundSettleWrite {
  payment_id: string;
  amount_cents: number;
  note: string | null;
}

/** The host's message for a refusal; any other RPC text passes through. */
function hostRpcError(error: RpcErrorLike): Error {
  const text = error.message ?? "";
  if (text.includes("NOT_HOST")) return new Error("Not the host");
  return new Error(text || "Couldn't save the decision. Please try again.");
}

/**
 * Writes a host decision and its ledger row in one call, so they commit together or
 * not at all. Resolves { applied: false } when the payment already carries this
 * decision (nothing was written). Resolves null when the migration is not applied
 * yet, and the caller then runs its previous two-step write. Any other refusal
 * throws.
 */
export async function decidePaymentAtomic(
  supabase: any,
  write: DecisionWrite,
): Promise<{ applied: boolean } | null> {
  const { data, error } = await supabase.rpc("decide_payment_with_ledger", {
    _payment_id: write.payment_id,
    _decision: write.decision,
    _reason: write.reason,
  });
  if (error) {
    if (isMissingRpc(error, "decide_payment_with_ledger")) return null;
    throw hostRpcError(error);
  }
  return { applied: data !== null && data !== undefined };
}

/**
 * Settles a refund and writes its ledger row in one call. Resolves null when the
 * migration is not applied yet, and the caller then runs its previous two-step
 * write. Any other refusal throws.
 */
export async function refundPaymentAtomic(
  supabase: any,
  write: RefundSettleWrite,
): Promise<{ applied: true } | null> {
  const { error } = await supabase.rpc("record_refund_with_ledger", {
    _payment_id: write.payment_id,
    _amount_cents: write.amount_cents,
    _note: write.note,
  });
  if (error) {
    if (isMissingRpc(error, "record_refund_with_ledger")) return null;
    throw hostRpcError(error);
  }
  return { applied: true };
}
