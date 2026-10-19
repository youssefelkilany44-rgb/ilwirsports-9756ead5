/**
 * Phase C — payment writes that RLS refuses to the caller's own client go
 * through narrow SECURITY DEFINER RPCs (20261019130000, 20261019140000,
 * 20261019150000). Until the owner applies a migration its RPC does not exist,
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

export type RefundLedgerAction =
  | "approved"
  | "rejected"
  | "reupload_requested"
  | "refunded"
  | "manual_host_refund";

export interface RefundLedgerRow {
  payment_id: string;
  action: RefundLedgerAction;
  note: string | null;
  amount_cents?: number | null;
  /** Only the legacy direct insert uses it; the RPC takes the actor from the session. */
  actor_id: string;
}

/**
 * Appends one payment_refund_events row as the host or an admin. A real RPC
 * failure throws, so a caller that writes the ledger first stops before it
 * changes the payment. Before the migration is applied, the legacy direct insert
 * runs as the call site had it before (RLS refuses it). A refusal is logged, not
 * thrown, so decide and refund keep working in that window. A caller whose
 * previous write threw on that refusal passes requireLedger and still throws.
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
