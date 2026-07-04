/**
 * session-lock-telemetry — structured logging for lock/authorization failures.
 *
 * Wraps `mapServerLockError` and funnels every recognised lock/cancel throw
 * through `reportClientError` with a stable `source` + `context` shape so
 * dashboards can trace WHICH `LOCK_REASONS` string was returned during a
 * user action (which mutation, on which session, seen by which surface).
 *
 * Kept in a separate module from `session-lock-copy.ts` so the pure copy
 * helper stays free of the client-only reporter (which imports supabase
 * + localStorage) and remains safe for unit tests / SSR.
 *
 * Usage:
 *   const reason = reportLockAuthFailure(err, {
 *     mutation: "postNote",
 *     sessionId: session.id,
 *     surface: "manage-session-menu",
 *   });
 *   if (reason) toast.error(reason);
 *   else throw err; // not a lock error — propagate
 */
import { reportClientError } from "@/lib/error-reporter";
import {
  mapServerLockError,
  type CommunicationMutation,
} from "@/lib/session-lock-copy";

export type LockFailureSurface =
  | "manage-session-menu"
  | "invites-section"
  | "join-cta"
  | "session-card"
  | "player-note-composer"
  | "chat-composer"
  | "mobile-composer"
  | "other";

export type LockFailureContext = {
  mutation: CommunicationMutation;
  sessionId: string | null;
  surface: LockFailureSurface;
  /** Optional extra breadcrumbs (viewer role, cancel/lock state, etc.). */
  extra?: Record<string, unknown>;
};

/**
 * Returns the canonical `actionDisabledReason` when `error` is a
 * lock/cancel failure (and logs it structurally), or `null` when the
 * error is unrelated to lock state (caller should keep its own error path).
 */
export function reportLockAuthFailure(
  error: unknown,
  ctx: LockFailureContext,
): string | null {
  const reason = mapServerLockError(error, ctx.mutation);
  if (!reason) return null;

  const message =
    error instanceof Error ? error.message : String(error ?? "");
  const kind = /cancelled/i.test(reason) ? "cancelled" : "locked";

  // Fire-and-forget; reporter dedupes internally.
  void reportClientError({
    source: "session-lock-auth-failure",
    message: `lock-blocked: ${ctx.mutation} on ${ctx.surface}`,
    context: {
      mutation: ctx.mutation,
      sessionId: ctx.sessionId,
      surface: ctx.surface,
      lockKind: kind,
      lockReason: reason,
      serverMessage: message.slice(0, 500),
      ...(ctx.extra ?? {}),
    },
  });

  return reason;
}
