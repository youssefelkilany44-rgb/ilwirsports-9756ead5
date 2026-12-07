/**
 * Pure access-eligibility helpers used by the join button and tests.
 *
 * The authoritative gate lives in the `join_session` SQL function. This
 * mirror exists so the client can render an honest "invite required"
 * state instead of letting the user tap Join only to see a generic error.
 */
export type Visibility = "public" | "club" | "private" | "unlisted";

export type AccessContext = {
  visibility: Visibility | string | null | undefined;
  hostId: string | null | undefined;
  clubId?: string | null;
  userId: string | null | undefined;
  isClubMember?: boolean;
  hasInvite?: boolean;
};

export type AccessResult =
  | { allowed: true; reason: "host" | "public" | "club" | "invite" }
  | { allowed: false; reason: "unauthenticated" | "invite_required" };

export function evaluateSessionAccess(ctx: AccessContext): AccessResult {
  if (!ctx.userId) return { allowed: false, reason: "unauthenticated" };
  if (ctx.hostId && ctx.userId === ctx.hostId) {
    return { allowed: true, reason: "host" };
  }
  const v = (ctx.visibility ?? "public") as Visibility;
  if (v === "public") return { allowed: true, reason: "public" };
  // Unlisted is join-by-link for any signed-in member (owner decision (a),
  // 2026-12-07): the link is the distribution, sign-in is the gate. This
  // mirrors the unlisted branch in join_session. Private and club sessions
  // stay gated below, and access='private' approval is enforced separately.
  if (v === "unlisted") return { allowed: true, reason: "public" };
  if (v === "club" && ctx.clubId && ctx.isClubMember) {
    return { allowed: true, reason: "club" };
  }
  if (ctx.hasInvite) return { allowed: true, reason: "invite" };
  return { allowed: false, reason: "invite_required" };
}

export function isPrivateAccessError(message?: string | null): boolean {
  if (!message) return false;
  const m = message.toLowerCase();
  return (
    m.includes("invite is required") ||
    m.includes("invalid or expired invite") ||
    m.includes("private session")
  );
}

export function isApprovalRequiredError(message?: string | null): boolean {
  if (!message) return false;
  return message.toLowerCase().includes("host approval required");
}

/**
 * Mirror of the access='private' gate in `join_session`.
 *
 * `pending` / `rejected` / `cancelled` requests do NOT grant join eligibility
 * — only `approved` does (in addition to host / invite).
 */
export type AccessRequestStatus =
  | "pending"
  | "approved"
  | "rejected"
  | "cancelled"
  | null
  | undefined;

export function canJoinPrivateAccess(opts: {
  access: "open" | "private" | string | null | undefined;
  isHost: boolean;
  hasInvite?: boolean;
  requestStatus?: AccessRequestStatus;
}): boolean {
  if (opts.access !== "private") return true;
  if (opts.isHost) return true;
  if (opts.hasInvite) return true;
  return opts.requestStatus === "approved";
}

/**
 * Pure invite-token state evaluator. Mirrors the SQL gate in
 * `redeem_session_invite` and `has_session_invite` so the client can render
 * accurate "expired" / "revoked" states and so we can unit-test the rules
 * without round-tripping the database.
 */
export type InviteRecord = {
  revoked_at?: string | Date | null;
  expires_at?: string | Date | null;
};

export type InviteState = "active" | "revoked" | "expired";

export function evaluateInviteState(inv: InviteRecord, now: Date = new Date()): InviteState {
  if (inv.revoked_at) return "revoked";
  if (inv.expires_at) {
    const exp = inv.expires_at instanceof Date ? inv.expires_at : new Date(inv.expires_at);
    if (exp.getTime() <= now.getTime()) return "expired";
  }
  return "active";
}

export function canRedeemInvite(inv: InviteRecord, now: Date = new Date()): boolean {
  return evaluateInviteState(inv, now) === "active";
}

/**
 * The visibility set we expose through discovery surfaces (feed, map,
 * search, realtime). Private and unlisted sessions MUST never appear here
 * — they are reachable only through their direct URL after invite redemption.
 */
export const DISCOVERABLE_VISIBILITIES: ReadonlyArray<Visibility> = ["public", "club"];

export function isDiscoverableVisibility(v: string | null | undefined): boolean {
  return DISCOVERABLE_VISIBILITIES.includes((v ?? "public") as Visibility);
}

/**
 * Single source of truth for the join-state copy shown on the session
 * detail screen. Driven by the two-axis model:
 *   - access:  open | private
 *   - payment: free | paid (with optional receipt verification)
 *   - request: null | pending | approved | rejected | cancelled
 *
 * Returned tone maps to chip colour (emerald/gold/rose/muted) so the
 * detail page can render a consistent ribbon without re-deriving rules.
 */
export type JoinStateTone = "emerald" | "gold" | "rose" | "muted";

export type JoinStateInput = {
  access: "open" | "private" | string | null | undefined;
  isHost: boolean;
  isMember: boolean;
  paid: boolean;
  paymentVerified?: boolean;
  requestStatus?: AccessRequestStatus;
};

export function getJoinStateCopy(input: JoinStateInput): {
  /** i18n key resolved with t() at render. */
  title: string;
  tone: JoinStateTone;
} {
  if (input.isHost) {
    return { title: "sd.join.host", tone: "emerald" };
  }
  if (input.isMember) {
    if (input.paid && !input.paymentVerified) {
      return { title: "sd.join.memberPaid", tone: "gold" };
    }
    return { title: "sd.join.member", tone: "emerald" };
  }
  if (input.access === "private") {
    if (input.requestStatus === "pending") {
      return { title: "sd.join.reqPending", tone: "gold" };
    }
    if (input.requestStatus === "rejected") {
      return { title: "sd.join.reqRejected", tone: "rose" };
    }
    if (input.requestStatus === "approved") {
      if (input.paid && !input.paymentVerified) {
        return { title: "sd.join.approvedPaid", tone: "gold" };
      }
      return { title: "sd.join.approved", tone: "emerald" };
    }
    return {
      title: input.paid ? "sd.join.privatePaid" : "sd.join.privateFree",
      tone: "muted",
    };
  }
  // Open access
  if (input.paid) {
    return { title: "sd.join.openPaid", tone: "gold" };
  }
  return { title: "sd.join.openFree", tone: "emerald" };
}
