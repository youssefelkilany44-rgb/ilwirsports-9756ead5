import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { coHostCan } from "@/lib/sessions/co-host-authority";
import { fetchProfilesByIds } from "@/lib/profile-cache.server";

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
  const { data, error } = await supabase
    .from("session_co_hosts")
    .select("user_id")
    .eq("session_id", session.id)
    .eq("user_id", userId)
    .is("revoked_at", null)
    .maybeSingle();
  if (error) return false;
  return !!data;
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
    const { data: prof } = await supabase
      .from("profiles")
      .select("is_verified")
      .eq("id", hostId)
      .maybeSingle();
    if (prof?.is_verified) return;

    const { count } = await supabase
      .from("session_participants")
      .select("id", { count: "exact", head: true })
      .eq("session_id", sessionId)
      .eq("status", "attended")
      .neq("user_id", hostId);
    if ((count ?? 0) < 3) return;

    const { error: upErr } = await supabase
      .from("profiles")
      .update({
        is_verified: true,
        verified_trigger: "host_confirm",
        verification_celebrated_at: null,
      })
      .eq("id", hostId)
      .eq("is_verified", false);
    if (upErr) return;

    await supabase.from("notifications").insert({
      user_id: hostId,
      type: "verification_earned",
      title: "You're Verified ✓",
      body: "Hosting a real session earned your ILWIR blue tick.",
      link: "/profile",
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
    | "unknown";
  message?: string;
  participant?: any;
  participant_id?: string | null;
};

/**
 * Pure scan engine — returns a typed result instead of throwing. Used by both
 * the single-scan and bulk endpoints so behaviour stays in lock-step.
 */
async function runScan(
  supabase: any,
  userId: string,
  sessionId: string,
  payload: string,
): Promise<ScanRunResult> {
  const m = payload.match(/ilwir:\/\/attend\/([0-9a-f-]{36})\/([0-9a-f-]{36})(?:\?[^\s]*)?/i);
  let scannedSessionId: string;
  let participantId: string;
  if (m) {
    scannedSessionId = m[1];
    participantId = m[2];
  } else if (/^[0-9a-f-]{36}$/i.test(payload)) {
    scannedSessionId = sessionId;
    participantId = payload;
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
    "id, host_id, title, start_at, end_at, status, qr_token",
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

  const { data: rawPart } = await supabase
    .from("session_participants")
    .select("id, user_id, status, attended_at, reference_id")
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

  // TRUST BOUNDARY (migration 20260914210000): `attended_at` is the canonical
  // QR-verified stamp and is no longer writable by a raw PATCH — not even by
  // the host. The stamp must come from the authorized, token-checked
  // SECURITY DEFINER operation. We pass the session's qr_token as the
  // possession proof; the RPC re-verifies host authority itself.
  const { error } = await supabase.rpc("stamp_verified_attendance_by_host", {
    _session_id: sessionId,
    _participant_id: participantId,
    _token: sess.qr_token,
  });
  if (error) {
    // idempotent race: someone else already stamped this row
    if (/already|changed.*false/i.test(error.message)) {
      return {
        ok: true,
        already: true,
        reason: "already",
        participant: part,
        participant_id: participantId,
      };
    }
    return {
      ok: false,
      reason: "unknown",
      message: error.message,
      participant: part,
      participant_id: participantId,
    };
  }

  // Best-effort host auto-verify after a successful attendance flip.
  await tryHostAutoVerify(supabase, sessionId, sess.host_id);

  return {
    ok: true,
    already: false,
    reason: "ok",
    participant: part,
    participant_id: participantId,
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
      .select("id, status")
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

    // Short-lived rotating credential — TTL keeps the QR fresh and lets the
    // client display a live countdown / scan-readiness indicator.
    const ttlSec = 60;
    const issuedAt = Date.now();
    const expiresAt = issuedAt + ttlSec * 1000;
    const nonce = Math.random().toString(36).slice(2, 10);
    return {
      unlocked,
      reason,
      participant_id: part.id,
      payload: unlocked
        ? `ilwir://attend/${data.session_id}/${part.id}?t=${issuedAt}&n=${nonce}`
        : null,
      attended: part.status === "attended",
      issued_at: issuedAt,
      expires_at: expiresAt,
      ttl_sec: ttlSec,
      nonce,
    };
  });

/**
 * Host scans a QR payload, verifies session ownership, marks the participant
 * as attended. Returns participant info for celebration. Every outcome is
 * recorded in scan_audit_log for hosts and admins to inspect later.
 */
export const scanAttendance = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { session_id: string; payload: string; source?: string }) =>
    z
      .object({
        session_id: z.string().uuid(),
        payload: z.string().min(8).max(500),
        source: z.enum(["camera", "manual", "bulk"]).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const result = await runScan(supabase, userId, data.session_id, data.payload);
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
      /ilwir:\/\/attend\/([0-9a-f-]{36})\/([0-9a-f-]{36})(?:\?[^\s]*)?/i,
    );
    let scannedSessionId: string;
    let participantId: string;
    let format: "url" | "uuid";
    if (m) {
      scannedSessionId = m[1];
      participantId = m[2];
      format = "url";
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

    const { data: parts } = await supabase
      .from("session_participants")
      .select("id, user_id, status, attended_at, reference_id, joined_at")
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

    const { data: parts } = await supabase
      .from("session_participants")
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
      const s = String(v);
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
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
