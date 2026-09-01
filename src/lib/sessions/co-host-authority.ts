/**
 * Single source of truth for Co-Host permission boundaries.
 *
 * Contract C5 (004-ilwir-experience-expansion).
 * Principles:
 * - Fail-closed: unknown actions return false.
 * - Disjoint lists: allowed vs forbidden are mutually exclusive.
 * - Co-hosts cannot grant other co-hosts.
 * - Co-hosts cannot reach refunds, deletion, or payment recipients.
 */

export const CO_HOST_ALLOWED = [
  "manage_attendance",
  "approve_requests",
  "post_updates",
  "moderate_chat",
  "check_in",
  "edit_permitted_details",
] as const;

export type CoHostAllowedAction = (typeof CO_HOST_ALLOWED)[number];

export const CO_HOST_FORBIDDEN = [
  "transfer_ownership",
  "delete_session",
  "issue_refund",
  "change_payment_recipient",
  "alter_competition_result",
  "bypass_staff",
] as const;

export type CoHostForbiddenAction = (typeof CO_HOST_FORBIDDEN)[number];

export function coHostCan(action: string | null | undefined): boolean {
  if (!action) return false;
  if ((CO_HOST_FORBIDDEN as readonly string[]).includes(action)) return false;
  return (CO_HOST_ALLOWED as readonly string[]).includes(action);
}
