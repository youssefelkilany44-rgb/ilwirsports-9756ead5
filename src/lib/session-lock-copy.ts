/**
 * session-lock-copy — single source of truth for lock/cancel status copy
 * shown across Manage Session, host overview, player session detail, session
 * cards, and the Join CTA. Every surface must consume this helper so users
 * see identical eligibility messaging without refreshes.
 *
 * The server enforces the same rules (see sendSessionPlayerUpdate,
 * joinSession, requestSessionAccess). This helper is presentational only.
 */

export type LockableSession = {
  joins_locked?: boolean | null;
  status?: string | null;
};

export type LockCopyViewer = "host" | "player" | "guest";

export type SessionLockCopy = {
  /** True when the session is locked or cancelled — hide/disable join CTA. */
  isBlocked: boolean;
  /** True specifically when host closed joins (not cancelled). */
  isLocked: boolean;
  /** True when the session is cancelled. */
  isCancelled: boolean;
  /** Short pill/button label (uppercase-tracking safe). */
  badge: string;
  /** One-line explanation shown under the CTA / on cards. */
  description: string;
  /** Reason surfaced when a communication action is disabled. */
  actionDisabledReason: string | null;
};

export function sessionLockCopy(
  session: LockableSession,
  viewer: LockCopyViewer = "player",
): SessionLockCopy {
  const isCancelled = session.status === "cancelled";
  const isLocked = !isCancelled && !!session.joins_locked;
  const isBlocked = isCancelled || isLocked;

  if (isCancelled) {
    return {
      isBlocked: true,
      isLocked: false,
      isCancelled: true,
      badge: "Session cancelled",
      description: "This session was cancelled by the host.",
      actionDisabledReason: "Session is cancelled",
    };
  }

  if (isLocked) {
    return {
      isBlocked: true,
      isLocked: true,
      isCancelled: false,
      badge: "Joins locked",
      description:
        viewer === "host"
          ? "You've closed joins. Reopen to allow new players and post updates."
          : "The host has closed joins for this session.",
      actionDisabledReason: "Session is locked — reopen to post a player note",
    };
  }

  return {
    isBlocked: false,
    isLocked: false,
    isCancelled: false,
    badge: "",
    description: "",
    actionDisabledReason: null,
  };
}
