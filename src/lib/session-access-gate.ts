/**
 * Session access + deep-link helpers (Spec 012 Phase 8, T084 / T085).
 *
 * Pure functions on purpose: the route can be wired to them without a
 * browser, and the invariants below are unit-testable with no CI runner.
 *
 * T084 — a signed-out visitor who deep-links into a session must come back
 * to the SAME target after sign-in, including the invite token.
 *
 * T085 — UNKNOWN != DENIED. `getMySessionAccessState` can fail (network,
 * RLS blip, server error). A failed probe must never be rendered as
 * "Invite required"; only a probe that actually returned data may deny.
 */

/**
 * Build the `?redirect=` target for the sign-in round trip.
 *
 * Preserves the canonical session path and the invite token, so
 * signed-out -> /login -> back lands on exactly the same session with the
 * same invite still attached (the invite is redeemed on mount).
 */
export function sessionSignInRedirect({
  sessionId,
  invite,
}: {
  sessionId: string;
  invite?: string | null;
}): string {
  const base = `/sessions/${sessionId}`;
  const token = typeof invite === "string" ? invite.trim() : "";
  if (!token) return base;
  return `${base}?invite=${encodeURIComponent(token)}`;
}

/**
 * An RLS-hidden session may still be reachable through a link invitation.
 * Let the mounted page redeem that token before treating a miss as a 404;
 * the detail read and redemption still enforce access on the server.
 */
export function shouldReturnSessionNotFound(
  probeResult: boolean | null,
  hasPendingInvite: boolean,
): boolean {
  return probeResult === false && !hasPendingInvite;
}

export type SessionAccessGate =
  /** The access probe settled and the viewer may attempt to join. */
  | "ALLOWED"
  /** The access probe settled and positively established a denial. */
  | "INVITE_REQUIRED"
  /** The access probe is in flight and we have nothing yet. */
  | "CHECKING"
  /** The access probe failed or returned nothing. Access is unknown. */
  | "UNKNOWN";

export type SessionAccessGateInput = {
  /**
   * Nobody is signed in, so there is no viewer for the access probe to be
   * about. The probe is viewer-scoped: with no viewer it cannot return
   * anything meaningful, and its absence is not evidence about access.
   */
  signedOut?: boolean;
  /** The access-state query is fetching. */
  isLoading: boolean;
  /** The access-state query settled with an error. */
  isError: boolean;
  /** The access-state query actually produced a payload. */
  hasData: boolean;
  /**
   * Denial as computed from that payload (e.g. `evaluateSessionAccess`
   * returning `reason === "invite_required"`). Only consulted when
   * `hasData` is true.
   */
  inviteRequired: boolean;
};

/**
 * Resolve how the join CTA should treat the viewer's access.
 *
 * Ordering is the invariant, not an implementation detail:
 *   0. no viewer at all - nothing to probe, so never UNKNOWN
 *   1. real data wins — it is the only thing allowed to deny
 *   2. a settled failure is UNKNOWN
 *   3. an in-flight probe is CHECKING
 *   4. anything else (settled, no data, no error) is UNKNOWN
 *
 * Nothing widens RLS or reveals private content: UNKNOWN simply defers to
 * the server, which rejects the join attempt authoritatively.
 */
export function resolveSessionAccessGate(input: SessionAccessGateInput): SessionAccessGate {
  // A signed-out visitor has no access state to be unsure about. Rendering
  // UNKNOWN for them put "we couldn't confirm your access" above the join
  // button on a public session, which reads as a broken page and is a
  // statement about a probe that was never asked to run.
  if (input.signedOut) return input.inviteRequired ? "INVITE_REQUIRED" : "ALLOWED";
  if (input.hasData) return input.inviteRequired ? "INVITE_REQUIRED" : "ALLOWED";
  if (input.isError) return "UNKNOWN";
  if (input.isLoading) return "CHECKING";
  return "UNKNOWN";
}

/** True only when a denial was positively established. */
export function isPositivelyDenied(gate: SessionAccessGate): boolean {
  return gate === "INVITE_REQUIRED";
}
