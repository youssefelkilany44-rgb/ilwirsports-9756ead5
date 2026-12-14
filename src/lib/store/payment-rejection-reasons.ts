/**
 * Why a manual payment was refused, in the two halves the two audiences need.
 *
 * The host's internal note stays in payment_audit_logs.reason and is never
 * published: it is written for staff as often as for the customer. The customer
 * gets a fixed code's plain sentence, plus an optional line the host writes
 * knowing the customer will read it.
 */

export const REJECTION_REASON_CODES = [
  "receipt_unreadable",
  "amount_mismatch",
  "invalid_receipt",
  "other",
] as const;

export type RejectionReasonCode = (typeof REJECTION_REASON_CODES)[number];

export const DEFAULT_REJECTION_REASON: RejectionReasonCode = "other";

/** What the customer reads on their order. */
export const REJECTION_REASON_SENTENCE: Record<RejectionReasonCode, string> = {
  receipt_unreadable: "We could not read the receipt you uploaded.",
  amount_mismatch: "The amount on your receipt does not match the order total.",
  invalid_receipt: "The file you uploaded does not look like a payment receipt.",
  other: "Your payment proof could not be verified.",
};

/** What the host picks from. */
export const REJECTION_REASON_LABEL: Record<RejectionReasonCode, string> = {
  receipt_unreadable: "Receipt unreadable",
  amount_mismatch: "Amount does not match the order total",
  invalid_receipt: "Not a valid receipt",
  other: "Other",
};

export function isRejectionReasonCode(value: unknown): value is RejectionReasonCode {
  return (
    typeof value === "string" &&
    (REJECTION_REASON_CODES as readonly string[]).includes(value)
  );
}

/**
 * The sentence to show a customer for a refused payment, or null when there is
 * nothing honest to say. Unknown codes fall back to the generic sentence rather
 * than leaking the raw code.
 */
export function rejectionCustomerSentence(
  code: string | null | undefined,
  note?: string | null,
): string | null {
  const base = isRejectionReasonCode(code)
    ? REJECTION_REASON_SENTENCE[code]
    : null;
  const extra = typeof note === "string" && note.trim() ? note.trim() : null;
  if (!base && !extra) return null;
  return [base, extra].filter(Boolean).join(" ");
}
