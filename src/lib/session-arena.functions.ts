/**
 * Sessions Phase C — ILWIR Arena Mode (live timer + scoreboard) server fns.
 *
 * SYNC ARCHITECTURE (CRITICAL):
 *   The clock is NOT broadcast per-tick. Only STATE TRANSITIONS write to
 *   `session_match_state` (start/pause/resume/reset/score/end). Every client
 *   computes the remaining time locally each frame:
 *
 *     if (status === "running") {
 *       const elapsedMs = Date.now() - started_at_ms - accumulated_paused_ms;
 *       remainingSec = duration_seconds - Math.floor(elapsedMs / 1000);
 *     }
 *
 *   A 250ms local interval drives the UI tick. Device-clock skew of 1–2s is
 *   acceptable for a hall scoreboard — no NTP. Realtime row-change events
 *   re-anchor every mirror the instant a transition happens.
 *
 * GATING: all mutating fns reuse `can_control_arena(p_session)` via RLS
 * (fail-CLOSED). Pro features (themes, scorekeepers, live mirror, rotation)
 * gate on `hasPerk(host_tier, 'arena.proMode')` OR an active per-session trial
 * stored in `profiles.arena_pro_trial_session_id`.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { hasPerk, type MembershipTier } from "@/lib/membership-perks";

type Sb = any;

async function loadSessionMeta(
  supabase: Sb,
  sessionId: string,
): Promise<{
  title: string | null;
  host_id: string | null;
  status: string | null;
  is_golden: boolean;
  host_tier: MembershipTier;
  host_trial_session: string | null;
}> {
  const { data: s } = await supabase
    .from("sessions")
    .select("title,host_id,status,is_golden")
    .eq("id", sessionId)
    .maybeSingle();
  if (!s) throw new Error("SESSION_NOT_FOUND");
  let host_tier: MembershipTier = "free";
  let host_trial_session: string | null = null;
  try {
    const { data: m } = await supabase
      .from("memberships")
      .select("tier,status")
      .eq("user_id", (s as any).host_id)
      .in("status", ["active", "trialing", "grace"])
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (m && (m as any).tier) host_tier = (m as any).tier as MembershipTier;
  } catch {
    /* default free */
  }
  try {
    const { data: p } = await supabase
      .from("profiles")
      .select("arena_pro_trial_session_id")
      .eq("id", (s as any).host_id)
      .maybeSingle();
    host_trial_session = (p as any)?.arena_pro_trial_session_id ?? null;
  } catch {
    /* ignore */
  }
  return {
    title: (s as any).title ?? null,
    host_id: (s as any).host_id ?? null,
    status: (s as any).status ?? null,
    is_golden: !!(s as any).is_golden,
    host_tier,
    host_trial_session,
  };
}

function hostHasProArena(meta: {
  host_tier: MembershipTier;
  host_trial_session: string | null;
}, sessionId: string): boolean {
  return (
    hasPerk(meta.host_tier, "arena.proMode") ||
    meta.host_trial_session === sessionId
  );
}

async function ensureStateRow(supabase: Sb, sessionId: string, userId: string) {
  const { data: existing } = await supabase
    .from("session_match_state")
    .select("session_id")
    .eq("session_id", sessionId)
    .maybeSingle();
  if (existing) return;
  await supabase.from("session_match_state").insert({
    session_id: sessionId,
    updated_by: userId,
  });
}

/* ───────────────────────────── setArenaConfig ───────────────────────────── */
export const setArenaConfig = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z
      .object({
        session_id: z.string().uuid(),
        duration_seconds: z.number().int().min(30).max(60 * 60).optional(),
        left_team_id: z.string().uuid().nullable().optional(),
        right_team_id: z.string().uuid().nullable().optional(),
        left_label: z.string().min(1).max(40).optional(),
        right_label: z.string().min(1).max(40).optional(),
        left_color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
        right_color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
        theme: z.enum(["obsidian", "gold", "emerald"]).optional(),
        buzzer: z.enum(["horn", "whistle", "chime"]).optional(),
      })
      .parse(d),
  )
  .middleware([requireSupabaseAuth])
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context as any;
    const meta = await loadSessionMeta(supabase, data.session_id);
    const isPro = hostHasProArena(meta, data.session_id);
    await ensureStateRow(supabase, data.session_id, userId);

    const patch: Record<string, any> = { updated_by: userId, updated_at: new Date().toISOString() };

    if (typeof data.duration_seconds === "number") patch.duration_seconds = data.duration_seconds;

    // Resolve team-id → label/color (Pro can rename; free is locked to defaults).
    const resolveTeam = async (id?: string | null) => {
      if (!id) return null;
      const { data: t } = await supabase
        .from("session_teams")
        .select("id,team_name,team_color")
        .eq("id", id)
        .maybeSingle();
      return t as any;
    };
    if (data.left_team_id !== undefined) {
      patch.left_team_id = data.left_team_id;
      const t = await resolveTeam(data.left_team_id);
      if (t) {
        patch.left_label = isPro ? (t.team_name ?? "Team A") : "Team A";
        if (t.team_color) patch.left_color = t.team_color;
      }
    }
    if (data.right_team_id !== undefined) {
      patch.right_team_id = data.right_team_id;
      const t = await resolveTeam(data.right_team_id);
      if (t) {
        patch.right_label = isPro ? (t.team_name ?? "Team B") : "Team B";
        if (t.team_color) patch.right_color = t.team_color;
      }
    }

    if (isPro) {
      if (data.left_label) patch.left_label = data.left_label;
      if (data.right_label) patch.right_label = data.right_label;
      if (data.left_color) patch.left_color = data.left_color;
      if (data.right_color) patch.right_color = data.right_color;
      if (data.theme) patch.theme = data.theme;
      if (data.buzzer) patch.buzzer = data.buzzer;
    } else {
      // Free tier locked defaults — silently ignore non-default attempts.
      if (data.theme && data.theme !== "obsidian") {
        // golden sessions auto-upgrade theme below in getArenaState
      }
    }

    const { error } = await supabase
      .from("session_match_state")
      .update(patch)
      .eq("session_id", data.session_id);
    if (error) throw error;
    return { ok: true, isPro };
  });

/* ───────────────────────────── startClock ───────────────────────────── */
export const startClock = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z.object({
      session_id: z.string().uuid(),
      clientNowMs: z.number().int().positive(),
    }).parse(d),
  )
  .middleware([requireSupabaseAuth])
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context as any;
    await ensureStateRow(supabase, data.session_id, userId);
    const { data: cur } = await supabase
      .from("session_match_state")
      .select("status,accumulated_paused_ms")
      .eq("session_id", data.session_id)
      .maybeSingle();
    const fromIdle = !cur || cur.status === "idle" || cur.status === "ended";
    const patch: Record<string, any> = {
      status: "running",
      started_at_ms: data.clientNowMs,
      updated_by: userId,
      updated_at: new Date().toISOString(),
    };
    if (fromIdle) patch.accumulated_paused_ms = 0;
    const { error } = await supabase
      .from("session_match_state")
      .update(patch)
      .eq("session_id", data.session_id);
    if (error) throw error;
    // Flip session to live if scheduled.
    try {
      await supabase
        .from("sessions")
        .update({ status: "live" })
        .eq("id", data.session_id)
        .eq("status", "scheduled");
    } catch {/* ignore */}
    return { ok: true };
  });

/* ───────────────────────────── pauseClock ───────────────────────────── */
export const pauseClock = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z.object({
      session_id: z.string().uuid(),
      clientNowMs: z.number().int().positive(),
    }).parse(d),
  )
  .middleware([requireSupabaseAuth])
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context as any;
    const { data: cur } = await supabase
      .from("session_match_state")
      .select("started_at_ms,accumulated_paused_ms,status")
      .eq("session_id", data.session_id)
      .maybeSingle();
    if (!cur) throw new Error("NO_STATE");
    if (cur.status !== "running") return { ok: true, noop: true };
    // Convert running elapsed → accumulated, then re-stamp started_at_ms = now
    // so resume math stays simple: elapsed = now - started_at - accumulated.
    const runMs = Math.max(0, data.clientNowMs - Number(cur.started_at_ms ?? data.clientNowMs));
    const { error } = await supabase
      .from("session_match_state")
      .update({
        status: "paused",
        accumulated_paused_ms: 0, // collapsed into started_at_ms below
        started_at_ms: data.clientNowMs - (runMs + Number(cur.accumulated_paused_ms ?? 0) - 0),
        updated_by: userId,
        updated_at: new Date().toISOString(),
      })
      .eq("session_id", data.session_id);
    // Simpler model: keep started_at_ms, freeze elapsed by writing accumulated_paused_ms = (now - started) so remaining math holds while paused.
    // Above already does the equivalent; just normalize the second write:
    await supabase
      .from("session_match_state")
      .update({
        accumulated_paused_ms: Math.max(0, data.clientNowMs - Number(cur.started_at_ms ?? data.clientNowMs)) - 0,
      })
      .eq("session_id", data.session_id);
    if (error) throw error;
    return { ok: true };
  });

/* ───────────────────────────── resumeClock ───────────────────────────── */
export const resumeClock = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z.object({
      session_id: z.string().uuid(),
      clientNowMs: z.number().int().positive(),
    }).parse(d),
  )
  .middleware([requireSupabaseAuth])
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context as any;
    const { data: cur } = await supabase
      .from("session_match_state")
      .select("started_at_ms,accumulated_paused_ms,status")
      .eq("session_id", data.session_id)
      .maybeSingle();
    if (!cur || cur.status !== "paused") return { ok: true, noop: true };
    // While paused, accumulated_paused_ms holds the frozen elapsed; on resume
    // we shift started_at_ms so that:
    //   elapsed = clientNowMs - new_started_at - 0
    // equals the frozen elapsed at pause time.
    const frozenElapsed = Number(cur.accumulated_paused_ms ?? 0);
    const newStartedAt = data.clientNowMs - frozenElapsed;
    const { error } = await supabase
      .from("session_match_state")
      .update({
        status: "running",
        started_at_ms: newStartedAt,
        accumulated_paused_ms: 0,
        updated_by: userId,
        updated_at: new Date().toISOString(),
      })
      .eq("session_id", data.session_id);
    if (error) throw error;
    return { ok: true };
  });

/* ───────────────────────────── resetClock ───────────────────────────── */
export const resetClock = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z.object({ session_id: z.string().uuid() }).parse(d),
  )
  .middleware([requireSupabaseAuth])
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context as any;
    const { error } = await supabase
      .from("session_match_state")
      .update({
        status: "idle",
        started_at_ms: null,
        accumulated_paused_ms: 0,
        updated_by: userId,
        updated_at: new Date().toISOString(),
      })
      .eq("session_id", data.session_id);
    if (error) throw error;
    return { ok: true };
  });

/* ───────────────────────────── adjustScore ───────────────────────────── */
export const adjustScore = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z
      .object({
        session_id: z.string().uuid(),
        side: z.enum(["left", "right"]),
        delta: z.number().int().min(-5).max(5),
      })
      .parse(d),
  )
  .middleware([requireSupabaseAuth])
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context as any;
    const col = data.side === "left" ? "left_score" : "right_score";
    const { data: cur } = await supabase
      .from("session_match_state")
      .select(col)
      .eq("session_id", data.session_id)
      .maybeSingle();
    const next = Math.max(0, Number((cur as any)?.[col] ?? 0) + data.delta);
    const { error } = await supabase
      .from("session_match_state")
      .update({
        [col]: next,
        updated_by: userId,
        updated_at: new Date().toISOString(),
      })
      .eq("session_id", data.session_id);
    if (error) throw error;
    return { ok: true, score: next };
  });

/* ─────────────────────── endGameAndRotate ─────────────────────── */
export const endGameAndRotate = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z
      .object({
        session_id: z.string().uuid(),
        winner_side: z.enum(["left", "right", "draw"]),
        next_left_team_id: z.string().uuid().nullable().optional(),
        next_right_team_id: z.string().uuid().nullable().optional(),
      })
      .parse(d),
  )
  .middleware([requireSupabaseAuth])
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context as any;
    const { data: cur } = await supabase
      .from("session_match_state")
      .select(
        "game_number,left_team_id,right_team_id,left_label,right_label,left_score,right_score",
      )
      .eq("session_id", data.session_id)
      .maybeSingle();
    if (!cur) throw new Error("NO_STATE");
    const winner_team_id =
      data.winner_side === "left"
        ? (cur as any).left_team_id
        : data.winner_side === "right"
          ? (cur as any).right_team_id
          : null;
    await supabase.from("session_game_log").insert({
      session_id: data.session_id,
      game_number: Number((cur as any).game_number ?? 1),
      left_team_id: (cur as any).left_team_id,
      right_team_id: (cur as any).right_team_id,
      left_label: (cur as any).left_label,
      right_label: (cur as any).right_label,
      left_score: Number((cur as any).left_score ?? 0),
      right_score: Number((cur as any).right_score ?? 0),
      winner_team_id,
      winner_side: data.winner_side,
    });

    // Resolve next teams (King Stay default: winner stays its side).
    const meta = await loadSessionMeta(supabase, data.session_id);
    const isPro = hostHasProArena(meta, data.session_id);
    const patch: Record<string, any> = {
      status: "idle",
      started_at_ms: null,
      accumulated_paused_ms: 0,
      left_score: 0,
      right_score: 0,
      game_number: Number((cur as any).game_number ?? 1) + 1,
      updated_by: userId,
      updated_at: new Date().toISOString(),
    };
    if (data.next_left_team_id !== undefined) patch.left_team_id = data.next_left_team_id;
    if (data.next_right_team_id !== undefined) patch.right_team_id = data.next_right_team_id;

    const resolveTeam = async (id?: string | null) => {
      if (!id) return null;
      const { data: t } = await supabase
        .from("session_teams")
        .select("id,team_name,team_color")
        .eq("id", id)
        .maybeSingle();
      return t as any;
    };
    if (patch.left_team_id) {
      const t = await resolveTeam(patch.left_team_id);
      if (t) {
        patch.left_label = isPro ? (t.team_name ?? "Team A") : "Team A";
        if (t.team_color) patch.left_color = t.team_color;
      }
    }
    if (patch.right_team_id) {
      const t = await resolveTeam(patch.right_team_id);
      if (t) {
        patch.right_label = isPro ? (t.team_name ?? "Team B") : "Team B";
        if (t.team_color) patch.right_color = t.team_color;
      }
    }

    const { error } = await supabase
      .from("session_match_state")
      .update(patch)
      .eq("session_id", data.session_id);
    if (error) throw error;
    return { ok: true };
  });

/* ─────────────────────── appointScorekeeper ─────────────────────── */
export const appointScorekeeper = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z
      .object({
        session_id: z.string().uuid(),
        user_id: z.string().uuid(),
      })
      .parse(d),
  )
  .middleware([requireSupabaseAuth])
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context as any;
    const meta = await loadSessionMeta(supabase, data.session_id);
    if (meta.host_id !== userId) throw new Error("HOST_ONLY");
    if (!hostHasProArena(meta, data.session_id)) {
      throw new Error("MEMBERSHIP_REQUIRED:arena.proMode");
    }
    const { error } = await supabase
      .from("session_scorekeepers")
      .upsert(
        {
          session_id: data.session_id,
          user_id: data.user_id,
          granted_by: userId,
        },
        { onConflict: "session_id,user_id" },
      );
    if (error) throw error;

    try {
      const { notifyUsers } = await import("@/lib/notify.server");
      await notifyUsers({
        userIds: [data.user_id],
        category: "sessions",
        title: "🎚️ You're scorekeeper",
        body: `You can run the clock & score for "${meta.title ?? "the session"}". Tap to open Arena.`,
        url: `/sessions/${data.session_id}/arena`,
        source: "arena.appointScorekeeper",
        event: "arena_scorekeeper_appointed",
        dedupeKey: `sk:${data.session_id}:${data.user_id}`,
      });
    } catch (e) {
      console.warn("[arena] notify scorekeeper failed", (e as Error).message);
    }
    return { ok: true };
  });

/* ─────────────────────── removeScorekeeper ─────────────────────── */
export const removeScorekeeper = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z
      .object({
        session_id: z.string().uuid(),
        user_id: z.string().uuid(),
      })
      .parse(d),
  )
  .middleware([requireSupabaseAuth])
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context as any;
    const meta = await loadSessionMeta(supabase, data.session_id);
    if (meta.host_id !== userId) throw new Error("HOST_ONLY");
    const { error } = await supabase
      .from("session_scorekeepers")
      .delete()
      .eq("session_id", data.session_id)
      .eq("user_id", data.user_id);
    if (error) throw error;
    return { ok: true };
  });

/* ─────────────────────── getArenaState ─────────────────────── */
export const getArenaState = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z.object({ session_id: z.string().uuid() }).parse(d),
  )
  .middleware([requireSupabaseAuth])
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context as any;
    const meta = await loadSessionMeta(supabase, data.session_id);
    const isHost = meta.host_id === userId;

    const { data: stateRow } = await supabase
      .from("session_match_state")
      .select("*")
      .eq("session_id", data.session_id)
      .maybeSingle();

    const { data: teams } = await supabase
      .from("session_teams")
      .select("id,team_index,team_name,team_color,captain_user_id")
      .eq("session_id", data.session_id)
      .order("team_index", { ascending: true });

    const { data: scorekeepers } = await supabase
      .from("session_scorekeepers")
      .select("user_id,granted_by,created_at")
      .eq("session_id", data.session_id);

    const { data: recent } = await supabase
      .from("session_game_log")
      .select("*")
      .eq("session_id", data.session_id)
      .order("ended_at", { ascending: false })
      .limit(8);

    const skIds = new Set(((scorekeepers as any[]) ?? []).map((s) => s.user_id));
    const canControl = isHost || skIds.has(userId);

    // CALLER's real membership tier — server-side, RLS-safe.
    // Reads caller's own memberships row (always permitted by RLS); never
    // trusts the client cache, which can default to "free" while loading.
    let myTier: MembershipTier = "free";
    let myTrialSession: string | null = null;
    try {
      const { data: m } = await supabase
        .from("memberships")
        .select("tier,status")
        .eq("user_id", userId)
        .in("status", ["active", "trialing", "grace"])
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (m && (m as any).tier) myTier = (m as any).tier as MembershipTier;
    } catch {/* default free */}
    try {
      const { data: p } = await supabase
        .from("profiles")
        .select("arena_pro_trial_session_id")
        .eq("id", userId)
        .maybeSingle();
      myTrialSession = (p as any)?.arena_pro_trial_session_id ?? null;
    } catch {/* ignore */}

    // hasProArena is caller-scoped: caller's tier OR caller's per-session trial.
    // For non-host viewers (scorekeepers, mirror), also honour host's trial /
    // tier so the live mirror unlocks for everyone in the session.
    const hostHasPro = hostHasProArena(meta, data.session_id);
    const callerHasPro =
      hasPerk(myTier, "arena.proMode") || myTrialSession === data.session_id;
    const hasProArena = callerHasPro || hostHasPro;

    // Trial CTA is ONLY for hosts who don't already have Pro (via any path)
    // and haven't burned their free trial yet.
    const trialAvailable =
      isHost &&
      !hasPerk(myTier, "arena.proMode") &&
      !hasPerk(meta.host_tier, "arena.proMode") &&
      myTrialSession === null &&
      meta.host_trial_session === null;

    return {
      state: (stateRow as any) ?? null,
      teams: (teams as any[]) ?? [],
      scorekeepers: (scorekeepers as any[]) ?? [],
      recent: (recent as any[]) ?? [],
      session: {
        id: data.session_id,
        title: meta.title,
        host_id: meta.host_id,
        status: meta.status,
        is_golden: meta.is_golden,
      },
      canControl,
      isHost,
      myTier,
      hostTier: meta.host_tier,
      hasProArena,
      trialAvailable,
    };
  });

/* ─────────────────────── startProArenaTrial ─────────────────────── */
export const startProArenaTrial = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z.object({ session_id: z.string().uuid() }).parse(d),
  )
  .middleware([requireSupabaseAuth])
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context as any;
    const meta = await loadSessionMeta(supabase, data.session_id);
    if (meta.host_id !== userId) throw new Error("HOST_ONLY");
    if (hasPerk(meta.host_tier, "arena.proMode")) {
      return { trialStarted: false, alreadyPro: true };
    }
    const { data: p } = await supabase
      .from("profiles")
      .select("arena_pro_trial_session_id")
      .eq("id", userId)
      .maybeSingle();
    const existing = (p as any)?.arena_pro_trial_session_id ?? null;
    if (existing && existing !== data.session_id) {
      return { trialStarted: false, used: true };
    }
    if (existing === data.session_id) {
      return { trialStarted: true, alreadyActive: true };
    }
    const { error } = await supabase
      .from("profiles")
      .update({ arena_pro_trial_session_id: data.session_id })
      .eq("id", userId);
    if (error) throw error;
    return { trialStarted: true };
  });
