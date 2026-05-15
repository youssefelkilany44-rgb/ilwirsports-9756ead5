import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { fetchProfilesByIds } from "@/lib/profile-cache.server";

async function attachProfile(supabase: any, part: any) {
  if (!part?.user_id) return part;
  const map = await fetchProfilesByIds(supabase, [part.user_id]);
  return { ...part, profiles: map.get(part.user_id) ?? null };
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
  const m = payload.match(
    /ilwir:\/\/attend\/([0-9a-f-]{36})\/([0-9a-f-]{36})(?:\?[^\s]*)?/i,
  );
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

  const { data: sess } = await supabase
    .from("sessions")
    .select("host_id, title, start_at, end_at, status")
    .eq("id", sessionId)
    .single();
  if (!sess || sess.host_id !== userId) {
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

  const { error } = await supabase
    .from("session_participants")
    .update({ status: "attended", attended_at: new Date().toISOString() })
    .eq("id", participantId);
  if (error) {
    return {
      ok: false,
      reason: "unknown",
      message: error.message,
      participant: part,
      participant_id: participantId,
    };
  }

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
    const { data: sess } = await supabase
      .from("sessions")
      .select("id, fee_cents, host_id, start_at, end_at")
      .eq("id", data.session_id)
      .single();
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

    // Waitlisted / cancelled / no-show participants must never receive an
    // unlocked QR payload — only confirmed joiners (or already-attended) do.
    if (part.status !== "joined" && part.status !== "attended") {
      return {
        unlocked: false,
        reason: "waitlist" as const,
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
    let unlocked = !!unlockedRpc;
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
 * as attended. Returns participant info for celebration.
 */
export const scanAttendance = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { session_id: string; payload: string }) =>
    z
      .object({
        session_id: z.string().uuid(),
        payload: z.string().min(8).max(500),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    // Parse `ilwir://attend/{sessionId}/{participantId}` or just participantId
    const m = data.payload.match(
      /ilwir:\/\/attend\/([0-9a-f-]{36})\/([0-9a-f-]{36})(?:\?[^\s]*)?/i,
    );
    let scannedSessionId: string;
    let participantId: string;
    if (m) {
      scannedSessionId = m[1];
      participantId = m[2];
    } else if (/^[0-9a-f-]{36}$/i.test(data.payload)) {
      scannedSessionId = data.session_id;
      participantId = data.payload;
    } else {
      throw new Error("Invalid QR code");
    }
    if (scannedSessionId !== data.session_id) {
      throw new Error("This QR is for a different session");
    }

    // Verify host + session lifecycle. Cancelled/completed sessions or sessions
    // whose end_at has elapsed must never accept new attendance scans.
    const { data: sess } = await supabase
      .from("sessions")
      .select("host_id, title, start_at, end_at, status")
      .eq("id", data.session_id)
      .single();
    if (!sess || sess.host_id !== userId) throw new Error("Not the host");
    if (sess.status === "cancelled") throw new Error("Session cancelled");
    if (
      sess.status === "completed" ||
      (sess.end_at && new Date(sess.end_at).getTime() < Date.now())
    ) {
      throw new Error("Session ended");
    }

    // Find participant — profile is hydrated separately via the cache helper
    // so we don't depend on a PostgREST FK relationship.
    const { data: rawPart } = await supabase
      .from("session_participants")
      .select("id, user_id, status")
      .eq("id", participantId)
      .eq("session_id", data.session_id)
      .maybeSingle();
    if (!rawPart) throw new Error("Participant not found in this session");
    const part = await attachProfile(supabase, rawPart);
    if (part.status === "attended") {
      return { ok: true, already: true, participant: part };
    }

    // Unified guardrail — same predicate that gates session chat. Catches
    // waitlist, pending payments, and "no payment row" in one place so QR
    // scanning and chat posting can never disagree.
    const { data: unlocked } = await supabase.rpc("is_session_unlocked", {
      _session_id: data.session_id,
      _user_id: part.user_id,
    });
    if (!unlocked) {
      throw new Error("Participant is not unlocked for this session yet");
    }

    const { error } = await supabase
      .from("session_participants")
      .update({ status: "attended" })
      .eq("id", participantId);
    if (error) throw new Error(error.message);

    return { ok: true, already: false, participant: part };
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

    const { data: sess } = await supabase
      .from("sessions")
      .select("host_id, status, end_at")
      .eq("id", data.session_id)
      .single();
    if (!sess || sess.host_id !== userId) {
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
        message:
          "Player still pending payment or waitlist approval.",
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
