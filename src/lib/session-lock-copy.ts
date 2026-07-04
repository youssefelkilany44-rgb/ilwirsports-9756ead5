/**
 * session-lock-copy — single source of truth for lock/cancel status copy
 * shown across Manage Session, host overview, player session detail, session
 * cards, and the Join CTA. Every surface must consume this helper so users
 * see identical eligibility messaging without refreshes.
 *
 * The server enforces the SAME reason strings (see sendSessionPlayerUpdate,
 * createSessionInvite, ensureSessionShareInvite, createShortInvite,
 * joinSession, requestSessionAccess). This helper is presentational only —
 * do not fork the copy per surface, or UI ↔ server parity breaks.
 */

export type LockableSession = {
  joins_locked?: boolean | null;
  status?: string | null;
};

export type LockCopyViewer = "host" | "player" | "guest";

/** Every host-driven mutation gated by lock/cancel status. */
export type CommunicationMutation =
  | "postNote"
  | "createInvite"
  | "shareInvite";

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
  /**
   * Legacy alias — equivalent to `reasonFor("postNote")`. Preserved so
   * existing callers (Manage Session menu, older tests) keep working.
   */
  actionDisabledReason: string | null;
  /** Per-mutation disabled reason. `null` when the action is allowed. */
  reasonFor: (mutation: CommunicationMutation) => string | null;
};

/* -------------------------------------------------------------------------- */
/* Canonical reason strings — MUST match server throw messages verbatim.       */
/* -------------------------------------------------------------------------- */

const LOCKED_REASONS: Record<CommunicationMutation, string> = {
  postNote: "Session is locked — reopen to post a player note",
  createInvite: "Session is locked — reopen to send invites",
  shareInvite: "Session is locked — reopen to share the invite link",
};

const CANCELLED_REASONS: Record<CommunicationMutation, string> = {
  postNote: "Session is cancelled",
  createInvite: "Session is cancelled",
  shareInvite: "Session is cancelled",
};

/** Server helpers throw these exact strings — do not paraphrase in handlers. */
export const LOCK_REASONS = {
  locked: LOCKED_REASONS,
  cancelled: CANCELLED_REASONS,
} as const;

export function sessionLockCopy(
  session: LockableSession,
  viewer: LockCopyViewer = "player",
): SessionLockCopy {
  const isCancelled = session.status === "cancelled";
  const isLocked = !isCancelled && !!session.joins_locked;
  const isBlocked = isCancelled || isLocked;

  if (isCancelled) {
    const reasonFor = (m: CommunicationMutation) => CANCELLED_REASONS[m];
    return {
      isBlocked: true,
      isLocked: false,
      isCancelled: true,
      badge: "Session cancelled",
      description: "This session was cancelled by the host.",
      actionDisabledReason: reasonFor("postNote"),
      reasonFor,
    };
  }

  if (isLocked) {
    const reasonFor = (m: CommunicationMutation) => LOCKED_REASONS[m];
    return {
      isBlocked: true,
      isLocked: true,
      isCancelled: false,
      badge: "Joins locked",
      description:
        viewer === "host"
          ? "You've closed joins. Reopen to allow new players, post updates, and send invites."
          : "The host has closed joins for this session.",
      actionDisabledReason: reasonFor("postNote"),
      reasonFor,
    };
  }

  return {
    isBlocked: false,
    isLocked: false,
    isCancelled: false,
    badge: "",
    description: "",
    actionDisabledReason: null,
    reasonFor: () => null,
  };
}
