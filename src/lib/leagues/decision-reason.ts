/**
 * Spec 024 T026 (FR-021, SC-006): the reason every league staff decision must carry.
 *
 * A dispute resolution, an amended sheet or a void needs a written reason of at least 8
 * characters after trimming. This module is the one place the rule lives. The M2 RPC
 * (league_staff_decide_sheet) checks the same length server-side with char_length, so the
 * length here counts code points (Array.from), not UTF-16 units, to agree with it.
 *
 * Pure: no I/O, no network.
 */

export const DECISION_REASON_MIN_LENGTH = 8;

/** Refusal keys. The UI maps each to copy; the copy is English until it moves to resources. */
export type DecisionReasonError = "reason_required" | "reason_too_short";

export type DecisionReasonResult =
  { ok: true; reason: string } | { ok: false; error: DecisionReasonError; min: number };

export function validateDecisionReason(text: unknown): DecisionReasonResult {
  if (typeof text !== "string") {
    return { ok: false, error: "reason_required", min: DECISION_REASON_MIN_LENGTH };
  }

  const trimmed = text.trim();
  if (trimmed.length === 0) {
    return { ok: false, error: "reason_required", min: DECISION_REASON_MIN_LENGTH };
  }

  // Code points, to match SQL char_length on the server. A UTF-16 .length would count an emoji as two.
  if (Array.from(trimmed).length < DECISION_REASON_MIN_LENGTH) {
    return { ok: false, error: "reason_too_short", min: DECISION_REASON_MIN_LENGTH };
  }

  return { ok: true, reason: trimmed };
}

/** English copy for a refusal. Local constant, moved to i18n resources later. */
// i18n: move to resources
export function decisionReasonMessage(error: DecisionReasonError): string {
  if (error === "reason_required") return "Write a reason for this decision.";
  return `The reason must be at least ${DECISION_REASON_MIN_LENGTH} characters.`;
}
