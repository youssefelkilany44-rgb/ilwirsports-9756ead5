/**
 * ILWIR AI Confirm Calls — Bland integration.
 *
 * Final escalation rung. When a player ignores every free nudge we place a
 * short warm AI voice call (Bland) to confirm them. Calls are placed by:
 *  - the host (manually, via "Call now"), or
 *  - the T-30m branch of the session-reminders cron.
 *
 * Strict cost guardrails:
 *  - MAX_TRIES_PER_PLAYER = 3
 *  - MAX_CALLS_PER_SESSION = 8
 * Calls are never placed to confirmed/en-route players, players without a
 * phone, or players who set profiles.allow_ai_calls = false.
 *
 * BLAND_API_KEY is read inside handlers only — never client.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { hasPerk, type MembershipTier } from "@/lib/membership-perks";
import { resolveActiveMembershipTier } from "@/lib/membership.functions";
import { normalizeToE164, describeNormalizeError } from "@/lib/phone-e164";

export const MAX_TRIES_PER_PLAYER = 3;
export const MAX_CALLS_PER_SESSION = 8;

const BLAND_BASE = "https://api.bland.ai/v1/calls";

const DEFAULT_SCRIPT =
  'You are ILWIR\'s friendly assistant. Start with "Assalamu alaikum {playerName}". Ask warmly: "Are you playing {sport} at {time} tonight at {venue}? Say yes, no, or running late." Wait for their answer, then say: "Come 5 minutes early — no ego, just ILWIR." Respond in the language you are spoken to (English or Malay — code-switch naturally). Keep the whole call under 45 seconds.';

export type AiCallConfig = {
  voice: string;
  script_template: string;
  marketing_line: string;
  marketing_enabled: boolean;
};

const DEFAULT_CONFIG: AiCallConfig = {
  voice: "maya",
  script_template: DEFAULT_SCRIPT,
  marketing_line: "",
  marketing_enabled: false,
};

async function loadAiCallConfig(): Promise<AiCallConfig> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await supabaseAdmin
      .from("ai_call_config")
      .select("voice, script_template, marketing_line, marketing_enabled")
      .eq("id", "default")
      .maybeSingle();
    if (!data) return DEFAULT_CONFIG;
    return {
      voice: (data as any).voice || DEFAULT_CONFIG.voice,
      script_template: (data as any).script_template || DEFAULT_CONFIG.script_template,
      marketing_line: (data as any).marketing_line || "",
      marketing_enabled: !!(data as any).marketing_enabled,
    };
  } catch {
    return DEFAULT_CONFIG;
  }
}

function renderTemplate(
  template: string,
  vars: { playerName: string; sport: string; time: string; venue: string },
): string {
  return template
    .replaceAll("{playerName}", vars.playerName)
    .replaceAll("{sport}", vars.sport)
    .replaceAll("{time}", vars.time)
    .replaceAll("{venue}", vars.venue);
}

function buildTask(args: {
  playerName: string;
  sport: string;
  time: string;
  venue: string;
  config: AiCallConfig;
}) {
  const base = renderTemplate(args.config.script_template || DEFAULT_SCRIPT, args);
  if (args.config.marketing_enabled && args.config.marketing_line.trim()) {
    return `${base} After they confirm, add one short line: "${args.config.marketing_line.trim()}"`;
  }
  return base;
}

async function callBland(args: {
  apiKey: string;
  phone: string;
  task: string;
  webhookUrl: string;
  voice: string;
  metadata: Record<string, string>;
}): Promise<{ ok: boolean; call_id: string | null; error?: string }> {
  try {
    const res = await fetch(BLAND_BASE, {
      method: "POST",
      headers: {
        Authorization: args.apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        phone_number: args.phone,
        task: args.task,
        language: "fluent",
        voice: args.voice || "maya",
        max_duration: 2,
        webhook: args.webhookUrl,
        metadata: args.metadata,
        analysis_schema: {
          answer: "string (one of: yes, no, late)",
          summary: "string (one short sentence summarising what the player said)",
        },
      }),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      return { ok: false, call_id: null, error: `bland ${res.status}: ${text.slice(0, 200)}` };
    }
    const json = (await res.json()) as { call_id?: string; status?: string };
    return { ok: true, call_id: json.call_id ?? null };
  } catch (e) {
    return { ok: false, call_id: null, error: (e as Error).message };
  }
}

async function tierFor(supabase: any, userId: string): Promise<MembershipTier> {
  const result = await resolveActiveMembershipTier(supabase, userId);
  if (!result.ok) {
    throw new Error(
      `MEMBERSHIP_RESOLUTION_FAILED: AI call access cannot be verified (${result.reason})`,
    );
  }
  return result.tier;
}

/**
 * Place one AI confirm call. Authorised: session host OR scorekeeper.
 * Cron path uses `placeConfirmCallAdmin` (no auth gate, but only fires
 * from inside the trusted reminder hook).
 */
export const placeConfirmCall = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({
        session_id: z.string().uuid(),
        user_id: z.string().uuid(),
        try_number: z.number().int().min(1).max(MAX_TRIES_PER_PLAYER).default(1),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId: callerId } = context;
    const { data: session } = await supabase
      .from("sessions")
      .select("id, host_id, title, start_at, sport_id, venue_name, ai_calls_enabled")
      .eq("id", data.session_id)
      .maybeSingle();
    if (!session) throw new Error("Session not found");

    const isHost = (session as any).host_id === callerId;
    let isScorekeeper = false;
    if (!isHost) {
      const { data: sk } = await supabase
        .from("session_scorekeepers")
        .select("user_id")
        .eq("session_id", data.session_id)
        .eq("user_id", callerId)
        .maybeSingle();
      isScorekeeper = !!sk;
    }
    if (!isHost && !isScorekeeper) throw new Error("Forbidden");
    const hostId = (session as any).host_id as string | null;
    if (!hostId) throw new Error("Session host unavailable");

    // Target must be on this session's roster.
    const { data: rosterRow } = await supabase
      .from("session_participants")
      .select("user_id")
      .eq("session_id", data.session_id)
      .eq("user_id", data.user_id)
      .in("status", ["joined", "waitlist", "attended"])
      .maybeSingle();
    if (!rosterRow) throw new Error("Player is not on this session");

    // Perk / trial gate.
    const tierClient = isHost
      ? supabase
      : (await import("@/integrations/supabase/client.server")).supabaseAdmin;
    const hostTier = await tierFor(tierClient, hostId);
    if (!hasPerk(hostTier, "calls.aiConfirm")) {
      // free trial check (server-authoritative, RLS-independent)
      const { supabaseAdmin: sbAdmin } = await import("@/integrations/supabase/client.server");
      const { data: hostProf, error: hostProfErr } = await sbAdmin
        .from("profiles")
        .select("ai_call_trial_session_id")
        .eq("id", hostId)
        .maybeSingle();
      if (hostProfErr) throw hostProfErr;
      const trialSession = (hostProf as any)?.ai_call_trial_session_id ?? null;
      if (trialSession && trialSession !== data.session_id) {
        throw new Error("AI Confirm Calls require Pro+. Your free trial was already used.");
      }
      if (!trialSession) {
        // claim trial on this session
        await sbAdmin
          .from("profiles")
          .update({ ai_call_trial_session_id: data.session_id })
          .eq("id", hostId);
      }
    }

    return runPlaceConfirmCall(data.session_id, data.user_id, data.try_number);
  });

/**
 * Internal — caller-trust assumed (cron + placeConfirmCall already gated).
 */
export async function runPlaceConfirmCall(
  session_id: string,
  user_id: string,
  try_number: number,
): Promise<{
  ok: boolean;
  attempt_id?: string;
  bland_call_id?: string | null;
  skipped?:
    | "no_phone"
    | "bad_phone"
    | "opted_out"
    | "already_confirmed"
    | "cap_player"
    | "cap_session"
    | "no_api_key"
    | "failed";
  reason?: string;
}> {
  const apiKey = process.env.BLAND_API_KEY;
  if (!apiKey) return { ok: false, skipped: "no_api_key" };

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  // Per-player cap
  if (try_number > MAX_TRIES_PER_PLAYER) {
    return { ok: false, skipped: "cap_player" };
  }
  const { count: existingTries } = await supabaseAdmin
    .from("session_call_attempts")
    .select("id", { count: "exact", head: true })
    .eq("session_id", session_id)
    .eq("user_id", user_id);
  if ((existingTries ?? 0) >= MAX_TRIES_PER_PLAYER) {
    return { ok: false, skipped: "cap_player" };
  }

  // Per-session cap (distinct players is fine; we count rows ≤ cap)
  const { count: sessionTotal } = await supabaseAdmin
    .from("session_call_attempts")
    .select("id", { count: "exact", head: true })
    .eq("session_id", session_id);
  if ((sessionTotal ?? 0) >= MAX_CALLS_PER_SESSION) {
    return { ok: false, skipped: "cap_session" };
  }

  // Don't call confirmed/en-route players.
  const { data: part } = await supabaseAdmin
    .from("session_participants")
    .select("rsvp_status, reconfirmed_at")
    .eq("session_id", session_id)
    .eq("user_id", user_id)
    .maybeSingle();
  if (
    part &&
    (part as any).rsvp_status &&
    ((part as any).rsvp_status === "in" || (part as any).rsvp_status === "late") &&
    (part as any).reconfirmed_at
  ) {
    return { ok: false, skipped: "already_confirmed" };
  }

  // Phone + consent
  const { data: prof } = await supabaseAdmin
    .from("profiles")
    .select("display_name, phone, allow_ai_calls")
    .eq("id", user_id)
    .maybeSingle();
  if (!prof) return { ok: false, skipped: "no_phone" };
  const profAny = prof as any;
  if (!profAny.phone) return { ok: false, skipped: "no_phone" };
  if (profAny.allow_ai_calls === false) return { ok: false, skipped: "opted_out" };

  const normalized = normalizeToE164(profAny.phone);
  if (!normalized.ok) {
    return { ok: false, skipped: "bad_phone", reason: describeNormalizeError(normalized) };
  }
  const e164Phone = normalized.e164;

  // Session context
  const { data: session } = await supabaseAdmin
    .from("sessions")
    .select("title, start_at, sport_id, venue_name")
    .eq("id", session_id)
    .maybeSingle();
  const sessAny = (session ?? {}) as any;
  let sportName = "your match";
  if (sessAny.sport_id) {
    const { data: sp } = await supabaseAdmin
      .from("sports")
      .select("name")
      .eq("id", sessAny.sport_id)
      .maybeSingle();
    if (sp && (sp as any).name) sportName = (sp as any).name;
  }
  const startAt = sessAny.start_at ? new Date(sessAny.start_at) : new Date();
  const timeStr = startAt.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

  // Atomically claim a call slot: the RPC re-checks both caps under a
  // per-session advisory lock and inserts the 'calling' row only if within cap.
  // This closes the count-then-insert race between the host "Call now" path and
  // the cron (the early checks above are a fast pre-filter; THIS is the
  // authoritative, concurrency-safe gate that actually reserves the slot).
  const { data: claim, error: claimErr } = await supabaseAdmin.rpc(
    "claim_ai_call_slot" as never,
    {
      _session_id: session_id,
      _user_id: user_id,
      _try_number: try_number,
      _max_tries: MAX_TRIES_PER_PLAYER,
      _max_session: MAX_CALLS_PER_SESSION,
    } as never,
  );
  if (claimErr) return { ok: false, skipped: "failed", reason: claimErr.message };
  const claimObj = claim as { attempt_id?: string; skipped?: string } | null;
  if (!claimObj?.attempt_id) {
    return {
      ok: false,
      skipped: claimObj?.skipped === "cap_session" ? "cap_session" : "cap_player",
    };
  }
  const attemptId = claimObj.attempt_id;

  // Pre-call push (foreign-number answer-rate booster) — best-effort.
  try {
    const { enqueueNotification } = await import("@/lib/notify.server");
    await enqueueNotification({
      userId: user_id,
      category: "session_reminder",
      type: "ai_call_incoming",
      title: `📞 ILWIR is calling now`,
      body: `Quick call to confirm your ${timeStr} match. Pick up — under 30 seconds.`,
      link: `/sessions/${session_id}`,
      dedupKey: `ai-call-incoming:${session_id}:${user_id}:${try_number}`,
      priority: 9,
      metadata: { session_id, ai_call_try: try_number },
    });
  } catch {
    /* best-effort */
  }

  const origin = process.env.SITE_URL ?? "https://ilwirsports.app";
  const config = await loadAiCallConfig();
  const task = buildTask({
    playerName: profAny.display_name ?? "brother",
    sport: sportName,
    time: timeStr,
    venue: sessAny.venue_name ?? "your venue",
    config,
  });

  const res = await callBland({
    apiKey,
    phone: e164Phone,
    task,
    voice: config.voice,
    webhookUrl: `${origin}/api/public/hooks/bland-call`,
    metadata: { attempt_id: attemptId, session_id, user_id, try_number: String(try_number) },
  });

  // Best-effort audit. Actor = session host.
  try {
    const { logAiCallAudit } = await import("@/lib/ai-call-audit.server");
    const { data: hostRow } = await supabaseAdmin
      .from("sessions")
      .select("host_id")
      .eq("id", session_id)
      .maybeSingle();
    const hostId = (hostRow as any)?.host_id ?? user_id;
    await logAiCallAudit({
      actorId: hostId,
      sessionId: session_id,
      action: res.ok ? "ai_call.placed" : "ai_call.skipped",
      resourceId: attemptId,
      metadata: {
        user_id,
        try_number,
        bland_call_id: res.call_id ?? null,
        error: res.ok ? null : (res.error ?? null),
        phone_masked: e164Phone.replace(/.(?=.{4})/g, "•"),
      },
    });
  } catch {
    /* best-effort */
  }

  if (!res.ok) {
    await supabaseAdmin
      .from("session_call_attempts")
      .update({ status: "failed", summary: res.error ?? null })
      .eq("id", attemptId);
    return { ok: false, attempt_id: attemptId, skipped: "failed", reason: res.error };
  }
  if (res.call_id) {
    await supabaseAdmin
      .from("session_call_attempts")
      .update({ bland_call_id: res.call_id })
      .eq("id", attemptId);
  }
  return { ok: true, attempt_id: attemptId, bland_call_id: res.call_id };
}

/**
 * Host-facing report: latest attempt per player + counts.
 */
export const getCallReport = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ session_id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: session } = await supabase
      .from("sessions")
      .select("host_id")
      .eq("id", data.session_id)
      .maybeSingle();
    if (!session) throw new Error("Session not found");
    if ((session as any).host_id !== userId) {
      const { data: sk } = await supabase
        .from("session_scorekeepers")
        .select("user_id")
        .eq("session_id", data.session_id)
        .eq("user_id", userId)
        .maybeSingle();
      if (!sk) throw new Error("Forbidden");
    }

    const { data: rows } = await supabase
      .from("session_call_attempts")
      .select(
        "id, user_id, status, try_number, answer, summary, bland_call_id, created_at, updated_at",
      )
      .eq("session_id", data.session_id)
      .order("created_at", { ascending: false })
      .limit(200);

    // latest per user_id + retries used per user.
    const latest = new Map<string, any>();
    const triesByUser = new Map<string, number>();
    for (const r of rows ?? []) {
      const uid = (r as any).user_id;
      if (!latest.has(uid)) latest.set(uid, r);
      triesByUser.set(uid, (triesByUser.get(uid) ?? 0) + 1);
    }
    const userIds = Array.from(latest.keys());
    const names = new Map<string, string>();
    if (userIds.length) {
      const { data: profs } = await supabase
        .from("profiles")
        .select("id, display_name")
        .in("id", userIds);
      for (const p of profs ?? []) names.set((p as any).id, (p as any).display_name ?? "Player");
    }
    const players = userIds.map((uid) => {
      const a = latest.get(uid);
      const tries_used = triesByUser.get(uid) ?? 0;
      const status = a.status as string;
      const retry_scheduled = status === "no_answer" && tries_used < MAX_TRIES_PER_PLAYER;
      const skip_reason = status === "failed" ? ((a.summary as string | null) ?? "failed") : null;
      return {
        user_id: uid,
        display_name: names.get(uid) ?? "Player",
        latest_status: status,
        try_number: a.try_number as number,
        tries_used,
        tries_remaining: Math.max(0, MAX_TRIES_PER_PLAYER - tries_used),
        retry_scheduled,
        skip_reason,
        bland_call_id: (a.bland_call_id as string | null) ?? null,
        answer: (a.answer as string | null) ?? null,
        summary: (a.summary as string | null) ?? null,
        updated_at: a.updated_at as string,
      };
    });

    // Allowance — session cap remaining + per-player cap + tier/trial info.
    const sessionTotal = rows?.length ?? 0;
    const sessionRemaining = Math.max(0, MAX_CALLS_PER_SESSION - sessionTotal);

    const hostId = (session as any).host_id as string | null;
    if (!hostId) throw new Error("Session host unavailable");
    // The session and host/scorekeeper checks above use the caller's client.
    // A scorekeeper gets only the capabilities needed for this session.
    const tierClient = hostId === userId
      ? supabase
      : (await import("@/integrations/supabase/client.server")).supabaseAdmin;
    const hostTier = await tierFor(tierClient, hostId);
    const hasPro = hasPerk(hostTier, "calls.aiConfirm");
    let trialAvailable = false;
    let trialClaimedHere = false;
    if (!hasPro) {
      const { supabaseAdmin: sbAdmin } = await import("@/integrations/supabase/client.server");
      const { data: hostProf, error: hostProfErr } = await sbAdmin
        .from("profiles")
        .select("ai_call_trial_session_id")
        .eq("id", hostId)
        .maybeSingle();
      if (hostProfErr) throw hostProfErr;
      const trial = (hostProf as any)?.ai_call_trial_session_id ?? null;
      trialClaimedHere = trial === data.session_id;
      trialAvailable = !trial || trialClaimedHere;
    }

    return {
      players,
      total_attempts: sessionTotal,
      allowance: {
        tier: hostId === userId ? hostTier : null,
        has_pro: hasPro,
        trial_available: trialAvailable,
        trial_claimed_here: trialClaimedHere,
        session_cap: MAX_CALLS_PER_SESSION,
        session_used: sessionTotal,
        session_remaining: sessionRemaining,
        per_player_cap: MAX_TRIES_PER_PLAYER,
        can_call_now: (hasPro || trialAvailable) && sessionRemaining > 0,
      },
    };
  });

/**
 * Player toggle — allow/deny AI calls.
 */
export const setAllowAiCalls = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ allow: z.boolean() }).parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { error } = await supabase
      .from("profiles")
      .update({ allow_ai_calls: data.allow })
      .eq("id", userId);
    if (error) throw error;
    return { ok: true, allow: data.allow };
  });

/**
 * Host toggle — turn AI Confirm Calls on/off per session.
 * Pro+ gate or one-session trial (matches Arena trial pattern).
 */
export const setSessionAiCallsEnabled = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z.object({ session_id: z.string().uuid(), enabled: z.boolean() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: session } = await supabase
      .from("sessions")
      .select("host_id")
      .eq("id", data.session_id)
      .maybeSingle();
    if (!session) throw new Error("Session not found");
    if ((session as any).host_id !== userId) throw new Error("Forbidden");

    if (data.enabled) {
      const tier = await tierFor(supabase, userId);
      if (!hasPerk(tier, "calls.aiConfirm")) {
        const { supabaseAdmin: sbAdmin } = await import("@/integrations/supabase/client.server");
        const { data: prof, error: profErr } = await sbAdmin
          .from("profiles")
          .select("ai_call_trial_session_id")
          .eq("id", userId)
          .maybeSingle();
        if (profErr) throw profErr;
        const trialUsed = (prof as any)?.ai_call_trial_session_id ?? null;
        if (trialUsed && trialUsed !== data.session_id) {
          throw new Error(
            "AI Confirm Calls require Pro+. Your free trial was already used on another session.",
          );
        }
        if (!trialUsed) {
          await sbAdmin
            .from("profiles")
            .update({ ai_call_trial_session_id: data.session_id })
            .eq("id", userId);
        }
      }
    }

    const { error } = await supabase
      .from("sessions")
      .update({ ai_calls_enabled: data.enabled })
      .eq("id", data.session_id);
    if (error) throw error;
    return { ok: true, enabled: data.enabled };
  });

// ─────────────────────────────────────────────────────────────
// Admin-only: AI Call config + self-test call
// ─────────────────────────────────────────────────────────────

async function assertAdmin(supabase: any, userId: string): Promise<void> {
  const { data: isAdmin } = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
  if (!isAdmin) throw new Error("Forbidden: admin only.");
}

export const getAiCallConfig = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context.supabase, context.userId);
    const cfg = await loadAiCallConfig();
    return cfg;
  });

export const updateAiCallConfig = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({
        voice: z.string().min(1).max(64),
        script_template: z.string().min(20).max(2000),
        marketing_line: z.string().max(140).default(""),
        marketing_enabled: z.boolean().default(false),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("ai_call_config").upsert({
      id: "default",
      voice: data.voice,
      script_template: data.script_template,
      marketing_line: data.marketing_line,
      marketing_enabled: data.marketing_enabled,
      updated_by: context.userId,
    });
    if (error) throw error;
    try {
      const { logAiCallAudit } = await import("@/lib/ai-call-audit.server");
      await logAiCallAudit({
        actorId: context.userId,
        sessionId: null,
        action: "ai_call.config_update",
        resourceId: null,
        metadata: {
          voice: data.voice,
          marketing_enabled: data.marketing_enabled,
          marketing_len: data.marketing_line.length,
        },
      });
    } catch {
      /* best-effort */
    }
    return { ok: true, config: await loadAiCallConfig() };
  });

export const placeAdminTestCall = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({
        phone: z.string().min(4).max(32),
        voice: z.string().min(1).max(64).optional(),
        player_name: z.string().max(64).default("brother"),
        sport: z.string().max(64).default("football"),
        time: z.string().max(32).default("9:00 PM"),
        venue: z.string().max(120).default("your usual pitch"),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const apiKey = process.env.BLAND_API_KEY;
    if (!apiKey) throw new Error("BLAND_API_KEY missing on server.");

    const normalized = normalizeToE164(data.phone);
    if (!normalized.ok) throw new Error(describeNormalizeError(normalized));

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // A paid admin test call must only dial this admin's own verified profile phone.
    // A client-supplied number and admin role alone never establish consent.
    const { data: self, error: profileError } = await supabaseAdmin
      .from("profiles").select("phone,phone_verified_at")
      .eq("id", context.userId).maybeSingle();
    if (profileError || !self?.phone || !self?.phone_verified_at) {
      throw new Error("test_call_requires_verified_admin_phone");
    }
    const trustedPhone = normalizeToE164(self.phone);
    if (!trustedPhone.ok || trustedPhone.e164 !== normalized.e164) {
      throw new Error("test_call_requires_own_verified_phone");
    }
    const config = await loadAiCallConfig();
    const voice = data.voice || config.voice;

    // Per-admin cost cap: 5 test calls / rolling 24h.
    const sinceIso = new Date(Date.now() - 24 * 60 * 60_000).toISOString();
    const { count: recent } = await supabaseAdmin
      .from("admin_test_calls")
      .select("id", { count: "exact", head: true })
      .eq("admin_id", context.userId)
      .gte("created_at", sinceIso);
    if ((recent ?? 0) >= 5) {
      throw new Error("Test-call cap reached (5 / 24h). Wait before another test.");
    }

    const { data: ins, error: insErr } = await supabaseAdmin
      .from("admin_test_calls")
      .insert({
        admin_id: context.userId,
        phone: normalized.e164,
        voice,
        status: "calling",
      })
      .select("id")
      .single();
    if (insErr || !ins) throw new Error(insErr?.message ?? "Couldn't record test call.");
    const testId = (ins as any).id as string;

    const origin = process.env.SITE_URL ?? "https://ilwirsports.app";
    const task = buildTask({
      playerName: data.player_name,
      sport: data.sport,
      time: data.time,
      venue: data.venue,
      config: { ...config, voice },
    });

    const res = await callBland({
      apiKey,
      phone: normalized.e164,
      task,
      voice,
      webhookUrl: `${origin}/api/public/hooks/bland-call`,
      metadata: {
        test_mode: "1",
        admin_test_id: testId,
        session_id: testId, // required by webhook schema; distinguishable via test_mode
        user_id: context.userId,
        try_number: "1",
      },
    });

    if (!res.ok) {
      await supabaseAdmin
        .from("admin_test_calls")
        .update({ status: "failed", error: res.error ?? "bland error" })
        .eq("id", testId);
    } else if (res.call_id) {
      await supabaseAdmin
        .from("admin_test_calls")
        .update({ bland_call_id: res.call_id })
        .eq("id", testId);
    }

    try {
      const { logAiCallAudit } = await import("@/lib/ai-call-audit.server");
      await logAiCallAudit({
        actorId: context.userId,
        sessionId: null,
        action: "ai_call.test",
        resourceId: testId,
        metadata: {
          bland_call_id: res.call_id ?? null,
          voice,
          ok: res.ok,
          error: res.error ?? null,
          phone_masked: normalized.e164.replace(/.(?=.{4})/g, "•"),
        },
      });
    } catch {
      /* best-effort */
    }

    return {
      ok: res.ok,
      test_id: testId,
      bland_call_id: res.call_id ?? null,
      error: res.error ?? null,
    };
  });

export const getAdminTestCall = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ test_id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: row } = await supabaseAdmin
      .from("admin_test_calls")
      .select(
        "id, admin_id, phone, voice, status, answer, summary, transcript, bland_call_id, duration_seconds, error, created_at, updated_at",
      )
      .eq("id", data.test_id)
      .maybeSingle();
    if (!row) throw new Error("Test call not found.");
    return row as any;
  });

/**
 * Read the global `ai_calls` feature flag + confirm the cron branch honors it.
 * The T-30m branch in session-reminders.ts short-circuits when the flag is OFF;
 * this fn returns that plain fact so the admin banner can show it truthfully.
 */
export const getAiCallsFlagStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await supabaseAdmin
      .from("feature_flags")
      .select("enabled, updated_at")
      .eq("key", "ai_calls")
      .maybeSingle();
    const enabled = !!(data as any)?.enabled;
    return {
      enabled,
      updated_at: (data as any)?.updated_at ?? null,
      cron_will_skip: !enabled,
      cron_branch: "session-reminders · T-30m AI Confirm Calls pass",
    };
  });

/**
 * Recent AI call history — merges admin test calls + real session_call_attempts.
 * Newest first, capped at 100 rows total.
 */
export const listRecentAiCalls = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [tests, attempts, cfg] = await Promise.all([
      supabaseAdmin
        .from("admin_test_calls")
        .select(
          "id, admin_id, phone, voice, status, answer, bland_call_id, duration_seconds, error, summary, transcript, created_at",
        )
        .order("created_at", { ascending: false })
        .limit(50),
      supabaseAdmin
        .from("session_call_attempts")
        .select(
          "id, session_id, user_id, try_number, status, answer, bland_call_id, summary, created_at",
        )
        .order("created_at", { ascending: false })
        .limit(50),
      supabaseAdmin
        .from("ai_call_config")
        .select("script_template, voice, marketing_enabled, marketing_line")
        .limit(1)
        .maybeSingle(),
    ]);
    const merged: Array<{
      id: string;
      kind: "test" | "session";
      created_at: string;
      status: string | null;
      answer: string | null;
      bland_call_id: string | null;
      subject: string;
      detail: string;
      raw: Record<string, any>;
    }> = [];
    for (const r of (tests.data ?? []) as any[]) {
      merged.push({
        id: r.id,
        kind: "test",
        created_at: r.created_at,
        status: r.status,
        answer: r.answer,
        bland_call_id: r.bland_call_id,
        subject: `Test · ${r.voice ?? "voice"} · ${r.phone?.replace(/.(?=.{4})/g, "•") ?? ""}`,
        detail: r.error ? `error: ${r.error}` : `duration: ${r.duration_seconds ?? "—"}s`,
        raw: r,
      });
    }
    for (const r of (attempts.data ?? []) as any[]) {
      merged.push({
        id: r.id,
        kind: "session",
        created_at: r.created_at,
        status: r.status,
        answer: r.answer,
        bland_call_id: r.bland_call_id,
        subject: `Session · try ${r.try_number}`,
        detail:
          r.summary ??
          `session: ${String(r.session_id).slice(0, 8)} · user: ${String(r.user_id).slice(0, 8)}`,
        raw: r,
      });
    }
    merged.sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
    return {
      rows: merged.slice(0, 100),
      script_template: (cfg.data as any)?.script_template ?? DEFAULT_SCRIPT,
      config: (cfg.data as any) ?? null,
    };
  });

/**
 * Client-safe helper: mirror renderTemplate + marketing suffix so the admin
 * script preview shows exactly what Bland will speak.
 */
export function previewCallScript(
  cfg: AiCallConfig,
  vars: { playerName: string; sport: string; time: string; venue: string },
): string {
  const base = renderTemplate(cfg.script_template || DEFAULT_SCRIPT, vars);
  if (cfg.marketing_enabled && cfg.marketing_line.trim()) {
    return `${base} After they confirm, add one short line: "${cfg.marketing_line.trim()}"`;
  }
  return base;
}
