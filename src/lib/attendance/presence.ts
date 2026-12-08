/**
 * 015 T051/T052 — proof-of-presence client helpers.
 *
 * Two rules govern everything in this module:
 *
 * 1. Raw coordinates are used in exactly one place: the `post_attendance_presence`
 *    request. They are never cached, logged, or persisted by the client.
 * 2. The rotating QR pass encodes the server-minted one-time challenge
 *    (`c=<challenge_id>&n=<nonce>`), never the session id alone.
 *
 * The migration (20261003104000_presence_attendance.sql) is the authority for
 * every RPC name and parameter. Nothing here invents a parameter.
 */
import { useCallback, useEffect, useRef } from "react";

/** Presence ping cadence while the tab is visible (FR-G02). */
export const PRESENCE_PING_MS = 10_000;
/** The pass re-mints well inside the server's 30 s challenge TTL (FR-G01). */
export const PASS_REMINT_MS = 12_000;
/** Server challenge TTL, mirrored for the countdown ring fraction. */
export const CHALLENGE_TTL_SEC = 30;
/** Location acquisition budget: best-of-3 attempts, bounded to 8 s total. */
export const GEO_TOTAL_BUDGET_MS = 8_000;
export const GEO_MAX_ATTEMPTS = 3;
/** A reading at or under this accuracy is good enough to stop retrying. */
export const GEO_GOOD_ACCURACY_M = 50;

const DEVICE_ID_KEY = "ilwir.attendance.device_id";

export type GeoCoords = { lat: number; lng: number; accuracy_m: number | null };

export type GeoOutcome =
  | { status: "granted"; coords: GeoCoords }
  | { status: "denied" }
  | { status: "unavailable" };

export function isGeolocationSupported(): boolean {
  return typeof navigator !== "undefined" && !!navigator.geolocation;
}

function positionToCoords(pos: GeolocationPosition): GeoCoords {
  return {
    lat: pos.coords.latitude,
    lng: pos.coords.longitude,
    accuracy_m: Number.isFinite(pos.coords.accuracy) ? pos.coords.accuracy : null,
  };
}

function getPositionOnce(timeoutMs: number): Promise<
  { ok: true; coords: GeoCoords } | { ok: false; denied: boolean }
> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (v: { ok: true; coords: GeoCoords } | { ok: false; denied: boolean }) => {
      if (settled) return;
      settled = true;
      resolve(v);
    };
    const timer = setTimeout(() => finish({ ok: false, denied: false }), timeoutMs);
    try {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          clearTimeout(timer);
          finish({ ok: true, coords: positionToCoords(pos) });
        },
        (err) => {
          clearTimeout(timer);
          finish({ ok: false, denied: err?.code === 1 /* PERMISSION_DENIED */ });
        },
        { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 0 },
      );
    } catch {
      clearTimeout(timer);
      finish({ ok: false, denied: false });
    }
  });
}

/**
 * Best-of-3 `getCurrentPosition` attempts bounded to `budgetMs` total.
 * Stops early on a good reading; a permission denial ends immediately
 * (retrying a denied prompt can never succeed).
 */
export async function requestBestLocation(
  opts: { attempts?: number; budgetMs?: number; goodAccuracyM?: number } = {},
): Promise<GeoOutcome> {
  const attempts = opts.attempts ?? GEO_MAX_ATTEMPTS;
  const budgetMs = opts.budgetMs ?? GEO_TOTAL_BUDGET_MS;
  const good = opts.goodAccuracyM ?? GEO_GOOD_ACCURACY_M;

  if (!isGeolocationSupported()) return { status: "unavailable" };

  const deadline = Date.now() + budgetMs;
  let best: GeoCoords | null = null;

  for (let i = 0; i < attempts; i += 1) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) break;
    const perAttempt = Math.max(500, Math.min(Math.ceil(budgetMs / attempts), remaining));
    const r = await getPositionOnce(perAttempt);
    if (r.ok) {
      if (!best || (r.coords.accuracy_m ?? Infinity) < (best.accuracy_m ?? Infinity)) {
        best = r.coords;
      }
      if (r.coords.accuracy_m !== null && r.coords.accuracy_m <= good) break;
    } else if (r.denied) {
      return { status: "denied" };
    }
  }

  return best ? { status: "granted", coords: best } : { status: "unavailable" };
}

/** Stable, non-secret client id used only for the server's device binding. */
export function getOrCreateDeviceId(): string | null {
  if (typeof localStorage === "undefined") return null;
  try {
    let id = localStorage.getItem(DEVICE_ID_KEY);
    if (!id) {
      id =
        typeof crypto !== "undefined" && "randomUUID" in crypto
          ? crypto.randomUUID()
          : `dev-${Math.random().toString(36).slice(2)}-${Date.now().toString(36)}`;
      localStorage.setItem(DEVICE_ID_KEY, id);
    }
    return id;
  } catch {
    return null;
  }
}

export function detectPlatform(): string {
  if (typeof navigator === "undefined") return "web";
  return /android/i.test(navigator.userAgent)
    ? "android"
    : /iphone|ipad|ipod/i.test(navigator.userAgent)
      ? "ios"
      : "web";
}

/**
 * Send one presence ping. Coordinates leave the client ONLY here.
 * Never throws — a ping failure must never break the pass.
 */
export async function postPresence(
  supabase: any,
  args: {
    sessionId: string;
    coords: GeoCoords;
    flexMatchId?: string | null;
    platform?: string;
    deviceId?: string | null;
  },
): Promise<{ ok: boolean; geo_result?: string; distance_m?: number | null }> {
  try {
    const { data, error } = await supabase.rpc("post_attendance_presence", {
      _session_id: args.sessionId,
      _flex_match_id: args.flexMatchId ?? null,
      _lat: args.coords.lat,
      _lng: args.coords.lng,
      _accuracy_m: args.coords.accuracy_m,
      _platform: args.platform ?? detectPlatform(),
      _device_id: args.deviceId ?? null,
    });
    if (error) return { ok: false };
    return {
      ok: true,
      geo_result: (data as any)?.geo_result,
      distance_m: (data as any)?.distance_m ?? null,
    };
  } catch {
    return { ok: false };
  }
}

/**
 * Presence ping loop. Pings immediately on start, then every `intervalMs`
 * while the document is visible; a hidden tab pauses pings entirely and a
 * return to visible pings once immediately. The callback is held in a ref so
 * the interval never restarts on identity churn.
 */
export function usePresencePings(opts: {
  enabled: boolean;
  ping: () => void | Promise<void>;
  intervalMs?: number;
}) {
  const { enabled, ping, intervalMs = PRESENCE_PING_MS } = opts;
  const pingRef = useRef(ping);
  pingRef.current = ping;

  useEffect(() => {
    if (!enabled || typeof document === "undefined") return;
    let timer: ReturnType<typeof setInterval> | null = null;

    const start = () => {
      if (timer) return;
      void pingRef.current();
      timer = setInterval(() => void pingRef.current(), intervalMs);
    };
    const stop = () => {
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") start();
      else stop();
    };

    onVisibility();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [enabled, intervalMs]);
}

/** True when the user has asked the OS to reduce motion. */
export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

/**
 * 6-character backup code derived from the current rotating challenge. It is
 * a human-readable echo of the server credential, not a client secret.
 */
export function deriveBackupCode(seed: string | null | undefined): string | null {
  if (!seed) return null;
  const alnum = String(seed).replace(/[^a-z0-9]/gi, "").toUpperCase();
  return alnum.length >= 6 ? alnum.slice(0, 6) : alnum.padEnd(6, "0") || null;
}

/** Extract `c`/`n` from an `ilwir://attend/...` payload. */
export function parseChallengePayload(payload: string | null | undefined): {
  challengeId: string | null;
  nonce: string | null;
} {
  if (!payload) return { challengeId: null, nonce: null };
  const cm = payload.match(/(?:^|[?&])c=([0-9a-f-]{36})(?:&|$)/i);
  const nm = payload.match(/(?:^|[?&])n=([0-9a-fA-F]{32,})(?:&|$)/i);
  return { challengeId: cm ? cm[1] : null, nonce: nm ? nm[1] : null };
}

// ───────────────────────────── Decision copy ─────────────────────────────

export type AttendanceDecision = "accept" | "review" | "reject";

export function decisionChip(decision: string | null | undefined): {
  label: string;
  /** i18n key for `label` (sqr.chip.*) — components render t(labelKey). */
  labelKey: string;
  tone: "accept" | "review" | "reject";
} {
  switch (decision) {
    case "accept":
      return { label: "Accepted", labelKey: "sqr.chip.accepted", tone: "accept" };
    case "review":
      return { label: "Needs review", labelKey: "sqr.chip.needsReview", tone: "review" };
    case "reject":
      return { label: "Rejected", labelKey: "sqr.chip.rejected", tone: "reject" };
    default:
      return { label: "Not verified", labelKey: "sqr.chip.notVerified", tone: "review" };
  }
}

const REASON_COPY: Record<string, string> = {
  token_fresh: "Fresh rotating code",
  player_in_geofence: "Player is at the venue",
  player_near: "Player is near the venue",
  player_far: "Player is far from the venue",
  accuracy_ok: "Good location accuracy",
  player_low_accuracy: "Location accuracy is low",
  player_location_unavailable: "Player's location is unavailable",
  location_denied: "Player's location is off",
  location_cap_review: "Location off — the host must confirm",
  pair_close: "Close to the host's phone",
  pair_far: "Far from the host's phone",
  shared_device: "This device was used by another account",
  geo_far: "Clearly outside the venue",
  already_attended: "Already checked in",
  already_checked_in: "Already checked in",
  legacy_static_token: "Old-style QR — needs a host decision",
  legacy_self_review_pending: "Waiting for a host decision",
};

/** Server `reasons[]` tokens → plain language. Unknown tokens are dropped. */
export function attendanceReasonCopy(reasons: unknown): string[] {
  if (!Array.isArray(reasons)) return [];
  const out: string[] = [];
  for (const r of reasons) {
    const key = String(r);
    const copy = REASON_COPY[key];
    if (copy && !out.includes(copy)) out.push(copy);
  }
  return out;
}

/** Reason token → sqr.reason.* i18n key (mirrors REASON_COPY above). */
const REASON_KEYS: Record<string, string> = {
  token_fresh: "sqr.reason.tokenFresh",
  player_in_geofence: "sqr.reason.playerInGeofence",
  player_near: "sqr.reason.playerNear",
  player_far: "sqr.reason.playerFar",
  accuracy_ok: "sqr.reason.accuracyOk",
  player_low_accuracy: "sqr.reason.playerLowAccuracy",
  player_location_unavailable: "sqr.reason.playerLocationUnavailable",
  location_denied: "sqr.reason.locationDenied",
  location_cap_review: "sqr.reason.locationCapReview",
  pair_close: "sqr.reason.pairClose",
  pair_far: "sqr.reason.pairFar",
  shared_device: "sqr.reason.sharedDevice",
  geo_far: "sqr.reason.geoFar",
  already_attended: "sqr.reason.alreadyAttended",
  already_checked_in: "sqr.reason.alreadyCheckedIn",
  legacy_static_token: "sqr.reason.legacyStaticToken",
  legacy_self_review_pending: "sqr.reason.legacySelfReviewPending",
  code_not_found: "sqr.reason.codeNotFound",
  code_expired: "sqr.reason.codeExpired",
  code_ambiguous: "sqr.reason.codeAmbiguous",
  rate_limited: "sqr.reason.rateLimited",
};

/** Server `reasons[]` tokens → i18n keys; components render t(key). */
export function attendanceReasonKeys(reasons: unknown): string[] {
  if (!Array.isArray(reasons)) return [];
  const out: string[] = [];
  for (const r of reasons) {
    const key = REASON_KEYS[String(r)];
    if (key && !out.includes(key)) out.push(key);
  }
  return out;
}

// ───────────────────────────── Error copy ─────────────────────────────

/**
 * Map an RPC/database error to safe, plain-language copy. Raw DB text is
 * never surfaced (FR-F04 / FR-G03).
 */
export function attendanceErrorCopy(message: string | null | undefined): string {
  const m = String(message ?? "").toLowerCase();
  if (m.includes("admin_review_required"))
    return "This proof is flagged for admin review — a host can't decide it.";
  if (m.includes("not_reviewable")) return "This proof is no longer awaiting review.";
  if (m.includes("proof_not_found")) return "This proof is no longer available.";
  if (m.includes("not_authorized")) return "Only the host can do that.";
  if (m.includes("not_host")) return "Only the host can do that.";
  if (m.includes("not_owner")) return "This pass belongs to another player.";
  if (m.includes("not_a_participant")) return "You're not on this session's roster.";
  if (m.includes("not_authenticated")) return "Please sign in again.";
  if (m.includes("session_cancelled")) return "This session was cancelled.";
  if (m.includes("session_ended")) return "This session has ended.";
  if (m.includes("checkin_window_closed")) return "Check-in isn't open yet.";
  if (m.includes("challenge_replayed")) return "That code was already used.";
  if (m.includes("challenge_expired")) return "That code expired — try a fresh one.";
  if (m.includes("invalid_credential") || m.includes("challenge_not_found"))
    return "That code wasn't recognised.";
  if (m.includes("presence_rate_limited")) return "Too many location pings — one moment.";
  if (m.includes("challenge_rate_limited")) return "Too many code refreshes — one moment.";
  if (m.includes("invalid_code")) return "That code wasn't recognised.";
  if (m.includes("nothing_to_undo")) return "Nothing to undo — the check-in window has passed or it wasn't yours.";
  if (m.includes("already_checked_in")) return "You're already checked in.";
  if (m.includes("session_not_found")) return "This session is no longer available.";
  if (m.includes("not_unlocked")) return "Your pass isn't unlocked yet.";
  if (m.includes("invalid_status_transition")) return "Your pass isn't ready for check-in.";
  return "Something went wrong. Please try again.";
}

// ───────────────────────────── Pure RPC cores ─────────────────────────────

export async function postAttendancePresenceCore(
  supabase: any,
  args: {
    session_id: string;
    flex_match_id?: string | null;
    lat: number;
    lng: number;
    accuracy_m?: number | null;
    platform?: string;
    device_id?: string | null;
  },
) {
  const { data, error } = await supabase.rpc("post_attendance_presence", {
    _session_id: args.session_id,
    _flex_match_id: args.flex_match_id ?? null,
    _lat: args.lat,
    _lng: args.lng,
    _accuracy_m: args.accuracy_m ?? null,
    _platform: args.platform ?? detectPlatform(),
    _device_id: args.device_id ?? null,
  });
  if (error) throw new Error(attendanceErrorCopy(error.message));
  return { geo_result: (data as any)?.geo_result ?? null, distance_m: (data as any)?.distance_m ?? null };
}

export async function consumeAttendanceChallengeCore(
  supabase: any,
  args: { challenge_id: string; nonce: string; mode: "host_scan" | "self"; scanner_geo?: { lat: number; lng: number } | null },
) {
  const { data, error } = await supabase.rpc("consume_attendance_challenge", {
    _challenge_id: args.challenge_id,
    _nonce: args.nonce,
    _mode: args.mode,
    _scanner_geo: args.scanner_geo ?? null,
  });
  if (error) throw new Error(attendanceErrorCopy(error.message));
  return data as any;
}

export async function getSessionCheckinCodeCore(supabase: any, args: { session_id: string }) {
  const { data, error } = await supabase.rpc("get_session_checkin_code", {
    _session_id: args.session_id,
  });
  if (error) throw new Error(attendanceErrorCopy(error.message));
  return data as { code: string; step_ends_at: string };
}

export async function checkinWithRotatingCodeCore(
  supabase: any,
  args: { session_id: string; code: string; geo?: { lat: number; lng: number } | null },
) {
  const { data, error } = await supabase.rpc("checkin_with_rotating_code", {
    _session_id: args.session_id,
    _code: args.code,
    _geo: args.geo ?? null,
  });
  if (error) throw new Error(attendanceErrorCopy(error.message));
  return data as { decision: AttendanceDecision; confidence: number; reasons: string[] };
}

export async function hostCheckInWithPlayerCodeCore(
  supabase: any,
  args: { session_id: string; code: string; confirm?: boolean },
) {
  const { data, error } = await supabase.rpc("host_check_in_with_player_code", {
    _session_id: args.session_id,
    _code: args.code,
    _confirm: args.confirm ?? false,
  });
  if (error) throw new Error(attendanceErrorCopy(error.message));
  return data as {
    found: boolean;
    changed?: boolean;
    needs_confirm?: boolean;
    participant_id?: string;
    player?: { display_name?: string | null; username?: string | null; avatar_url?: string | null };
    checked_in_at?: string | null;
    decision: string;
    confidence: number;
    reasons: string[];
  };
}

export async function hostUndoPlayerCodeCheckinCore(
  supabase: any,
  args: { participant_id: string },
) {
  const { data, error } = await supabase.rpc("host_undo_player_code_checkin", {
    _participant_id: args.participant_id,
  });
  if (error) throw new Error(attendanceErrorCopy(error.message));
  return data as { ok: boolean; participant_id: string };
}

export async function resolveAttendanceReviewCore(
  supabase: any,
  args: { proof_id: string; approve: boolean; note?: string | null },
) {
  const { data, error } = await supabase.rpc("resolve_attendance_review", {
    _proof_id: args.proof_id,
    _approve: args.approve,
    _note: args.note ?? null,
  });
  if (error) throw new Error(attendanceErrorCopy(error.message));
  return data as any;
}

/** True when a proof carries an anomaly signal (host confirm is disabled). */
export function isAnomalyFlagged(proof: {
  signals?: unknown;
  anomaly?: unknown;
  reasons?: unknown;
} | null | undefined): boolean {
  if (!proof) return false;
  const signals = (proof.signals ?? {}) as Record<string, unknown>;
  if (signals.anomaly === true || proof.anomaly === true) return true;
  const reasons = Array.isArray(proof.reasons) ? proof.reasons.map(String) : [];
  return reasons.some((r) => r === "shared_device" || r === "anomaly");
}

/** Hosts may confirm a `review` proof unless it is anomaly-flagged. */
export function canHostResolveReview(proof: {
  decision?: string | null;
  signals?: unknown;
  anomaly?: unknown;
  reasons?: unknown;
} | null | undefined): boolean {
  if (!proof) return false;
  if (proof.decision && proof.decision !== "review") return false;
  return !isAnomalyFlagged(proof);
}

/** Convenience hook wrapper so components can ping with a stable callback. */
export function usePresencePingCallback(
  supabase: any,
  args: {
    sessionId: string;
    coords: GeoCoords | null;
    flexMatchId?: string | null;
  },
) {
  const { sessionId, coords, flexMatchId } = args;
  const deviceRef = useRef<string | null>(null);
  if (deviceRef.current === null) deviceRef.current = getOrCreateDeviceId();
  return useCallback(() => {
    if (!coords) return;
    void postPresence(supabase, {
      sessionId,
      coords,
      flexMatchId: flexMatchId ?? null,
      platform: detectPlatform(),
      deviceId: deviceRef.current,
    });
  }, [supabase, sessionId, coords, flexMatchId]);
}
