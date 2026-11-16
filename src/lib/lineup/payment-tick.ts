/**
 * FR-014 payment tick rule. Pure: no imports from server files.
 *
 * Fields read from `participant_payments`, with their real meanings:
 *
 * - `status`: the host's decision on the payment. `pending` (not decided),
 *   `approved` (host approved, the spot is paid), `rejected` (no spot).
 * - `receipt_path` / `receipt_url`: a receipt image was uploaded.
 * - `receipt_ocr_status`: state of the AI receipt check. One of `idle`
 *   (not scanned), `queued`, `running`, `done` (the verdict is stored),
 *   `failed` (the scan errored; see `receipt_ocr_error`). CHECK constraint
 *   in migration 20260513233815.
 * - `receipt_ocr`: what the model read off the receipt: `amount_cents`,
 *   `currency`, `receiver_name`, `receiver_account`, `txn_id`, `paid_at`,
 *   `bank_or_app`. Each may be null. Written by `analyzeReceiptInternal` in
 *   `src/lib/payments-flow.functions.ts`. Not read by this rule.
 * - `receipt_flags`: the verdict on the receipt. `amount_mismatch` (amount
 *   differs from the session fee by more than 50 cents), `looks_ai_generated`,
 *   `tamper_suspected`, `low_confidence` (confidence under 0.5, or amount,
 *   receiver or txn id unreadable). `suspicious` is true when any of those
 *   four is true. Written by `runAnalysis` in the same file.
 * - `manual_review_status`: `none`, `needs_review`, `reviewed`
 *   (CHECK constraint in migration 20260513234552). The verdict sets
 *   `needs_review` when `suspicious` is true. A verdict from the payer
 *   always sets `needs_review` (migration 20261019140000, owner decision
 *   2026-10-20). The host or an admin can clear it.
 *
 * Coordinator decision 2026-10-26 (spec SC-5): since every payer scan sets
 * `needs_review`, that value alone only means "the host still has to approve",
 * which is exactly "Pending host approval". A pass is therefore a finished
 * check with no blocking flag (`suspicious` is one of them); `needs_review` alone
 * does not block it. Any blocking flag reads as "Payment check needed".
 */

export type TickSymbol = "✅" | "⏳";

export type TickResult = { symbol: TickSymbol; label: string } | null;

export type TickFlags = {
  amount_mismatch?: boolean;
  looks_ai_generated?: boolean;
  tamper_suspected?: boolean;
  low_confidence?: boolean;
  suspicious?: boolean;
} | null;

export type TickPayment = {
  status: string | null;
  receipt_path?: string | null;
  receipt_url?: string | null;
  receipt_ocr_status: string | null;
  receipt_flags: TickFlags | unknown;
  manual_review_status: string | null;
};

export type TickInput = {
  sessionIsFree: boolean;
  /** `session_participants.status`, e.g. joined, attended, waitlist, left, cancelled. */
  participantStatus: string | null;
  /** True only when the server matched this participant to `sessions.host_id`. */
  isHost?: boolean;
  /** The participant's `participant_payments` row, or null when none exists. */
  payment: TickPayment | null;
};

const IN_A_SPOT = new Set(["joined", "attended"]);

const BLOCKING_FLAGS = [
  "suspicious",
  "amount_mismatch",
  "looks_ai_generated",
  "tamper_suspected",
  "low_confidence",
] as const;

function hasReceipt(payment: TickPayment): boolean {
  return Boolean(payment.receipt_path || payment.receipt_url);
}

function checkPassed(payment: TickPayment): boolean {
  if (payment.receipt_ocr_status !== "done") return false;
  const flags = payment.receipt_flags;
  if (!flags || typeof flags !== "object") return false;
  const f = flags as Record<string, unknown>;
  if (BLOCKING_FLAGS.some((k) => f[k] === true)) return false;
  return true;
}

/** The tick a participant shows in the lineup, the WhatsApp list and MCP. */
export function tickFor(input: TickInput): TickResult {
  if (!IN_A_SPOT.has(input.participantStatus ?? "")) return null;

  if (input.isHost) return { symbol: "✅", label: "Host" };
  if (input.sessionIsFree) return { symbol: "✅", label: "Confirmed" };

  const payment = input.payment;
  if (payment?.status === "rejected") return null;
  if (payment?.status === "approved") return { symbol: "✅", label: "Paid" };

  if (!payment || !hasReceipt(payment)) {
    return { symbol: "⏳", label: "Awaiting payment" };
  }
  if (checkPassed(payment)) {
    // A passed OCR/receipt check does NOT mean the host has approved payment.
    // A green check is reserved for a joined free player, host, or approved paid player.
    return { symbol: "⏳", label: "Pending host approval" };
  }
  return { symbol: "⏳", label: "Payment check needed" };
}
