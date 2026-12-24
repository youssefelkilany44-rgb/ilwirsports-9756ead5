/**
 * Session-detail settled-state model (Spec 012, Phase 8, task T081).
 *
 * Pure and side-effect-free. It owns NO server truth and performs NO fetching.
 * It takes the shape of a `@tanstack/react-query` result for `getSessionDetail`
 * plus the browser online flag and the elapsed time since the route mounted, and
 * returns exactly one settled state.
 *
 * WHY THIS EXISTS
 * ----------------
 * `src/routes/sessions.$sessionId.tsx` historically discarded `isError`/`error`
 * from its `useQuery` and returned `<SessionDetailSkeleton />` from the `!s`
 * branch whenever a hand-rolled `stable404` heuristic was false. Three distinct
 * paths therefore reached an *indefinite* skeleton (addendum 12.3):
 *   1. a thrown/rejected query after `retry: 2` (rawData undefined, stable404 false)
 *   2. any non-NOT_FOUND payload code (notably QUERY_FAILED)
 *   3. NOT_FOUND with missStreak === 1 and nothing scheduled to refetch
 *      (since 2026-12-24: NOT_FOUND settles at once — see the case below)
 *
 * This module makes the indefinite skeleton unreachable BY CONSTRUCTION: once
 * `msSinceMount` exceeds {@link SESSION_DETAIL_SETTLE_DEADLINE_MS} with no
 * last-known-good snapshot, `classifySessionDetail` can never return `LOADING`.
 *
 * THE REAL ERROR CONTRACT (task T080, read from src/lib/sessions.functions.ts)
 * --------------------------------------------------------------------------
 * `getSessionDetail` is NOT wrapped in `requireSupabaseAuth`; it is callable
 * unauthenticated. It returns `{ session: <row>, participants, host, ... }` on
 * success (no `error` field), and on failure returns `{ session: null, ... }`
 * with `error` set to exactly one of this CLOSED set:
 *   - "CONFIG_MISSING"  -> backend env missing (server misconfig; retry is futile)
 *   - "QUERY_FAILED"    -> an essential session or participant SELECT failed
 *   - "NOT_FOUND"       -> maybeSingle returned no row (also how RLS hides a
 *                          private/no-access session from a viewer)
 *   - "SERVICE_FAILED"  -> unhandled exception in the handler (likely transient)
 * Because a private/no-access session is indistinguishable from a genuine miss
 * at this layer (both are NOT_FOUND), this classifier does not fabricate a
 * PRIVATE_OR_INVITE_REQUIRED state from the detail payload. The kind is retained
 * in the union for the route/access layer (T085) to use from a different source.
 */

/** The single source of truth for the settle deadline, in milliseconds. */
export const SESSION_DETAIL_SETTLE_DEADLINE_MS = 10_000;

/**
 * The closed set of `error` codes `getSessionDetail` can return. Kept as a
 * readonly tuple so a compile error fires if the server contract drifts and
 * this module is updated in lock-step.
 */
export const GET_SESSION_DETAIL_ERROR_CODES = [
  "CONFIG_MISSING",
  "QUERY_FAILED",
  "NOT_FOUND",
  "SERVICE_FAILED",
] as const;

export type GetSessionDetailErrorCode = (typeof GET_SESSION_DETAIL_ERROR_CODES)[number];

export type SessionDetailState =
  | { kind: "LOADING" }
  | { kind: "LOADED" }
  | { kind: "STALE_SERVING" }
  | { kind: "AUTH_REQUIRED" }
  | { kind: "PRIVATE_OR_INVITE_REQUIRED" }
  | { kind: "NOT_FOUND" }
  | { kind: "OFFLINE" }
  | { kind: "RETRYABLE_ERROR"; errorId: string }
  | { kind: "TERMINAL_ERROR"; errorId: string };

/**
 * The sign-in wall predicate (task T084 hardened).
 *
 * AUTH_LOADING != ANONYMOUS. The wall renders ONLY on an explicitly resolved
 * anonymous answer: the auth client answered (getSession resolved or an auth
 * event arrived — `authConfirmed`) AND there is no user. While the answer is
 * still unknown the route must hold a stable skeleton, never the wall — a
 * signed-in player on slow auth (expired-token refresh, cold restore past
 * the boot/watchdog timeouts) otherwise reads "Sign in to open this
 * session" for a session that was still resolving.
 *
 * Proven cases:
 *  - slow auth (unconfirmed, no user yet) -> false (skeleton holds)
 *  - expired session (confirmed null user) -> true (sign in restores it)
 *  - real anonymous (confirmed null user) -> true
 *  - signed-in (user present, either flag) -> false
 *  - deep link / refresh / return-from-login -> decided by the same two
 *    inputs once boot answers; nothing else feeds this predicate.
 */
export function shouldShowAuthWall(input: {
  authConfirmed: boolean;
  authUser: unknown;
}): boolean {
  return input.authConfirmed === true && !input.authUser;
}

export interface SessionDetailPayload {
  session: unknown | null;
  error?: string;
}

export interface ClassifySessionDetailInput {
  /** react-query `isLoading` (no data yet AND fetching). */
  isLoading: boolean;
  /** react-query `isError` (the queryFn threw / rejected after all retries). */
  isError: boolean;
  /** The thrown error, if any. Never rendered raw; only used to derive an id. */
  error: unknown;
  /** The latest resolved payload, or undefined before the first resolve. */
  payload: SessionDetailPayload | undefined;
  /** True when a prior successful snapshot exists (lastGoodRef.current). */
  hasLastGood: boolean;
  /** Consecutive `{ session: null }` responses for this mount. */
  missStreak: number;
  /** navigator.onLine at classification time. */
  online: boolean;
  /** Wall-clock milliseconds since the route component mounted. */
  msSinceMount: number;
}

/**
 * Derive a short, stable correlation id for an error state. Never a stack trace.
 * Deterministic so unit tests can assert exact values.
 */
function errorIdFor(source: string, error: unknown): string {
  if (typeof error === "object" && error !== null && "code" in error) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === "string" && code.length > 0 && code.length <= 40) {
      return `${source}:${code}`;
    }
  }
  return source;
}

/**
 * Classify a session-detail query result into exactly one settled state.
 *
 * Precedence is deliberate; see inline comments. The negative-control invariant
 * — no `LOADING` once `msSinceMount > SESSION_DETAIL_SETTLE_DEADLINE_MS` and
 * `hasLastGood === false` — is guaranteed because every `LOADING` return below
 * is guarded by `!pastDeadline`.
 */
export function classifySessionDetail(input: ClassifySessionDetailInput): SessionDetailState {
  const { isLoading, isError, error, payload, hasLastGood, missStreak, online, msSinceMount } =
    input;
  const pastDeadline = msSinceMount > SESSION_DETAIL_SETTLE_DEADLINE_MS;

  // 1. Fresh good data wins over everything.
  if (payload && payload.session != null) {
    return { kind: "LOADED" };
  }

  // 2. Last-known-good is preserved across a transient null/error refetch. This
  //    keeps today's "Reconnecting — showing last-known session" banner and
  //    never blanks a host mid-edit.
  if (hasLastGood) {
    return { kind: "STALE_SERVING" };
  }

  // 3. A hard query rejection (thrown/rejected after retries). Offline first so
  //    a dropped connection reads honestly instead of as a generic error.
  //    NEVER LOADING.
  if (isError) {
    return online
      ? { kind: "RETRYABLE_ERROR", errorId: errorIdFor("REQUEST_FAILED", error) }
      : { kind: "OFFLINE" };
  }

  // 4. Payload-level error codes — the closed set from T080, with an explicit
  //    default that can never fall through to a loading state.
  if (payload && payload.session == null && typeof payload.error === "string") {
    switch (payload.error as GetSessionDetailErrorCode | string) {
      case "NOT_FOUND":
        // 2026-12-24: a cancelled or missing session is an EXPECTED state, not
        // a server failure. RLS hides a cancelled session (and a private one
        // the viewer cannot open) from the caller-scoped read, so the server's
        // settled answer is `{ session: null, error: "NOT_FOUND" }`. Holding
        // that on the skeleton for a second miss (or until the settle deadline)
        // let the deadline backstop turn a cancelled session into the
        // "Temporary problem" card. A last-known-good snapshot is already
        // honoured at step 2, so a genuine NOT_FOUND with no snapshot is a
        // real miss: settle it now, with no retry card.
        return { kind: "NOT_FOUND" };
      case "QUERY_FAILED":
      case "SERVICE_FAILED":
        return online
          ? { kind: "RETRYABLE_ERROR", errorId: payload.error }
          : { kind: "OFFLINE" };
      case "CONFIG_MISSING":
        // Server misconfiguration: retrying will not help this viewer.
        return { kind: "TERMINAL_ERROR", errorId: payload.error };
      default:
        // Unknown/unrecognised code -> terminal, never loading.
        return { kind: "TERMINAL_ERROR", errorId: String(payload.error) };
    }
  }

  // 5. No payload yet and still fetching -> transient skeleton, but only before
  //    the settle deadline.
  if (isLoading && !pastDeadline) {
    return { kind: "LOADING" };
  }

  // 6. Backstop. Past the deadline with nothing good and no error surfaced: make
  //    the indefinite skeleton unreachable by construction.
  if (pastDeadline) {
    return online
      ? { kind: "RETRYABLE_ERROR", errorId: "SETTLE_DEADLINE" }
      : { kind: "OFFLINE" };
  }

  // 7. Pre-deadline residual (e.g. payload null with no code, not fetching): a
  //    brief skeleton is acceptable; the deadline backstop above will convert it.
  return { kind: "LOADING" };
}
