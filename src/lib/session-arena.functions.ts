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
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { hasPerk, type MembershipTier } from "@/lib/membership-perks";
import { resolveActiveMembershipTier } from "@/lib/membership.functions";
import type { Database } from "@/integrations/supabase/types";

import { getArenaSportConfig } from "@/lib/arena-sport-config";

type Sb = SupabaseClient<Database>;
type MatchStateUpdate = Database["public"]["Tables"]["session_match_state"]["Update"];
type GameLogUpdate = Database["public"]["Tables"]["session_game_log"]["Update"];
function hostHasProArena(
  meta: {
    host_tier: MembershipTier | null;
    host_trial_session: string | null;
  },
  sessionId: string,
): boolean {
  return (
    (meta.host_tier ? hasPerk(meta.host_tier, "arena.proMode") : false) ||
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
        duration_seconds: z
          .number()
          .int()
          .min(30)
          .max(60 * 60)
          .optional(),
        left_team_id: z.string().uuid().nullable().optional(),
        right_team_id: z.string().uuid().nullable().optional(),
        left_label: z.string().min(1).max(40).optional(),
        right_label: z.string().min(1).max(40).optional(),
        left_color: z
          .string()
          .regex(/^#[0-9a-fA-F]{6}$/)
          .optional(),
        right_color: z
          .string()
          .regex(/^#[0-9a-fA-F]{6}$/)
          .optional(),
        theme: z.enum(["obsidian", "gold", "emerald"]).optional(),
        buzzer: z.enum(["horn", "whistle", "chime"]).optional(),
      })
      .parse(d),
  )
  .middleware([requireSupabaseAuth])
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    const meta = await (await import("@/lib/session-arena-meta.server")).loadSessionMeta(supabase, data.session_id, userId, "control");
    const isPro = hostHasProArena(meta, data.session_id);
    await ensureStateRow(supabase, data.session_id, userId);

    const patch: MatchStateUpdate = { updated_by: userId, updated_at: new Date().toISOString() };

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
    z
      .object({
        session_id: z.string().uuid(),
        clientNowMs: z.number().int().positive(),
      })
      .parse(d),
  )
  .middleware([requireSupabaseAuth])
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    await ensureStateRow(supabase, data.session_id, userId);
    const { data: cur } = await supabase
      .from("session_match_state")
      .select("status,accumulated_paused_ms")
      .eq("session_id", data.session_id)
      .maybeSingle();
    const fromIdle = !cur || cur.status === "idle" || cur.status === "ended";
    const patch: MatchStateUpdate = {
      status: "running",
      started_at_ms: data.clientNowMs,
      updated_by: userId,
      updated_at: new Date().toISOString(),
    };
    if (fromIdle) patch.accumulated_paused_ms = 0;
    const { data: updated, error } = await supabase
      .from("session_match_state")
      .update(patch)
      .eq("session_id", data.session_id)
      .select("session_id")
      .maybeSingle();
    if (error) throw error;
    if (!updated) throw new Error("ARENA_STATE_UNAVAILABLE");
    // Flip session to live if scheduled.
    try {
      await supabase
        .from("sessions")
        .update({ status: "live" })
        .eq("id", data.session_id)
        .eq("status", "scheduled");
    } catch {
      /* ignore */
    }
    return { ok: true };
  });

/* ───────────────────────────── pauseClock ───────────────────────────── */
export const pauseClock = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z
      .object({
        session_id: z.string().uuid(),
        clientNowMs: z.number().int().positive(),
      })
      .parse(d),
  )
  .middleware([requireSupabaseAuth])
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    await ensureStateRow(supabase, data.session_id, userId);
    const { data: cur } = await supabase
      .from("session_match_state")
      .select("started_at_ms,accumulated_paused_ms,status")
      .eq("session_id", data.session_id)
      .maybeSingle();
    // No state row or never started → pause is a no-op, not an error.
    if (!cur) return { ok: true, noop: true };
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
        accumulated_paused_ms:
          Math.max(0, data.clientNowMs - Number(cur.started_at_ms ?? data.clientNowMs)) - 0,
      })
      .eq("session_id", data.session_id);
    if (error) throw error;
    return { ok: true };
  });

/* ───────────────────────────── resumeClock ───────────────────────────── */
export const resumeClock = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z
      .object({
        session_id: z.string().uuid(),
        clientNowMs: z.number().int().positive(),
      })
      .parse(d),
  )
  .middleware([requireSupabaseAuth])
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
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
  .inputValidator((d: unknown) => z.object({ session_id: z.string().uuid() }).parse(d))
  .middleware([requireSupabaseAuth])
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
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
    const { supabase, userId } = context;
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
      } as MatchStateUpdate)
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
    const { supabase, userId } = context;
    const meta = await (await import("@/lib/session-arena-meta.server")).loadSessionMeta(supabase, data.session_id, userId, "control");
    const isPro = hostHasProArena(meta, data.session_id);
    await ensureStateRow(supabase, data.session_id, userId);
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
    const { data: gameLogRow } = await supabase
      .from("session_game_log")
      .insert({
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
      })
      .select("id")
      .maybeSingle();

    // Back-link this game's goals to the freshly created game_log row.
    if (gameLogRow?.id) {
      try {
        await supabase
          .from("session_goals")
          .update({ game_log_id: gameLogRow.id })
          .eq("session_id", data.session_id)
          .eq("game_number", Number((cur as any).game_number ?? 1))
          .is("game_log_id", null);
      } catch {
        /* non-fatal */
      }
    }

    // Resolve next teams (King Stay default: winner stays its side).
    const patch: MatchStateUpdate = {
      status: "idle",
      started_at_ms: null,
      accumulated_paused_ms: 0,
      left_score: 0,
      right_score: 0,
      game_number: await (async () => {
        const { data: maxRow } = await supabase
          .from("session_game_log")
          .select("game_number")
          .eq("session_id", data.session_id)
          .order("game_number", { ascending: false })
          .limit(1)
          .maybeSingle();
        const maxN = Number((maxRow as any)?.game_number ?? 0);
        return Math.max(Number((cur as any).game_number ?? 1) + 1, maxN + 1);
      })(),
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
    const { supabase, userId } = context;
    const meta = await (await import("@/lib/session-arena-meta.server")).loadSessionMeta(supabase, data.session_id, userId, "host");
    if (meta.host_id !== userId) throw new Error("HOST_ONLY");
    if (!hostHasProArena(meta, data.session_id)) {
      throw new Error("MEMBERSHIP_REQUIRED:arena.proMode");
    }
    const { error } = await supabase.from("session_scorekeepers").upsert(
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
    const { supabase, userId } = context;
    const meta = await (await import("@/lib/session-arena-meta.server")).loadSessionMeta(supabase, data.session_id, userId, "host_metadata");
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
  .inputValidator((d: unknown) => z.object({ session_id: z.string().uuid() }).parse(d))
  .middleware([requireSupabaseAuth])
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    const meta = await (await import("@/lib/session-arena-meta.server")).loadSessionMeta(supabase, data.session_id, userId, "view");
    const isHost = meta.host_id === userId;

    const { data: stateRow, error: stateError } = await supabase
      .from("session_match_state")
      .select("*")
      .eq("session_id", data.session_id)
      .maybeSingle();
    if (stateError) throw new Error("ARENA_STATE_UNAVAILABLE");

    const { data: teams, error: teamsError } = await supabase
      .from("session_teams")
      .select("id,team_index,team_name,team_color,captain_user_id")
      .eq("session_id", data.session_id)
      .order("team_index", { ascending: true });
    if (teamsError) throw new Error("ARENA_TEAMS_UNAVAILABLE");

    const { data: scorekeepers, error: scorekeepersError } = await supabase
      .from("session_scorekeepers")
      .select("user_id,granted_by,created_at")
      .eq("session_id", data.session_id);
    if (scorekeepersError) throw new Error("ARENA_SCOREKEEPERS_UNAVAILABLE");

    const { data: recent, error: recentError } = await supabase
      .from("session_game_log")
      .select("*")
      .eq("session_id", data.session_id)
      .order("ended_at", { ascending: false })
      .limit(8);
    if (recentError) throw new Error("ARENA_RECENT_UNAVAILABLE");

    // The scorekeeper list can itself be hidden by RLS even when the caller's
    // can_control_arena check permits control of this session.
    const canControl = meta.caller_can_control;

    // Staff bypass — reuses the canonical `has_role` RPC used by
    // getMyStaffStatus (src/lib/staff-lens.functions.ts:78-79). Authorized
    // staff bypass the 30-min gate. Fail-closed on RPC error.
    let isStaff = false;
    try {
      const [adminRes, modRes] = await Promise.all([
        supabase.rpc("has_role", { _user_id: userId, _role: "admin" }),
        supabase.rpc("has_role", { _user_id: userId, _role: "moderator" }),
      ]);
      isStaff =
        (!adminRes.error && adminRes.data === true) || (!modRes.error && modRes.data === true);
    } catch {
      /* default false */
    }

    // Availability window — Arena opens 30 min before start_at and closes at
    // end_at (or start_at + 6h if no end_at). Staff bypass entirely. Non-host,
    // non-staff viewers (scorekeepers / mirror audience) are also always
    // allowed to view; the gate is specifically for HOST early-open.
    const ARENA_LEAD_MS = 30 * 60_000;
    const DEFAULT_WINDOW_MS = 6 * 60 * 60_000;
    const nowMs = Date.now();
    const startMs = meta.start_at ? new Date(meta.start_at).getTime() : null;
    const endMs = meta.end_at
      ? new Date(meta.end_at).getTime()
      : startMs !== null
        ? startMs + DEFAULT_WINDOW_MS
        : null;
    const arenaOpensAtMs = startMs !== null ? startMs - ARENA_LEAD_MS : null;
    const beforeWindow = arenaOpensAtMs !== null && nowMs < arenaOpensAtMs;
    const afterWindow = endMs !== null && nowMs > endMs;
    const withinWindow = !beforeWindow && !afterWindow;
    // Gate applies to hosts (and scorekeepers acting as controllers) who are
    // NOT staff. Everyone else keeps existing behavior.
    const arenaAvailable = isStaff || withinWindow;
    const arenaLockReason: "not_open_yet" | "closed" | null = withinWindow
      ? null
      : beforeWindow
        ? "not_open_yet"
        : "closed";

    // CALLER's real membership tier — server-side, RLS-safe.
    // Reads caller's own memberships row (always permitted by RLS); never
    // trusts the client cache, which can default to "free" while loading.
    let myTier: MembershipTier | null = null;
    let myTrialSession: string | null = null;
    const myTierResult = await resolveActiveMembershipTier(supabase, userId);
    if (myTierResult.ok) myTier = myTierResult.tier;
    try {
      const { supabaseAdmin: sbAdmin } = await import("@/integrations/supabase/client.server");
      const { data: p } = await sbAdmin
        .from("profiles")
        .select("arena_pro_trial_session_id")
        .eq("id", userId)
        .maybeSingle();
      myTrialSession = (p as any)?.arena_pro_trial_session_id ?? null;
    } catch {
      /* ignore */
    }

    // hasProArena is caller-scoped: caller's tier OR caller's per-session trial.
    // For non-host viewers (scorekeepers, mirror), also honour host's trial /
    // tier so the live mirror unlocks for everyone in the session.
    const hostHasPro = hostHasProArena(meta, data.session_id);
    const callerHasPro =
      (myTier ? hasPerk(myTier, "arena.proMode") : false) || myTrialSession === data.session_id;
    const hasProArena = callerHasPro || hostHasPro;

    // Trial CTA is ONLY for hosts who don't already have Pro (via any path)
    // and haven't burned their free trial yet.
    const trialAvailable =
      isHost &&
      !(myTier && hasPerk(myTier, "arena.proMode")) &&
      !(meta.host_tier && hasPerk(meta.host_tier, "arena.proMode")) &&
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
        sport: meta.sport,
        sport_id: meta.sport_id,
        flex_match_id: meta.flex_match_id,
        start_at: meta.start_at,
        end_at: meta.end_at,
      },
      arenaConfig: getArenaSportConfig(meta.sport),
      canControl,
      isHost,
      isStaff,
      arenaAvailable,
      arenaOpensAtMs,
      arenaLockReason,
      myTier,
      hostIsElite: meta.host_tier === "elite",
      hasProArena,
      trialAvailable,
    };
  });

/* ─────────────────────── startProArenaTrial ─────────────────────── */
export const startProArenaTrial = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ session_id: z.string().uuid() }).parse(d))
  .middleware([requireSupabaseAuth])
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    const meta = await (await import("@/lib/session-arena-meta.server")).loadSessionMeta(supabase, data.session_id, userId, "host");
    if (meta.host_id !== userId) throw new Error("HOST_ONLY");
    if (meta.host_tier && hasPerk(meta.host_tier, "arena.proMode")) {
      return { trialStarted: false, alreadyPro: true };
    }
    const { supabaseAdmin: sbAdmin } = await import("@/integrations/supabase/client.server");
    const { data: p, error: pErr } = await sbAdmin
      .from("profiles")
      .select("arena_pro_trial_session_id")
      .eq("id", userId)
      .maybeSingle();
    if (pErr) throw pErr;
    const existing = (p as any)?.arena_pro_trial_session_id ?? null;
    if (existing && existing !== data.session_id) {
      return { trialStarted: false, used: true };
    }
    if (existing === data.session_id) {
      return { trialStarted: true, alreadyActive: true };
    }
    const { error } = await sbAdmin
      .from("profiles")
      .update({ arena_pro_trial_session_id: data.session_id })
      .eq("id", userId);
    if (error) throw error;

    return { trialStarted: true };
  });

/* ───────────────────────── recordGoal ─────────────────────────
 * Inserts a goal for the CURRENT game and bumps the matching side
 * score by +1. scorer_user_id/assist_user_id are optional. Free hosts
 * cannot pass attribution (force anonymous). Gating is via RLS
 * (can_control_arena); tier check controls anonymisation only. */
export const recordGoal = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z
      .object({
        session_id: z.string().uuid(),
        side: z.enum(["left", "right"]),
        scorer_user_id: z.string().uuid().nullable().optional(),
        assist_user_id: z.string().uuid().nullable().optional(),
      })
      .parse(d),
  )
  .middleware([requireSupabaseAuth])
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    const meta = await (await import("@/lib/session-arena-meta.server")).loadSessionMeta(supabase, data.session_id, userId, "control");
    const isPro = hostHasProArena(meta, data.session_id);
    await ensureStateRow(supabase, data.session_id, userId);

    const { data: cur } = await supabase
      .from("session_match_state")
      .select("game_number,left_team_id,right_team_id,left_score,right_score")
      .eq("session_id", data.session_id)
      .maybeSingle();
    if (!cur) throw new Error("NO_STATE");

    const team_id = data.side === "left" ? (cur as any).left_team_id : (cur as any).right_team_id;

    // Free → strip attribution
    const scorer = isPro ? (data.scorer_user_id ?? null) : null;
    const assist = isPro ? (data.assist_user_id ?? null) : null;

    const { error: insErr } = await supabase.from("session_goals").insert({
      session_id: data.session_id,
      game_number: Number((cur as any).game_number ?? 1),
      side: data.side,
      team_id,
      scorer_user_id: scorer,
      assist_user_id: assist,
      created_by: userId,
    });
    if (insErr) throw insErr;

    const col = data.side === "left" ? "left_score" : "right_score";
    const next = Number((cur as any)[col] ?? 0) + 1;
    const { error: updErr } = await supabase
      .from("session_match_state")
      .update({
        [col]: next,
        updated_by: userId,
        updated_at: new Date().toISOString(),
      } as MatchStateUpdate)
      .eq("session_id", data.session_id);
    if (updErr) throw updErr;
    return { ok: true, score: next, isPro };
  });

/* ───────────────────────── undoLastGoal ───────────────────────── */
export const undoLastGoal = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z
      .object({
        session_id: z.string().uuid(),
        side: z.enum(["left", "right"]),
      })
      .parse(d),
  )
  .middleware([requireSupabaseAuth])
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    await ensureStateRow(supabase, data.session_id, userId);
    const { data: cur } = await supabase
      .from("session_match_state")
      .select("game_number,left_score,right_score")
      .eq("session_id", data.session_id)
      .maybeSingle();
    // Nothing to undo when no state / no goals yet.
    if (!cur) return { ok: true, noop: true };

    const { data: last } = await supabase
      .from("session_goals")
      .select("id")
      .eq("session_id", data.session_id)
      .eq("game_number", Number((cur as any).game_number ?? 1))
      .eq("side", data.side)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (last?.id) {
      await supabase.from("session_goals").delete().eq("id", last.id);
    }

    const col = data.side === "left" ? "left_score" : "right_score";
    const next = Math.max(0, Number((cur as any)[col] ?? 0) - 1);
    const { error } = await supabase
      .from("session_match_state")
      .update({
        [col]: next,
        updated_by: userId,
        updated_at: new Date().toISOString(),
      } as MatchStateUpdate)
      .eq("session_id", data.session_id);
    if (error) throw error;
    return { ok: true, score: next };
  });

/* ───────────────────────── setGameMvp ───────────────────────── */
export const setGameMvp = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z
      .object({
        session_id: z.string().uuid(),
        game_number: z.number().int().positive(),
        mvp_user_id: z.string().uuid().nullable(),
      })
      .parse(d),
  )
  .middleware([requireSupabaseAuth])
  .handler(async ({ context, data }) => {
    const { supabase } = context;
    const { error } = await supabase
      .from("session_game_log")
      .update({ mvp_user_id: data.mvp_user_id })
      .eq("session_id", data.session_id)
      .eq("game_number", data.game_number);
    if (error) throw error;
    return { ok: true };
  });

/* ───────────────────────── finalizeSessionArena ─────────────────────────
 * Aggregates the session's goals/assists/mvps and banks them into
 * leaderboard_entries. Mirrors the refresh_leaderboards() approach for
 * the goals/assists/mvp boards but scoped to THIS session's contributions
 * — applied via the global refresh fn (single source of truth). */
export const finalizeSessionArena = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ session_id: z.string().uuid() }).parse(d))
  .middleware([requireSupabaseAuth])
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    const meta = await (await import("@/lib/session-arena-meta.server")).loadSessionMeta(supabase, data.session_id, userId, "host_metadata");
    if (meta.host_id !== userId) throw new Error("HOST_ONLY");

    const cfg = getArenaSportConfig(meta.sport);
    const sportScope = meta.sport ?? null;

    // Solo sports → nothing to finalize. Idempotent ack.
    if (cfg.engine === "solo_none") {
      return {
        ok: true,
        finalized: true,
        skipped: "solo_none" as const,
        summary: {
          topScorer: null,
          topAssister: null,
          mostMvps: null,
          totalGoals: 0,
          gamesPlayed: 0,
          perPlayer: [] as any[],
          sport: sportScope,
          engine: cfg.engine,
          racquetResultOnly: false,
        },
      };
    }

    // Atomic host-only finalize + audit history (single tx inside the RPC).
    // Repeat calls return { noop: true } and skip the downstream side-effects
    // below so notifications / leaderboard writes / MVP window don't double-fire.
    const { data: finalizeRes, error: finalizeErr } = await supabase.rpc("arena_finalize_atomic", {
      _session_id: data.session_id,
    });
    if (finalizeErr) throw finalizeErr;
    const alreadyFinalized = !!(finalizeRes as any)?.noop;

    // ── Anti-gaming gate (light) ─────────────────────────────────────────
    // Only sessions with at least one QR-verified attendee contribute to
    // GLOBAL boards. Unverified sessions still bank session-local state.
    const { count: attendedCount } = await supabase
      .from("session_participants")
      .select("user_id", { count: "exact", head: true })
      .eq("session_id", data.session_id)
      .eq("status", "attended");
    const qrVerified = (attendedCount ?? 0) > 0;

    // Aggregate session stats
    const [{ data: goals }, { data: games }] = await Promise.all([
      supabase
        .from("session_goals")
        .select("scorer_user_id,assist_user_id")
        .eq("session_id", data.session_id),
      supabase
        .from("session_game_log")
        .select("mvp_user_id,left_score,right_score,winner_side,left_label,right_label")
        .eq("session_id", data.session_id),
    ]);

    const scorerTally = new Map<string, number>();
    const assistTally = new Map<string, number>();
    const mvpTally = new Map<string, number>();
    for (const g of (goals ?? []) as any[]) {
      if (g.scorer_user_id)
        scorerTally.set(g.scorer_user_id, (scorerTally.get(g.scorer_user_id) ?? 0) + 1);
      if (g.assist_user_id)
        assistTally.set(g.assist_user_id, (assistTally.get(g.assist_user_id) ?? 0) + 1);
    }
    for (const r of (games ?? []) as any[]) {
      if (r.mvp_user_id) mvpTally.set(r.mvp_user_id, (mvpTally.get(r.mvp_user_id) ?? 0) + 1);
    }

    // Soft-flag implausible inputs (per research; record-don't-block).
    const totalGamesPlayed = (games ?? []).length;
    const softFlags: Array<{
      user_id: string;
      kind: string;
      value: number;
      games: number;
      sport: string | null;
      note: string;
    }> = [];
    for (const [uid, n] of scorerTally) {
      if (n > 15 && totalGamesPlayed <= 1) {
        const flag = {
          user_id: uid,
          kind: "implausible_scorer_count",
          value: n,
          games: totalGamesPlayed,
          sport: meta.sport ?? null,
          note: `${n} ${cfg.scoreUnitLabel.toLowerCase()}s in ${totalGamesPlayed} game(s)`,
        };
        softFlags.push(flag);
        console.warn(`[arena.finalize] soft-flag:`, flag);
      }
    }
    // Persist soft flags to analytics_events so leaderboard rows can surface them.
    if (softFlags.length) {
      try {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        await supabaseAdmin.from("analytics_events").insert(
          softFlags.map((f) => ({
            name: "arena_soft_flag",
            user_id: f.user_id,
            session_id: data.session_id,
            props: f as any,
          })),
        );
      } catch (e) {
        console.warn("[arena.finalize] soft-flag persist failed", (e as Error).message);
      }
    }

    // Bank MVPs into session_mvp_awards (source for mvp board recompute).
    // Guard on the atomic finalize's first-transition flag so a retry doesn't
    // re-run leaderboard/MVP banking downstream of an already-finalized session.
    if (!alreadyFinalized)
      for (const [uid] of mvpTally) {
        try {
          await supabase.from("session_mvp_awards").insert({
            session_id: data.session_id,
            user_id: uid,
            awarded_by: userId,
            category: "mvp",
          });
        } catch {
          /* unique conflict ok */
        }
      }

    // ── Racquet sports (arenaOwnsRanking=false) ──────────────────────────
    // Tennis/Padel/Badminton/Pickleball/Table Tennis: NEVER write scorer
    // boards. Record result; if linked to a Flex match, ping the result
    // path so Glicko/Flex picks it up. Otherwise just keep session_game_log.
    const racquetResultOnly = !cfg.arenaOwnsRanking;
    if (racquetResultOnly) {
      if (meta.flex_match_id) {
        try {
          const last = (games ?? []).slice(-1)[0] as any | undefined;
          if (last && last.winner_side && last.winner_side !== "draw") {
            await supabase
              .from("flex_matches")
              .update({
                status: "completed",
              })
              .eq("id", meta.flex_match_id);
          }
        } catch (e) {
          console.warn("[arena.finalize] flex result link failed", (e as Error).message);
        }
      }
      return {
        ok: true,
        finalized: true,
        skipped: "racquet_result_only" as const,
        summary: {
          topScorer: null,
          topAssister: null,
          mostMvps: null,
          totalGoals: 0,
          gamesPlayed: totalGamesPlayed,
          perPlayer: [] as any[],
          sport: sportScope,
          engine: cfg.engine,
          racquetResultOnly: true,
          qrVerified,
        },
      };
    }

    // ── Team/scoring sports → per-sport leaderboard writes ───────────────
    // Map sport's primary scoring unit to the right board.
    // Cricket maps to "top_run_scorers"; others use "top_scorers".
    const primaryBoard: "top_scorers" | "top_run_scorers" = cfg.feedsBoards.includes(
      "top_run_scorers",
    )
      ? "top_run_scorers"
      : "top_scorers";
    const feedsAssists = cfg.feedsBoards.includes("top_assists");
    const feedsWickets = cfg.feedsBoards.includes("top_wicket_takers");

    const writeEntry = async (board_type: string, user_id: string, score: number) => {
      if (!qrVerified) return; // session-local only on unverified sessions
      const rows: any[] = [
        {
          board_type,
          period: "all_time",
          scope_type: "global",
          scope_value: "all",
          user_id,
          score,
          computed_at: new Date().toISOString(),
        },
      ];
      if (sportScope) {
        rows.push({
          board_type,
          period: "all_time",
          scope_type: "sport",
          scope_value: sportScope,
          user_id,
          score,
          computed_at: new Date().toISOString(),
        });
      }
      try {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        for (const r of rows) {
          // increment-style merge: read current then add.
          const { data: prev } = await supabaseAdmin
            .from("leaderboard_entries")
            .select("score")
            .eq("board_type", r.board_type)
            .eq("period", r.period)
            .eq("scope_type", r.scope_type)
            .eq("scope_value", r.scope_value)
            .eq("user_id", r.user_id)
            .maybeSingle();
          const next = Number((prev as any)?.score ?? 0) + Number(r.score);
          await supabaseAdmin
            .from("leaderboard_entries")
            .upsert(
              { ...r, score: next },
              { onConflict: "board_type,period,scope_type,scope_value,user_id" },
            );
        }
      } catch (e) {
        console.warn("[arena.finalize] writeEntry failed", board_type, (e as Error).message);
      }
    };

    if (!alreadyFinalized) {
      // A goal row names its scorer and assister, and whoever controls the
      // session writes those ids. Only people on this session's roster (or its
      // host) may be credited on the global boards from it.
      const { data: rosterRows } = await supabase
        .from("session_participants")
        .select("user_id")
        .eq("session_id", data.session_id)
        .in("status", ["joined", "attended"]);
      const roster = new Set<string>(
        ((rosterRows ?? []) as { user_id: string }[]).map((r) => r.user_id),
      );
      roster.add(meta.host_id);
      for (const [uid, n] of scorerTally) if (roster.has(uid)) await writeEntry(primaryBoard, uid, n);
      if (feedsAssists)
        for (const [uid, n] of assistTally) if (roster.has(uid)) await writeEntry("top_assists", uid, n);
    }

    // Cricket wickets — currently we don't have a separate wickets stat
    // store; placeholder pass-through so the function is wired and ready
    // when the cricket scorer adds a "wicket" action that writes to a
    // dedicated table. (Soft no-op today; never errors.)
    if (feedsWickets) {
      // intentionally empty until cricket wicket events are stored
    }

    // Trigger the global leaderboard recompute for XP / hosted / attended.
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      await supabaseAdmin.rpc("refresh_leaderboards");
    } catch (e) {
      console.warn("[arena] refresh_leaderboards failed", (e as Error).message);
    }

    if (!alreadyFinalized) {
      try {
        const { whatsappTransactionalEnabled } = await import("@/lib/capability-flags");
        if (whatsappTransactionalEnabled()) {
          const { enqueueSessionEndReviewWhatsApp } = await import(
            "@/lib/whatsapp/transactional.server"
          );
          await enqueueSessionEndReviewWhatsApp(data.session_id);
        }
      } catch {
        /* optional WhatsApp review dispatch is best-effort */
      }
    }

    const totalGoals = (goals ?? []).length;
    const gamesPlayed = (games ?? []).length;

    const topEntry = (m: Map<string, number>) => {
      let best: { id: string; n: number } | null = null;
      for (const [id, n] of m) {
        if (!best || n > best.n) best = { id, n };
      }
      return best;
    };
    const topScorer = topEntry(scorerTally);
    const topAssister = topEntry(assistTally);
    const mostMvps = topEntry(mvpTally);

    const allIds = Array.from(
      new Set([...scorerTally.keys(), ...assistTally.keys(), ...mvpTally.keys()]),
    );
    let profiles: any[] = [];
    if (allIds.length) {
      const { data: profs } = await supabase
        .from("profiles")
        .select("id,display_name,avatar_url")
        .in("id", allIds);
      profiles = profs ?? [];
    }
    const pmap = new Map(profiles.map((p: any) => [p.id, p]));
    const perPlayer = allIds
      .map((id) => ({
        user_id: id,
        display_name: pmap.get(id)?.display_name ?? "Player",
        avatar_url: pmap.get(id)?.avatar_url ?? null,
        goals: scorerTally.get(id) ?? 0,
        assists: assistTally.get(id) ?? 0,
        mvps: mvpTally.get(id) ?? 0,
      }))
      .sort((a, b) => b.goals + b.assists + b.mvps - (a.goals + a.assists + a.mvps));

    const decorate = (e: { id: string; n: number } | null) =>
      e
        ? { user_id: e.id, count: e.n, display_name: pmap.get(e.id)?.display_name ?? "Player" }
        : null;

    // Notify participants once — only on the real first-time transition,
    // never on a repeat/no-op call, so users aren't spammed on retry.
    if (!alreadyFinalized)
      try {
        const { notifyUsers } = await import("@/lib/notify.server");
        const { data: parts } = await supabase
          .from("session_participants")
          .select("user_id")
          .eq("session_id", data.session_id);
        const ids = (parts ?? []).map((p: any) => p.user_id).filter(Boolean);
        if (ids.length && topScorer) {
          const unit = cfg.scoreUnitLabel.toLowerCase() + "s";
          await notifyUsers({
            userIds: ids,
            category: "sessions",
            title: "🏆 Session results are in",
            body: `${decorate(topScorer)?.display_name} top scorer with ${topScorer.n} ${unit}.`,
            url: `/sessions/${data.session_id}`,
            source: "arena.finalize",
            event: "arena_session_finalized",
            dedupeKey: `arena_final:${data.session_id}`,
          });
        }
      } catch {
        /* non-fatal */
      }

    // The MVP window is anchored to the actual match end, NEVER to a
    // late host finalize action. Otherwise a host can unintentionally extend
    // voting beyond the promised 48 hours. Cron uses the same deadline.
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: match } = await supabaseAdmin
        .from("sessions")
        .select("end_at,status")
        .eq("id", data.session_id)
        .maybeSingle();
      const endMs = match?.end_at ? Date.parse(match.end_at) : NaN;
      const deadlineMs = endMs + 48 * 3_600_000;
      if (match?.status !== "cancelled" && Number.isFinite(endMs)
        && endMs <= Date.now() && Date.now() < deadlineMs) {
        const { error: windowError } = await supabaseAdmin
          .from("sessions")
          .update({ mvp_voting_closes_at: new Date(deadlineMs).toISOString() })
          .eq("id", data.session_id)
          .is("mvp_resolved_at", null)
          .is("mvp_voting_closes_at", null);
        if (windowError) console.warn("[arena.finalize] MVP window unavailable", windowError.message);
      }
    } catch (e) {
      console.warn("[arena.finalize] open wrapup failed", (e as Error).message);
    }

    // Cricket-specific summary (runs/wickets per player). Wickets currently
    // not stored as separate events; default to 0 so UI can render the block
    // safely. When wicket events land, fill from a dedicated tally.
    const cricketSummary = cfg.feedsBoards.includes("top_run_scorers")
      ? {
          rows: perPlayer.map((p) => ({
            user_id: p.user_id,
            display_name: p.display_name,
            runs: p.goals,
            wickets: 0,
            flagged: softFlags.some((f) => f.user_id === p.user_id),
          })),
          totalRuns: totalGoals,
          totalWickets: 0,
        }
      : null;

    return {
      ok: true,
      finalized: true,
      summary: {
        topScorer: decorate(topScorer),
        topAssister: decorate(topAssister),
        mostMvps: decorate(mostMvps),
        totalGoals,
        gamesPlayed,
        perPlayer,
        sport: sportScope,
        engine: cfg.engine,
        racquetResultOnly: false,
        qrVerified,
        softFlags,
        cricket: cricketSummary,
      },
    };
  });

/* ─────────────────── getLeaderboardSoftFlags ───────────────────
 * Returns the set of user_ids that have at least one recorded
 * `arena_soft_flag` analytics event, optionally narrowed by sport.
 * Used by cricket / scorer leaderboard rows to render a small badge. */
export const getLeaderboardSoftFlags = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z.object({ sport: z.string().optional().nullable() }).parse(d ?? {}),
  )
  .handler(async ({ data }) => {
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const q = supabaseAdmin
        .from("analytics_events")
        .select("user_id,props")
        .eq("name", "arena_soft_flag")
        .limit(500);
      const { data: rows } = await q;
      const ids = new Set<string>();
      const detail = new Map<string, any>();
      for (const r of (rows ?? []) as any[]) {
        const sport = r?.props?.sport ?? null;
        if (data.sport && sport && sport !== data.sport) continue;
        if (r.user_id) {
          ids.add(r.user_id);
          if (!detail.has(r.user_id)) detail.set(r.user_id, r.props);
        }
      }
      return { ids: Array.from(ids), detail: Object.fromEntries(detail) };
    } catch {
      return { ids: [] as string[], detail: {} as Record<string, any> };
    }
  });

/* ───────────────────────── getArenaMatchRecords ───────────────────────── */
export const getArenaMatchRecords = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ session_id: z.string().uuid() }).parse(d))
  .middleware([requireSupabaseAuth])
  .handler(async ({ context, data }) => {
    const { supabase } = context;

    const [{ data: games }, { data: goals }, { data: state }, { data: members }, { data: teams }] =
      await Promise.all([
        supabase
          .from("session_game_log")
          .select(
            "id,game_number,left_label,right_label,left_score,right_score,winner_side,mvp_user_id,ended_at",
          )
          .eq("session_id", data.session_id)
          .order("game_number", { ascending: true }),
        supabase
          .from("session_goals")
          .select("id,game_number,side,scorer_user_id,assist_user_id,created_at")
          .eq("session_id", data.session_id)
          .order("created_at", { ascending: true }),
        supabase
          .from("session_match_state")
          .select("finalized_at,game_number,left_team_id,right_team_id")
          .eq("session_id", data.session_id)
          .maybeSingle(),
        supabase
          .from("session_team_members")
          .select("team_id,user_id,is_bench")
          .eq("session_id", data.session_id),
        supabase
          .from("session_teams")
          .select("id,team_index,team_name,team_color")
          .eq("session_id", data.session_id),
      ]);

    const memberIds = ((members ?? []) as any[]).map((m) => m.user_id).filter(Boolean);
    const ids = Array.from(
      new Set([
        ...((games ?? []) as any[]).map((g) => g.mvp_user_id).filter(Boolean),
        ...((goals ?? []) as any[]).map((g) => g.scorer_user_id).filter(Boolean),
        ...((goals ?? []) as any[]).map((g) => g.assist_user_id).filter(Boolean),
        ...memberIds,
      ]),
    );
    let pmap = new Map<string, any>();
    if (ids.length) {
      const { data: profs } = await supabase
        .from("profiles")
        .select("id,display_name,avatar_url")
        .in("id", ids);
      pmap = new Map((profs ?? []).map((p: any) => [p.id, p]));
    }

    const dn = (id: string | null) => (id ? (pmap.get(id)?.display_name ?? "Player") : null);
    const av = (id: string | null) => (id ? (pmap.get(id)?.avatar_url ?? null) : null);

    const goalsByGame = new Map<number, any[]>();
    for (const g of (goals ?? []) as any[]) {
      const arr = goalsByGame.get(g.game_number) ?? [];
      arr.push({
        id: g.id,
        side: g.side,
        scorer_name: dn(g.scorer_user_id),
        scorer_id: g.scorer_user_id,
        scorer_avatar: av(g.scorer_user_id),
        assist_name: dn(g.assist_user_id),
        assist_id: g.assist_user_id,
        created_at: g.created_at,
      });
      goalsByGame.set(g.game_number, arr);
    }

    const completedGames = ((games ?? []) as any[]).map((g) => ({
      id: g.id,
      game_number: g.game_number,
      left_label: g.left_label,
      right_label: g.right_label,
      left_score: g.left_score,
      right_score: g.right_score,
      winner_side: g.winner_side,
      mvp_user_id: g.mvp_user_id,
      mvp_name: dn(g.mvp_user_id),
      mvp_avatar: av(g.mvp_user_id),
      ended_at: g.ended_at,
      goals: goalsByGame.get(g.game_number) ?? [],
    }));

    // Live running tallies for current state too
    const scorerTally = new Map<string, number>();
    const assistTally = new Map<string, number>();
    for (const g of (goals ?? []) as any[]) {
      if (g.scorer_user_id)
        scorerTally.set(g.scorer_user_id, (scorerTally.get(g.scorer_user_id) ?? 0) + 1);
      if (g.assist_user_id)
        assistTally.set(g.assist_user_id, (assistTally.get(g.assist_user_id) ?? 0) + 1);
    }
    const liveTallies = Array.from(new Set([...scorerTally.keys(), ...assistTally.keys()]))
      .map((id) => ({
        user_id: id,
        display_name: dn(id),
        avatar_url: av(id),
        goals: scorerTally.get(id) ?? 0,
        assists: assistTally.get(id) ?? 0,
      }))
      .sort((a, b) => b.goals * 2 + b.assists - (a.goals * 2 + a.assists));

    // Roster per team — used by Goal Attribution & MVP pickers.
    const rosterByTeam = new Map<string, any[]>();
    for (const m of (members ?? []) as any[]) {
      if (m.is_bench) continue;
      const arr = rosterByTeam.get(m.team_id) ?? [];
      arr.push({
        user_id: m.user_id,
        display_name: pmap.get(m.user_id)?.display_name ?? "Player",
        avatar_url: pmap.get(m.user_id)?.avatar_url ?? null,
      });
      rosterByTeam.set(m.team_id, arr);
    }
    const teamsOut = ((teams ?? []) as any[]).map((t) => ({
      id: t.id,
      team_index: t.team_index,
      team_name: t.team_name,
      team_color: t.team_color,
      members: rosterByTeam.get(t.id) ?? [],
    }));
    const stateRow = (state as any) ?? {};
    const leftRoster = stateRow.left_team_id ? (rosterByTeam.get(stateRow.left_team_id) ?? []) : [];
    const rightRoster = stateRow.right_team_id
      ? (rosterByTeam.get(stateRow.right_team_id) ?? [])
      : [];

    return {
      completedGames,
      currentGameGoals: goalsByGame.get(Number((state as any)?.game_number ?? 1)) ?? [],
      liveTallies,
      finalized: !!(state as any)?.finalized_at,
      finalizedAt: (state as any)?.finalized_at ?? null,
      teams: teamsOut,
      leftRoster,
      rightRoster,
    };
  });

/* ───────────────────────── editGameRecord ─────────────────────────
 * Host-only. Edit a completed game's score / winner / MVP / goal list
 * in place. Recomputes via session_goals overwrite when `goals` is
 * provided. Blocked once the session is finalized. */
export const editGameRecord = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z
      .object({
        session_id: z.string().uuid(),
        game_number: z.number().int().positive(),
        left_score: z.number().int().min(0).optional(),
        right_score: z.number().int().min(0).optional(),
        winner_side: z.enum(["left", "right", "draw"]).optional(),
        mvp_user_id: z.string().uuid().nullable().optional(),
        goals: z
          .array(
            z.object({
              side: z.enum(["left", "right"]),
              scorer_user_id: z.string().uuid().nullable().optional(),
              assist_user_id: z.string().uuid().nullable().optional(),
            }),
          )
          .optional(),
      })
      .parse(d),
  )
  .middleware([requireSupabaseAuth])
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    const meta = await (await import("@/lib/session-arena-meta.server")).loadSessionMeta(supabase, data.session_id, userId, "host_metadata");
    if (meta.host_id !== userId) throw new Error("HOST_ONLY");
    const { data: state } = await supabase
      .from("session_match_state")
      .select("finalized_at")
      .eq("session_id", data.session_id)
      .maybeSingle();
    if ((state as any)?.finalized_at) {
      throw new Error("FINALIZED");
    }
    const { data: existing } = await supabase
      .from("session_game_log")
      .select("id,left_team_id,right_team_id")
      .eq("session_id", data.session_id)
      .eq("game_number", data.game_number)
      .maybeSingle();
    if (!existing) throw new Error("GAME_NOT_FOUND");
    const patch: GameLogUpdate = {};
    if (data.left_score !== undefined) patch.left_score = data.left_score;
    if (data.right_score !== undefined) patch.right_score = data.right_score;
    if (data.winner_side !== undefined) {
      patch.winner_side = data.winner_side;
      patch.winner_team_id =
        data.winner_side === "left"
          ? (existing as any).left_team_id
          : data.winner_side === "right"
            ? (existing as any).right_team_id
            : null;
    }
    if (data.mvp_user_id !== undefined) patch.mvp_user_id = data.mvp_user_id;
    if (Object.keys(patch).length) {
      const { error } = await supabase
        .from("session_game_log")
        .update(patch)
        .eq("id", (existing as any).id);
      if (error) throw error;
    }
    if (data.goals) {
      await supabase
        .from("session_goals")
        .delete()
        .eq("session_id", data.session_id)
        .eq("game_number", data.game_number);
      if (data.goals.length) {
        const rows = data.goals.map((g) => ({
          session_id: data.session_id,
          game_number: data.game_number,
          game_log_id: (existing as any).id,
          side: g.side,
          team_id:
            g.side === "left" ? (existing as any).left_team_id : (existing as any).right_team_id,
          scorer_user_id: g.scorer_user_id ?? null,
          assist_user_id: g.assist_user_id ?? null,
          created_by: userId,
        }));
        const { error } = await supabase.from("session_goals").insert(rows);
        if (error) throw error;
      }
    }
    try {
      await supabase.from("session_chat_messages").insert({
        session_id: data.session_id,
        user_id: userId,
        kind: "system",
        body: `Host edited Game ${data.game_number}\nScore, winner, MVP or scorers were updated.`,
      });
    } catch {
      /* non-fatal */
    }
    return { ok: true };
  });

/* ───────────────────────── reopenGame ─────────────────────────
 * Host-only. Reopen a completed game as the live game. Removes the
 * old log row + its goal rows so the replay records cleanly. The
 * next "Next Game" advances to max(game_number)+1, so later games
 * keep their numbering. Blocked after finalize. */
export const reopenGame = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z
      .object({
        session_id: z.string().uuid(),
        game_number: z.number().int().positive(),
        restore_scores: z.boolean().optional(),
      })
      .parse(d),
  )
  .middleware([requireSupabaseAuth])
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    const meta = await (await import("@/lib/session-arena-meta.server")).loadSessionMeta(supabase, data.session_id, userId, "host_metadata");
    if (meta.host_id !== userId) throw new Error("HOST_ONLY");
    const { data: state } = await supabase
      .from("session_match_state")
      .select("finalized_at")
      .eq("session_id", data.session_id)
      .maybeSingle();
    if ((state as any)?.finalized_at) throw new Error("FINALIZED");
    // Numbering guard: fetch ALL log rows for this game_number first; we
    // delete by (session_id, game_number) so any duplicate rows from an
    // earlier bad-state are removed atomically with the reopen. After the
    // delete we re-assert that no row remains with this number — that's
    // the invariant the recap strip relies on.
    const { data: dupes } = await supabase
      .from("session_game_log")
      .select(
        "id,game_number,left_team_id,right_team_id,left_label,right_label,left_score,right_score",
      )
      .eq("session_id", data.session_id)
      .eq("game_number", data.game_number);
    const rows = (dupes ?? []) as any[];
    if (rows.length === 0) throw new Error("GAME_NOT_FOUND");
    // Prefer the most-recent row's labels/teams as the source of truth.
    const log = rows[rows.length - 1];
    const restore = !!data.restore_scores;
    const patch: MatchStateUpdate = {
      status: "idle",
      started_at_ms: null,
      accumulated_paused_ms: 0,
      game_number: data.game_number,
      left_team_id: log.left_team_id,
      right_team_id: log.right_team_id,
      left_label: log.left_label,
      right_label: log.right_label,
      left_score: restore ? Number(log.left_score ?? 0) : 0,
      right_score: restore ? Number(log.right_score ?? 0) : 0,
      updated_by: userId,
      updated_at: new Date().toISOString(),
    };
    const { error } = await supabase
      .from("session_match_state")
      .update(patch)
      .eq("session_id", data.session_id);
    if (error) throw error;
    // Delete all goals and ALL log rows for this game_number — never by id
    // alone — so duplicates can't survive a reopen and re-emerge in the
    // recap strip.
    await supabase
      .from("session_goals")
      .delete()
      .eq("session_id", data.session_id)
      .eq("game_number", data.game_number);
    const { error: delErr } = await supabase
      .from("session_game_log")
      .delete()
      .eq("session_id", data.session_id)
      .eq("game_number", data.game_number);
    if (delErr) throw delErr;
    // Post-condition: assert the slot is empty so the recap strip
    // re-renders cleanly with no ghost duplicate row.
    const { data: postCheck } = await supabase
      .from("session_game_log")
      .select("id")
      .eq("session_id", data.session_id)
      .eq("game_number", data.game_number)
      .limit(1);
    if ((postCheck ?? []).length > 0) {
      throw new Error("REOPEN_DUPLICATE_GUARD");
    }
    try {
      await supabase.from("session_chat_messages").insert({
        session_id: data.session_id,
        user_id: userId,
        kind: "system",
        body: `Host reopened Game ${data.game_number}\nIt's the live game again — winner-stays rotation continues from here.`,
      });
    } catch {
      /* non-fatal */
    }
    return { ok: true };
  });
