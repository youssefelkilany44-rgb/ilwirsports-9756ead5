import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { coHostCan } from "@/lib/sessions/co-host-authority";
import { fetchProfilesByIds } from "@/lib/profile-cache.server";
import { attendanceProvenance } from "@/lib/sessions/attendance-verification";
import {
  checkinWithRotatingCodeCore,
  consumeAttendanceChallengeCore,
  getSessionCheckinCodeCore,
  hostCheckInWithPlayerCodeCore,
  hostUndoPlayerCodeCheckinCore,
  isAnomalyFlagged,
  postAttendancePresenceCore,
  resolveAttendanceReviewCore,
} from "@/lib/attendance/presence";

/**
 * CANONICAL participant-membership predicates (conv-B).
 *
 * participant_status enum = joined | waitlist | left | kicked | attended
 * (there is no 'confirmed'/'cancelled' participant status — those belong to
 * other tables). `left`/`kicked` rows are HISTORY, never membership:
 * after leave→reload the client must see "not a member" so rejoin works.
 *
 * Client mirror: sessions.$sessionId.tsx keeps a local copy (this module is
 * server-only and must never enter the client bundle).
 */
export const ACTIVE_PARTICIPANT_STATUSES = ["joined", "attended", "waitlist"] as const;
export type ActiveParticipantStatus = (typeof ACTIVE_PARTICIPANT_STATUSES)[number];

/** Holds a seat or a live waitlist intent — i.e. counts as a member. */
export function isActiveParticipantStatus(status: unknown): status is ActiveParticipantStatus {
  return status === "joined" || status === "attended" || status === "waitlist";
}

/** Occupies a roster seat (capacity counts, attendance lists). Waitlist is intent, not a seat. */
export function isOccupiedSeatStatus(status: unknown): status is "joined" | "attended" {
  return status === "joined" || status === "attended";
}

/**
 * Load a session row through the service-role client for HOST AUTHORIZATION.
 * Never depend on RLS row visibility for authz — a transient auth.uid() gap
 * would masquerade as "Session not found". Import inside the handler so the
 * server-only module never leaks into the client bundle.
 */
async function readSessionForAuthz(sessionId: string, columns: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await (supabaseAdmin as any)
    .from("sessions")
    .select(columns)
    .eq("id", sessionId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data as any;
}

async function attachProfile(supabase: any, part: any) {
  if (!part?.user_id) return part;
  const map = await fetchProfilesByIds(supabase, [part.user_id]);
  return { ...part, profiles: map.get(part.user_id) ?? null };
}

/**
 * Scan/check-in authority (Packet S1): the session host, or an ACTIVE
 * co-host (`session_co_hosts` row with `revoked_at IS NULL`) while the
 * read-only allowlist still permits the `check_in` action.
 *
 * Fail-closed: unknown sessions/users, a revoked/expired co-host row, a
 * lookup error, or a missing client all deny. Non-attendance powers (issue
 * refund, delete session, transfer ownership) are NOT covered here and stay
 * strictly host-only at their own call sites.
 */
export async function isAuthorizedScanner(
  session: { id: string; host_id: string } | null | undefined,
  userId: string | null | undefined,
  supabase?: any,
): Promise<boolean> {
  if (!session?.id || !userId) return false;
  if (session.host_id === userId) return true;
  if (!coHostCan("check_in")) return false;
  if (!supabase) return false;
  // DEF-06 fail-closed literally: a client-construction throw must deny, not
  // reject into the caller (the docstring promises lookup errors deny).
  try {
    const { data, error } = await supabase
      .from("session_co_hosts")
      .select("user_id")
      .eq("session_id", session.id)
      .eq("user_id", userId)
      .is("revoked_at", null)
      .maybeSingle();
    if (error) return false;
    return !!data;
  } catch {
    return false;
  }
}

/**
 * Best-effort write to scan_audit_log. Never throws — audit failures must not
 * abort a real scan. RLS INSERT policy restricts to session hosts/staff.
 */
async function writeAudit(
  supabase: any,
  row: {
    session_id: string;
    scanner_id: string;
    reason: string;
    source?: string;
    participant_id?: string | null;
    payload_excerpt?: string | null;
    message?: string | null;
  },
) {
  try {
    await supabase.from("scan_audit_log").insert({
      session_id: row.session_id,
      scanner_id: row.scanner_id,
      reason: row.reason,
      source: row.source ?? "camera",
      participant_id: row.participant_id ?? null,
      payload_excerpt: row.payload_excerpt?.slice(0, 80) ?? null,
      message: row.message ?? null,
    });
  } catch {
    /* swallow */
  }
}

/**
 * Host auto-verify: when a session reaches >=3 non-self confirmed attendees,
 * idempotently flip the host's is_verified=true and fire celebration.
 * The scanner IS the host (enforced upstream), so RLS allows self-update.
 * Best-effort: never throws — must not block the scan flow.
 */
async function tryHostAutoVerify(supabase: any, sessionId: string, hostId: string) {
  try {
    // Service role for the write and the read behind it: profiles.is_verified is
    // guarded against authenticated writes by the guard trigger, and the
    // decision is the attendance count below, which the caller cannot forge.
    const { supabaseAdmin: admin } = await import("@/integrations/supabase/client.server");
    const { data: prof } = await admin
      .from("profiles")
      .select("is_verified")
      .eq("id", hostId)
      .maybeSingle();
    if (prof?.is_verified) return;

    const { count } = await admin
      .from("session_participants")
      .select("id", { count: "exact", head: true })
      .eq("session_id", sessionId)
      .eq("status", "attended")
      .neq("user_id", hostId);
    if ((count ?? 0) < 3) return;

    const { error: upErr } = await admin
      .from("profiles")
      .update({
        is_verified: true,
        verified_trigger: "host_confirm",
        verification_celebrated_at: null,
      })
      .eq("id", hostId)
      .eq("is_verified", false);
    if (upErr) return;

    const { createBellNotification } = await import("@/lib/bell-notification.server");
    await createBellNotification({
      userId: hostId,
      type: "verification_earned",
      title: "You're Verified ✓",
      body: "Hosting a real session earned your ILWIR blue tick.",
      link: "/profile",
      logTag: "attendance.hostVerified",
    });

    try {
      await supabase.from("admin_audit_log").insert({
        actor_id: hostId,
        action: "user.auto_verified",
        target_type: "profile",
        target_id: hostId,
        metadata: { trigger: "host_confirm", sessionId, attendedCount: count },
      });
    } catch {
      /* audit best-effort */
    }
  } catch {
    /* swallow — auto-verify must never block the scan */
  }
}

type ScanRunResult = {
  ok: boolean;
  already?: boolean;
  reason:
    | "ok"
    | "already"
    | "invalid_qr"
    | "wrong_session"
    | "not_host"
    | "session_cancelled"
    | "session_ended"
    | "not_found"
    | "not_unlocked"
    | "unknown"
    // Challenge-authority reasons (migration 20260918). The scanner UI maps
    // these to "ask the player to refresh" copy; they must never be folded
    // into a generic failure that invites a bare-UUID retry.
    | "needs_qr"
    | "replayed"
    | "expired"
    | "invalid_status";
  message?: string;
  participant?: any;
  participant_id?: string | null;
  /** T052 — decision/confidence/reasons added by the presence migration. */
  decision?: "accept" | "review" | "reject";
  confidence?: number;
  reasons?: string[];
};

/**
 * Pure scan engine — returns a typed result instead of throwing. Used by both
 * the single-scan and bulk endpoints so behaviour stays in lock-step.
 *
 * `scannerGeo` (T052) is the scanner's own coordinates at scan time; it is
 * forwarded as the RPC's optional `_scanner_geo` so the server can compute the
 * player↔scanner pair distance. It is never persisted here.
 */
async function runScan(
  supabase: any,
  userId: string,
  sessionId: string,
  payload: string,
  scannerGeo?: { lat: number; lng: number } | null,
): Promise<ScanRunResult> {
  // TRUST MODEL (migration 20260918): a mutating verified scan REQUIRES a
  // live one-time challenge credential (c=challenge id, n=nonce) minted for
  // this participant. The query string is NOT decoration — it is the entire
  // proof of possession. A bare participant UUID may drive the read-only
  // lookup preview but MUST NEVER create verified attendance: any host who
  // can see a roster can derive a UUID, and that is not proof the player
  // stood in front of the scanner.
  const m = payload.match(
    /ilwir:\/\/attend\/([0-9a-f-]{36})\/([0-9a-f-]{36})(?:\?([^\s]*))?/i,
  );
  let scannedSessionId: string;
  let participantId: string;
  let challengeId: string | null = null;
  let nonce: string | null = null;
  if (m) {
    scannedSessionId = m[1];
    participantId = m[2];
    const qs = m[3] ?? "";
    const cm = qs.match(/(?:^|&)c=([0-9a-f-]{36})(?:&|$)/i);
    const nm = qs.match(/(?:^|&)n=([0-9a-fA-F]{32,})(?:&|$)/i);
    challengeId = cm ? cm[1] : null;
    nonce = nm ? nm[1] : null;
  } else if (/^[0-9a-f-]{36}$/i.test(payload)) {
    // Bare UUID: explicitly NOT a scan credential. The manual-entry preview
    // (lookupParticipantForScan) remains available for read-only lookup; the
    // mutating path refuses so a typed UUID can never mint verified truth.
    // Emergency attendance without a QR goes through the HOST-ATTESTED
    // override (markParticipantAttended), which never sets attended_at and
    // never earns verified XP.
    return {
      ok: false,
      reason: "needs_qr",
      message:
        "A participant ID alone cannot verify attendance — scan the player's live QR or use host-attested check-in.",
      participant_id: payload,
    };
  } else {
    return { ok: false, reason: "invalid_qr", message: "Invalid QR code" };
  }
  if (scannedSessionId !== sessionId) {
    return {
      ok: false,
      reason: "wrong_session",
      message: "This QR is for a different session",
      participant_id: participantId,
    };
  }

  const sess = await readSessionForAuthz(
    sessionId,
    // NOTE: qr_token deliberately NOT selected — the challenge credential
    // replaced it as the possession proof, and the token never leaves the DB.
    "id, host_id, title, start_at, end_at, status",
  );

  if (!sess || !(await isAuthorizedScanner(sess, userId, supabase))) {
    return {
      ok: false,
      reason: "not_host",
      message: "Not the host",
      participant_id: participantId,
    };
  }
  if (sess.status === "cancelled") {
    return {
      ok: false,
      reason: "session_cancelled",
      message: "Session cancelled",
      participant_id: participantId,
    };
  }
  if (
    sess.status === "completed" ||
    (sess.end_at && new Date(sess.end_at).getTime() < Date.now())
  ) {
    return {
      ok: false,
      reason: "session_ended",
      message: "Session ended",
      participant_id: participantId,
    };
  }

  // reference_id deliberately NOT selected (T041 / D10-F5): the column is
  // revoked from authenticated, and no consumer of this result reads it. The
  // scanner here may be a co-host, not the session host, so this read stays on
  // the base table rather than the host-scoped view.
  const { data: rawPart } = await supabase
    .from("session_participants")
    .select("id, user_id, status, attended_at")
    .eq("id", participantId)
    .eq("session_id", sessionId)
    .maybeSingle();
  if (!rawPart) {
    return {
      ok: false,
      reason: "not_found",
      message: "Participant not found in this session",
      participant_id: participantId,
    };
  }
  const part = await attachProfile(supabase, rawPart);
  if (part.status === "attended") {
    return {
      ok: true,
      already: true,
      reason: "already",
      participant: part,
      participant_id: participantId,
    };
  }

  const { data: unlocked } = await supabase.rpc("is_session_unlocked", {
    _session_id: sessionId,
    _user_id: part.user_id,
  });
  if (!unlocked) {
    return {
      ok: false,
      reason: "not_unlocked",
      message: "Participant is not unlocked for this session yet",
      participant: part,
      participant_id: participantId,
    };
  }

  // A QR URL without a live challenge credential is either an ancient pass
  // (pre-challenge format) or a hand-typed forgery — either way it proves
  // nothing. Refuse before touching the ledger.
  if (!challengeId || !nonce) {
    return {
      ok: false,
      reason: "needs_qr",
      message:
        "This QR has no live verification credential — ask the player to refresh their attendance pass.",
      participant_id: participantId,
    };
  }

  // Consume the one-time challenge + stamp, atomically, inside the trusted
  // RPC: it re-verifies host authority, binding, expiry, single-use, unlock
  // gate, and session liveness under row locks. No scanner-supplied secret
  // beyond the participant-presented credential ever enters this path.
  const { data: consumed, error } = await supabase.rpc("consume_attendance_challenge", {
    _challenge_id: challengeId,
    _nonce: nonce,
    _mode: "host_scan",
    _scanner_geo: scannerGeo ?? null,
  });
  if (error) {
    // Map the consume RPC's distinct failure codes to scanner reasons.
    // Replay and expiry are the security-critical ones: they must read as
    // failures, never as silent successes.
    const msg = error.message ?? "";
    const reason =
      /challenge_replayed/i.test(msg) ? "replayed"
      : /challenge_expired/i.test(msg) ? "expired"
      : /invalid_credential|challenge_not_found|binding_mismatch/i.test(msg)
        ? "invalid_qr"
      : /not_unlocked/i.test(msg) ? "not_unlocked"
      : /invalid_status_transition/i.test(msg) ? "invalid_status"
      : /session_cancelled/i.test(msg) ? "session_cancelled"
      : /session_ended/i.test(msg) ? "session_ended"
      : /not_host/i.test(msg) ? "not_host"
      : "unknown";
    return {
      ok: false,
      reason,
      message:
        reason === "replayed"
          ? "This QR was already used — ask the player to refresh their pass."
          : reason === "expired"
            ? "This QR expired — ask the player to refresh their pass."
            : msg,
      participant: part,
      participant_id: participantId,
    };
  }
  const decision = ((consumed as any)?.decision ?? "accept") as ScanRunResult["decision"];
  const confidence = Number((consumed as any)?.confidence ?? 100);
  const reasons = Array.isArray((consumed as any)?.reasons)
    ? ((consumed as any).reasons as string[])
    : [];

  if ((consumed as any)?.changed === false) {
    if (decision === "accept") {
      // Concurrent double scan converged (or already attended): no extra write.
      return {
        ok: true,
        already: true,
        reason: "already",
        participant: part,
        participant_id: participantId,
        decision,
        confidence,
        reasons,
      };
    }
    // review / reject: the credential was consumed and evaluated, but the
    // scan did not accept. Surface the decision + reasons, never a bare "ok".
    return {
      ok: true,
      already: false,
      reason: "ok",
      participant: part,
      participant_id: participantId,
      decision,
      confidence,
      reasons,
    };
  }

  // Only an ACCEPT flips attendance; review/reject must never earn XP, fire
  // auto-verify, or run afterCheckIn hooks (FR-G03 / T054 boundary).
  if (decision === "accept") {
    // Best-effort host auto-verify after a successful attendance flip.
    await tryHostAutoVerify(supabase, sessionId, sess.host_id);

    // Spec 015 T061 / FR-F02 — afterCheckIn hooks, once the attendance flip has
    // committed. Best-effort: the runner never throws and the result is ignored,
    // so no hook can fail the scan or change the returned result. Fires for both
    // the single-scan and bulk endpoints (this is the shared engine).
    {
      const { registerSessionFeatures } = await import("@/lib/sessions/features");
      const { runSessionHooks } = await import("@/lib/sessions/hook-runner.server");
      registerSessionFeatures();
      await runSessionHooks("afterCheckIn", {
        sessionId,
        settings: {},
        actor: { userId, role: "player" },
        payload: { participant_id: participantId, participant_user_id: part.user_id },
        phase: "afterCheckIn",
      });
    }
  }

  return {
    ok: true,
    already: false,
    reason: "ok",
    participant: part,
    participant_id: participantId,
    decision,
    confidence,
    reasons,
  };
}

/**
 * Returns the QR payload + unlock state for the current user on a session.
 * The QR payload is just `{participantId}` — host scanner verifies session ownership.
 */
export const getMyAttendancePass = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { session_id: string }) =>
    z.object({ session_id: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const sess = await readSessionForAuthz(
      data.session_id,
      "id, fee_cents, host_id, start_at, end_at",
    );
    if (!sess) throw new Error("Session not found");

    const { data: part } = await supabase
      .from("session_participants")
      .select("id, status, attended_at")
      .eq("session_id", data.session_id)
      .eq("user_id", userId)
      .maybeSingle();

    if (!part) {
      return {
        unlocked: false,
        reason: "not_joined" as const,
        participant_id: null as string | null,
        payload: null as string | null,
        attended: false,
      };
    }

    // Waitlisted / departed participants must never receive an unlocked QR
    // payload — only confirmed joiners (or already-attended) do. Departed
    // rows (left/kicked/…) report "not_joined" so the client hides the pass
    // instead of showing a misleading "waitlist" state (conv-B coherence:
    // join/pending/waitlist/promote/joined/attended/left/rejoin/kicked).
    if (part.status !== "joined" && part.status !== "attended") {
      return {
        unlocked: false,
        reason: part.status === "waitlist" ? ("waitlist" as const) : ("not_joined" as const),
        participant_id: part.id,
        payload: null as string | null,
        attended: false,
      };
    }

    const isFree = !sess.fee_cents || sess.fee_cents === 0;

    // Source-of-truth unlock predicate (shared with chat RLS via
    // public.can_access_session_chat → public.is_session_unlocked).
    const { data: unlockedRpc } = await supabase.rpc("is_session_unlocked", {
      _session_id: data.session_id,
      _user_id: userId,
    });
    const unlocked = !!unlockedRpc;
    let reason:
      | "free"
      | "approved"
      | "pending_payment"
      | "pay_at_venue_pending"
      | "no_payment"
      | "waitlist" = "free";

    if (!isFree) {
      const { data: pay } = await supabase
        .from("participant_payments")
        .select("status, method")
        .eq("session_id", data.session_id)
        .eq("user_id", userId)
        .maybeSingle();
      if (!pay) {
        reason = "no_payment";
      } else if (pay.status === "approved") {
        reason = "approved";
      } else if (pay.method === "venue") {
        reason = "pay_at_venue_pending";
      } else {
        reason = "pending_payment";
      }
    }

    // Server-authoritative one-time challenge (migration 20260918): the QR
    // carries a challenge id + nonce whose SHA-256 is persisted server-side.
    // The nonce is crypto-random (pgcrypto), bound to (session, participant,
    // user), expires in 60s, and is atomically consumed on first verified
    // scan. Nothing reusable is derivable from a participant UUID alone.
    const ttlSec = 60;
    let challengeId: string | null = null;
    let nonce: string | null = null;
    let expiresAt: number | null = null;
    // Spec 017 FR-017-26: the rotating QR can only be minted inside the
    // check-in window (30 min before kickoff → end). Outside it the mint RPC
    // raises `checkin_window_closed`; previously that was swallowed and the
    // pass rendered "unlocked" with no QR — an endless "Refreshing
    // credential…" spinner. Report the window instead so the pass can say
    // exactly when it opens.
    const startMs = sess.start_at ? Date.parse(sess.start_at) : NaN;
    const endMs = sess.end_at ? Date.parse(sess.end_at) : startMs + 6 * 3600_000;
    const opensAt = Number.isFinite(startMs) ? startMs - 30 * 60_000 : null;
    const nowMs = Date.now();
    let window: "open" | "not_yet" | "closed" = "open";
    if (opensAt !== null && nowMs < opensAt) window = "not_yet";
    else if (Number.isFinite(endMs) && nowMs > endMs) window = "closed";
    let mintError: string | null = null;
    if (unlocked && window === "open") {
      try {
        const { data: ch, error: chErr } = await supabase.rpc(
          "mint_attendance_challenge",
          { _session_id: data.session_id },
        );
        if (chErr) mintError = String(chErr.message ?? "mint_failed");
        if (!chErr && ch && (ch as any[]).length) {
          const row = (ch as any[])[0];
          challengeId = row.challenge_id;
          nonce = row.nonce;
          expiresAt = new Date(row.expires_at).getTime();
        }
      } catch (e) {
        // Mint failure degrades to no QR (never to a weak credential).
        mintError = e instanceof Error ? e.message : "mint_failed";
      }
      if (mintError && /checkin_window_closed/.test(mintError)) window = nowMs < (opensAt ?? 0) ? "not_yet" : "closed";
    }
    const issuedAt = Date.now();
    return {
      unlocked,
      reason,
      checkin_window: window,
      checkin_opens_at: opensAt,
      mint_error: mintError && !/checkin_window_closed/.test(mintError) ? "unavailable" : null,
      participant_id: part.id,
      payload:
        unlocked && challengeId && nonce
          ? `ilwir://attend/${data.session_id}/${part.id}?c=${challengeId}&n=${nonce}`
          : null,
      attended: part.status === "attended",
      attended_at: (part as any).attended_at ?? null,
      provenance: attendanceProvenance(part as any),
      issued_at: issuedAt,
      expires_at: expiresAt,
      ttl_sec: ttlSec,
      challenge_id: challengeId,
    };
  });

/**
 * Host scans a QR payload, verifies session ownership, marks the participant
 * as attended. Returns participant info for celebration. Every outcome is
 * recorded in scan_audit_log for hosts and admins to inspect later.
 */
export const scanAttendance = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (d: {
      session_id: string;
      payload: string;
      source?: string;
      scanner_geo?: { lat: number; lng: number } | null;
    }) =>
      z
        .object({
          session_id: z.string().uuid(),
          payload: z.string().min(8).max(500),
          source: z.enum(["camera", "manual", "bulk"]).optional(),
          scanner_geo: z
            .object({ lat: z.number(), lng: z.number() })
            .nullable()
            .optional(),
        })
        .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const result = await runScan(
      supabase,
      userId,
      data.session_id,
      data.payload,
      data.scanner_geo ?? null,
    );
    await writeAudit(supabase, {
      session_id: data.session_id,
      scanner_id: userId,
      reason: result.reason,
      source: data.source ?? "camera",
      participant_id: result.participant_id ?? null,
      payload_excerpt: data.payload,
      message: result.message ?? null,
    });
    if (!result.ok) {
      // Preserve the existing throwing contract so the scanner UI can keep
      // its classifyError mapping.
      throw new Error(result.message ?? "Scan failed");
    }
    return {
      ok: true,
      already: !!result.already,
      participant: result.participant,
      decision: result.decision ?? "accept",
      confidence: result.confidence ?? 100,
      reasons: result.reasons ?? [],
    };
  });

/**
 * Host preview lookup — given a payload (URL, "ilwir://attend/..." or bare UUID),
 * returns the parsed participant + unlock status WITHOUT mutating anything.
 * Used by the manual-entry preview card in the scanner.
 */
export const lookupParticipantForScan = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { session_id: string; payload: string }) =>
    z
      .object({
        session_id: z.string().uuid(),
        payload: z.string().trim().min(8).max(500),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const m = data.payload.match(
      /ilwir:\/\/attend\/([0-9a-f-]{36})\/([0-9a-f-]{36})(?:\?([^\s]*))?/i,
    );
    const ilw = data.payload.match(/^ILW-([0-9a-f]{8})$/i);
    let scannedSessionId: string;
    let participantId: string;
    let format: "url" | "uuid" | "member_id";
    let hasLiveCredential = false;
    if (m) {
      scannedSessionId = m[1];
      participantId = m[2];
      format = "url";
      // Mirror runScan: the ?c=<challenge>&n=<nonce> query is the proof of
      // possession. A pasted payload without it can preview but never mark.
      const qs = m[3] ?? "";
      hasLiveCredential =
        /(?:^|&)c=[0-9a-f-]{36}(?:&|$)/i.test(qs) &&
        /(?:^|&)n=[0-9a-f]{32,}(?:&|$)/i.test(qs);
    } else if (ilw) {
      // Member ID ("ILW-" + first 8 hex of the user's id, as shown on the
      // profile and player card). Lookup-only: resolves the roster row, never
      // marks attendance. Rate-limited per host per session via scan_audit_log.
      scannedSessionId = data.session_id;
      format = "member_id";
      participantId = "";
      const { count } = await supabase
        .from("scan_audit_log")
        .select("id", { count: "exact", head: true })
        .eq("session_id", data.session_id)
        .eq("scanner_id", userId)
        .eq("source", "manual_lookup")
        .gte("created_at", new Date(Date.now() - 10 * 60_000).toISOString());
      if ((count ?? 0) >= 20) {
        return {
          ok: false as const,
          reason: "rate_limited" as const,
          message: "Too many lookups — wait a few minutes and try again.",
          format,
        };
      }
      await supabase.from("scan_audit_log").insert({
        session_id: data.session_id,
        scanner_id: userId,
        reason: "member_id_lookup",
        source: "manual_lookup",
        payload_excerpt: data.payload.toUpperCase(),
      });
      const prefix = ilw[1].toLowerCase();
      const { data: roster } = await supabase
        .from("session_participants")
        .select("id, user_id")
        .eq("session_id", data.session_id);
      const hit = (roster ?? []).find((r: any) =>
        String(r.user_id).toLowerCase().replace(/-/g, "").startsWith(prefix),
      );
      if (!hit) {
        return {
          ok: false as const,
          reason: "not_found" as const,
          message: "That member ID doesn't match any player in this session.",
          format,
        };
      }
      participantId = hit.id;
    } else if (/^[0-9a-f-]{36}$/i.test(data.payload)) {
      scannedSessionId = data.session_id;
      participantId = data.payload;
      format = "uuid";
    } else {
      return {
        ok: false as const,
        reason: "invalid_qr" as const,
        message: "Could not detect a valid QR URL or participant ID.",
      };
    }

    if (scannedSessionId !== data.session_id) {
      return {
        ok: false as const,
        reason: "wrong_session" as const,
        message: "This payload belongs to a different session.",
        format,
      };
    }

    const sess = await readSessionForAuthz(data.session_id, "id, host_id, status, end_at");

    if (!sess || !(await isAuthorizedScanner(sess, userId, supabase))) {
      return {
        ok: false as const,
        reason: "not_host" as const,
        message: "Only the session host can scan.",
        format,
      };
    }
    if (sess.status === "cancelled") {
      return {
        ok: false as const,
        reason: "session_cancelled" as const,
        message: "This session was cancelled — scanning is disabled.",
        format,
      };
    }
    if (
      sess.status === "completed" ||
      (sess.end_at && new Date(sess.end_at).getTime() < Date.now())
    ) {
      return {
        ok: false as const,
        reason: "session_ended" as const,
        message: "This session has ended — scanning is closed.",
        format,
      };
    }

    const { data: rawPart } = await supabase
      .from("session_participants")
      .select("id, user_id, status")
      .eq("id", participantId)
      .eq("session_id", data.session_id)
      .maybeSingle();
    if (!rawPart) {
      return {
        ok: false as const,
        reason: "not_found" as const,
        message: "Player isn't on this session's roster.",
        format,
      };
    }
    const part = await attachProfile(supabase, rawPart);
    if (part.status === "attended") {
      return {
        ok: true as const,
        reason: "already" as const,
        format,
        participant: part,
      };
    }
    // Member-ID lookups are find-only: they show the player, never mark.
    if (format === "member_id") {
      return {
        ok: true as const,
        reason: "found" as const,
        format,
        participant: part,
      };
    }
    const { data: unlocked } = await supabase.rpc("is_session_unlocked", {
      _session_id: data.session_id,
      _user_id: part.user_id,
    });
    if (!unlocked) {
      return {
        ok: false as const,
        reason: "not_unlocked" as const,
        message: "Player still pending payment or waitlist approval.",
        format,
        participant: part,
      };
    }
    // Honest preview: only a payload carrying the live challenge credential
    // can actually mark attendance (runScan refuses anything else). Calling
    // a bare UUID or credential-less URL "ready to mark" sets the host up
    // for a guaranteed failure.
    if (format === "uuid") {
      return {
        ok: false as const,
        reason: "needs_qr" as const,
        message:
          "Player found — a pasted ID can't verify attendance. Scan their live QR or use host-attested check-in.",
        format,
        participant: part,
      };
    }
    if (!hasLiveCredential) {
      return {
        ok: false as const,
        reason: "needs_qr" as const,
        message:
          "This QR has no live verification credential — ask the player to refresh their attendance pass.",
        format,
        participant: part,
      };
    }
    return {
      ok: true as const,
      reason: "ok" as const,
      format,
      participant: part,
    };
  });

/**
 * Logs a client-side scan event (permission denied, camera unavailable, decode
 * timeout, etc.) into scan_audit_log. The server fn enforces host ownership
 * via the RLS policy on the table.
 */
export const logScanAttempt = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (d: {
      session_id: string;
      reason: string;
      source?: string;
      message?: string;
      payload_excerpt?: string;
    }) =>
      z
        .object({
          session_id: z.string().uuid(),
          reason: z.string().min(1).max(64),
          source: z.enum(["camera", "manual", "bulk"]).optional(),
          message: z.string().max(500).optional(),
          payload_excerpt: z.string().max(120).optional(),
        })
        .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    await writeAudit(supabase, {
      session_id: data.session_id,
      scanner_id: userId,
      reason: data.reason,
      source: data.source ?? "camera",
      payload_excerpt: data.payload_excerpt ?? null,
      message: data.message ?? null,
    });
    return { ok: true };
  });

/**
 * Bulk check-in. Hosts can paste many QR payloads or UUIDs at once. Each
 * payload runs through the same engine as the single-scan endpoint and gets
 * its own audit row + per-item result.
 */
export const scanAttendanceBulk = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { session_id: string; payloads: string[] }) =>
    z
      .object({
        session_id: z.string().uuid(),
        payloads: z.array(z.string().min(8).max(500)).min(1).max(200),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const seen = new Set<string>();
    const items: Array<{
      payload: string;
      reason: string;
      ok: boolean;
      already: boolean;
      name: string | null;
      message: string | null;
    }> = [];

    for (const raw of data.payloads) {
      const payload = raw.trim();
      if (!payload || seen.has(payload)) continue;
      seen.add(payload);
      const result = await runScan(supabase, userId, data.session_id, payload);
      await writeAudit(supabase, {
        session_id: data.session_id,
        scanner_id: userId,
        reason: result.reason,
        source: "bulk",
        participant_id: result.participant_id ?? null,
        payload_excerpt: payload,
        message: result.message ?? null,
      });
      items.push({
        payload,
        reason: result.reason,
        ok: !!result.ok,
        already: !!result.already,
        name:
          result.participant?.profiles?.display_name ??
          result.participant?.profiles?.username ??
          null,
        message: result.message ?? null,
      });
    }

    const ok = items.filter((i) => i.ok && !i.already).length;
    const already = items.filter((i) => i.already).length;
    const failed = items.filter((i) => !i.ok).length;
    return { items, ok, already, failed };
  });

/**
 * Host-only attendance list for the session detail page.
 */
export const listAttendance = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { session_id: string }) =>
    z.object({ session_id: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const sess = await readSessionForAuthz(data.session_id, "host_id, capacity");
    if (!sess || sess.host_id !== userId) throw new Error("Not the host");

    // reference_id deliberately NOT selected (T041 / D10-F5): revoked from
    // authenticated and no consumer of this list reads it.
    const { data: parts } = await supabase
      .from("session_participants")
      .select("id, user_id, status, attended_at, joined_at")
      .eq("session_id", data.session_id);

    const list = parts ?? [];
    const ids = Array.from(new Set(list.map((p: any) => p.user_id).filter(Boolean)));
    const profileMap = ids.length
      ? await fetchProfilesByIds(supabase, ids as string[])
      : new Map<string, any>();

    const hydrated = list.map((p: any) => ({
      ...p,
      profiles: profileMap.get(p.user_id) ?? null,
    }));
    const attended = hydrated
      .filter((p: any) => p.status === "attended")
      .sort(
        (a: any, b: any) =>
          new Date(b.attended_at ?? 0).getTime() - new Date(a.attended_at ?? 0).getTime(),
      );
    const rosterCount = hydrated.filter((p: any) => isOccupiedSeatStatus(p.status)).length;
    return {
      attended,
      attended_count: attended.length,
      roster_count: rosterCount,
      capacity: sess.capacity ?? null,
    };
  });

/**
 * Host-only CSV export of attendance.
 */
export const exportAttendanceCsv = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { session_id: string }) =>
    z.object({ session_id: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const sess = await readSessionForAuthz(data.session_id, "host_id, title, start_at");
    if (!sess || sess.host_id !== userId) throw new Error("Not the host");

    // The booking reference is the FIRST CSV column — the host reconciles
    // attendance against payment references. It is revoked from authenticated
    // on the base table, so this host-only export reads it through the
    // host-scoped view (T041 / D10-F5).
    const { data: parts } = await supabase
      .from("session_participants_host")
      .select("user_id, status, attended_at, reference_id, joined_at")
      .eq("session_id", data.session_id)
      .eq("status", "attended");

    const list = parts ?? [];
    const ids = Array.from(new Set(list.map((p: any) => p.user_id).filter(Boolean)));
    const profileMap = ids.length
      ? await fetchProfilesByIds(supabase, ids as string[])
      : new Map<string, any>();

    const esc = (v: any) => {
      if (v === null || v === undefined) return "";
      let s = String(v);
      if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
      return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const header = [
      "reference_id",
      "display_name",
      "username",
      "user_id",
      "attended_at_iso",
      "joined_at_iso",
      "status",
    ];
    const rows = list
      .sort(
        (a: any, b: any) =>
          new Date(b.attended_at ?? 0).getTime() - new Date(a.attended_at ?? 0).getTime(),
      )
      .map((p: any) => {
        const prof = profileMap.get(p.user_id) ?? {};
        return [
          p.reference_id ?? "",
          prof.display_name ?? "",
          prof.username ?? "",
          p.user_id ?? "",
          p.attended_at ?? "",
          p.joined_at ?? "",
          p.status ?? "",
        ]
          .map(esc)
          .join(",");
      });
    const csv = [header.join(","), ...rows].join("\n");

    const safeTitle = (sess.title ?? "session")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)+/g, "")
      .slice(0, 40);
    const stamp = new Date().toISOString().slice(0, 10);
    return {
      csv,
      filename: `attendance-${safeTitle}-${stamp}.csv`,
      count: list.length,
    };
  });

/**
 * Host/staff scan audit feed for the session detail page.
 */
export const listScanAudit = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { session_id: string; limit?: number }) =>
    z
      .object({
        session_id: z.string().uuid(),
        limit: z.number().int().min(1).max(200).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase } = context as any;
    const limit = data.limit ?? 50;
    const { data: rows, error } = await supabase
      .from("scan_audit_log")
      .select(
        "id, created_at, reason, source, participant_id, scanner_id, payload_excerpt, message",
      )
      .eq("session_id", data.session_id)
      .order("created_at", { ascending: false })
      .limit(limit);
    if (error) throw new Error(error.message);

    const ids = Array.from(
      new Set((rows ?? []).flatMap((r: any) => [r.scanner_id, r.participant_id]).filter(Boolean)),
    );
    // participant_id is session_participants.id, not user_id — skip name
    // hydration for those; just hydrate scanner_id.
    const scannerIds = Array.from(
      new Set((rows ?? []).map((r: any) => r.scanner_id).filter(Boolean)),
    );
    const profileMap = scannerIds.length
      ? await fetchProfilesByIds(supabase, scannerIds as string[])
      : new Map<string, any>();
    const items = (rows ?? []).map((r: any) => ({
      ...r,
      scanner: profileMap.get(r.scanner_id) ?? null,
    }));
    return { items, total: items.length, hydrated_ids: ids.length };
  });

// ═══════════════════════════════════════════════════════════════════════════
// 015 T051/T052 — proof-of-presence RPC wrappers.
//
// Every wrapper is a thin pass-through to the migration's RPC and maps error
// codes to safe copy (never raw DB text). The heavy lifting stays in SQL.
// ═══════════════════════════════════════════════════════════════════════════

/** Player pass → record one presence ping (distance/accuracy only). */
export const postAttendancePresence = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (d: {
      session_id: string;
      flex_match_id?: string | null;
      lat: number;
      lng: number;
      accuracy_m?: number | null;
      platform?: string;
      device_id?: string | null;
    }) =>
      z
        .object({
          session_id: z.string().uuid(),
          flex_match_id: z.string().uuid().nullable().optional(),
          lat: z.number(),
          lng: z.number(),
          accuracy_m: z.number().nullable().optional(),
          platform: z.string().max(32).optional(),
          device_id: z.string().max(128).nullable().optional(),
        })
        .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase } = context as any;
    return postAttendancePresenceCore(supabase, data);
  });

/** Scanner → consume a rotating challenge, optionally with scanner geo. */
export const consumeAttendanceChallenge = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (d: {
      challenge_id: string;
      nonce: string;
      mode: "host_scan" | "self";
      scanner_geo?: { lat: number; lng: number } | null;
    }) =>
      z
        .object({
          challenge_id: z.string().uuid(),
          nonce: z.string().min(32),
          mode: z.enum(["host_scan", "self"]),
          scanner_geo: z.object({ lat: z.number(), lng: z.number() }).nullable().optional(),
        })
        .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase } = context as any;
    return consumeAttendanceChallengeCore(supabase, data);
  });

/** Host/co-host → the 6-character rotating backup code. */
export const getSessionCheckinCode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { session_id: string }) =>
    z.object({ session_id: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase } = context as any;
    return getSessionCheckinCodeCore(supabase, data);
  });

/**
 * Host/co-host → check a player in by typing the 6-character check-in code
 * from the player's pass (FR-G08). Two-step: confirm=false previews the
 * player (name/avatar, no writes); confirm=true consumes the code.
 */
export const hostCheckInWithPlayerCode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (d: { session_id: string; code: string; confirm?: boolean }) =>
      z
        .object({
          session_id: z.string().uuid(),
          code: z.string().trim().min(4).max(12),
          confirm: z.boolean().optional(),
        })
        .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase } = context as any;
    return hostCheckInWithPlayerCodeCore(supabase, data);
  });

/** Host/co-host → undo their own host-code check-in (15-minute window). */
export const hostUndoPlayerCodeCheckin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { participant_id: string }) =>
    z.object({ participant_id: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase } = context as any;
    return hostUndoPlayerCodeCheckinCore(supabase, data);
  });

/** Player → submit the host's 6-character code (accessible fallback). */
export const checkinWithRotatingCode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (d: { session_id: string; code: string; geo?: { lat: number; lng: number } | null }) =>
      z
        .object({
          session_id: z.string().uuid(),
          code: z.string().trim().min(4).max(12),
          geo: z.object({ lat: z.number(), lng: z.number() }).nullable().optional(),
        })
        .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase } = context as any;
    return checkinWithRotatingCodeCore(supabase, data);
  });

/** Host/co-host (admin when anomaly-flagged) → confirm or deny a review. */
export const resolveAttendanceReview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (d: { proof_id: string; approve: boolean; note?: string | null }) =>
      z
        .object({
          proof_id: z.string().uuid(),
          approve: z.boolean(),
          note: z.string().max(280).nullable().optional(),
        })
        .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase } = context as any;
    return resolveAttendanceReviewCore(supabase, data);
  });

/** Host console → the session's `review` proofs awaiting a decision. */
export const listAttendanceReviews = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { session_id: string }) =>
    z.object({ session_id: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const sess = await readSessionForAuthz(data.session_id, "id, host_id");
    if (!sess || !(await isAuthorizedScanner(sess, userId, supabase))) {
      throw new Error("Only the host can review attendance.");
    }
    const { data: rows, error } = await supabase
      .from("attendance_proofs")
      .select(
        "id, user_id, kind, decision, confidence, reasons, signals, geo_result, distance_m, pair_distance_m, created_at",
      )
      .eq("session_id", data.session_id)
      .eq("decision", "review")
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) throw new Error("Unable to load the review queue.");
    const list = rows ?? [];
    const ids = Array.from(new Set(list.map((r: any) => r.user_id).filter(Boolean)));
    const profileMap = ids.length
      ? await fetchProfilesByIds(supabase, ids as string[])
      : new Map<string, any>();
    return {
      items: list.map((r: any) => ({
        ...r,
        anomaly: isAnomalyFlagged(r),
        player: profileMap.get(r.user_id) ?? null,
      })),
    };
  });

