/**
 * Score-sheet server functions.
 *
 * `league_fixtures` carried home_score and away_score and nothing else, so a
 * season could tell you 3-1 and never who scored. Migration 20260831060000
 * adds `league_match_events`; this is the door to it.
 *
 * Writes are the organizer's. The database says the same thing — the RLS
 * policy is `is_league_team_organizer(...) OR admin` — and a trigger refuses
 * to credit anybody who was not named for the match. These functions surface
 * those two rules as sentences instead of Postgres errors.
 *
 * `as any` on the builders: the generated Supabase types predate the
 * migration, so the new table resolves to SelectQueryError.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { MATCH_EVENT_KINDS, type MatchEvent } from "@/lib/league-match-events";
import type { LeagueSheetStatus } from "@/lib/league-sheet";
import { validateMatchEntry } from "@/lib/leagues/match-entry-validation";

const KindSchema = z.enum(MATCH_EVENT_KINDS);

export const SCORE_SHEET_FORBIDDEN_MESSAGE =
  "Only the league organizer can record the score sheet.";

type FixtureContext = {
  fixtureId: string;
  homeTeamId: string;
  awayTeamId: string;
  homeScore: number | null;
  awayScore: number | null;
  scheduledAt: string | null;
  status: string;
  organizerId: string | null;
  organizerUserId: string | null;
  // Sign-off state (20260831070000) — the sheet and its two signatures are one
  // read, so every surface that shows a sheet can show who has signed it.
  sheetStatus: string;
  homeSheetConfirmedAt: string | null;
  awaySheetConfirmedAt: string | null;
  sheetDisputeNote: string | null;
  homeCaptainId: string | null;
  awayCaptainId: string | null;
};

async function loadFixtureContext(supabase: any, fixtureId: string): Promise<FixtureContext> {
  const { data } = await (supabase as any)
    .from("league_fixtures")
    .select(
      "id, home_team_id, away_team_id, home_score, away_score, scheduled_at, status, sheet_status, home_sheet_confirmed_at, away_sheet_confirmed_at, sheet_dispute_note, home:home_team_id(captain_user_id), away:away_team_id(captain_user_id), league_seasons(leagues(organizer_id, organizer_user_id))",
    )
    .eq("id", fixtureId)
    .maybeSingle();
  if (!data) throw new Error("Fixture not found");
  const league = (data as any)?.league_seasons?.leagues ?? null;
  return {
    fixtureId: (data as any).id,
    homeTeamId: (data as any).home_team_id,
    awayTeamId: (data as any).away_team_id,
    homeScore: (data as any).home_score ?? null,
    awayScore: (data as any).away_score ?? null,
    scheduledAt: (data as any).scheduled_at ?? null,
    status: (data as any).status,
    organizerId: league?.organizer_id ?? null,
    organizerUserId: league?.organizer_user_id ?? null,
    sheetStatus: ((data as any).sheet_status ?? "draft") as string,
    homeSheetConfirmedAt: (data as any).home_sheet_confirmed_at ?? null,
    awaySheetConfirmedAt: (data as any).away_sheet_confirmed_at ?? null,
    sheetDisputeNote: (data as any).sheet_dispute_note ?? null,
    homeCaptainId: (data as any)?.home?.captain_user_id ?? null,
    awayCaptainId: (data as any)?.away?.captain_user_id ?? null,
  };
}

async function assertScorer(supabase: any, userId: string, ctx: FixtureContext) {
  if (ctx.organizerId === userId || ctx.organizerUserId === userId) return;
  const { data: isAdmin } = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
  if (isAdmin === true) return;
  throw new Error(SCORE_SHEET_FORBIDDEN_MESSAGE);
}

export const listMatchEvents = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ fixture_id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const ctx = await loadFixtureContext(supabase, data.fixture_id);

    const { data: rows, error } = await (supabase as any)
      .from("league_match_events")
      .select("id, team_id, user_id, kind, minute, note")
      .eq("fixture_id", data.fixture_id)
      .order("minute", { ascending: true, nullsFirst: false })
      .order("created_at", { ascending: true });
    if (error) throw new Error(error.message);

    // No FK to profiles: read the names in a second query and keep the same
    // shape the captain sheet already consumes (profiles.display_name).
    const userIds = [
      ...new Set((rows ?? []).map((r: { user_id: string }) => r.user_id).filter(Boolean)),
    ] as string[];
    const names = new Map<string, string | null>();
    if (userIds.length > 0) {
      const { data: profiles } = await supabase
        .from("profiles")
        .select("id, display_name")
        .in("id", userIds);
      for (const p of profiles ?? []) names.set(p.id, p.display_name);
    }

    return {
      events: (rows ?? []).map((r: { user_id: string }) => ({
        ...r,
        profiles: { display_name: names.get(r.user_id) ?? null },
      })) as Array<
        MatchEvent & { note: string | null; profiles: { display_name: string | null } | null }
      >,
      fixture: {
        homeTeamId: ctx.homeTeamId,
        awayTeamId: ctx.awayTeamId,
        homeScore: ctx.homeScore,
        awayScore: ctx.awayScore,
        status: ctx.status,
        sheetStatus: ctx.sheetStatus as LeagueSheetStatus,
        homeSheetConfirmedAt: ctx.homeSheetConfirmedAt,
        awaySheetConfirmedAt: ctx.awaySheetConfirmedAt,
        sheetDisputeNote: ctx.sheetDisputeNote,
        homeCaptainId: ctx.homeCaptainId,
        awayCaptainId: ctx.awayCaptainId,
      },
      myUserId: userId as string,
      canManage: ctx.organizerId === userId || ctx.organizerUserId === userId,
    };
  });

/** A captain's entry is open only while the match is played and the sheet is not submitted. */
export const CAPTAIN_ENTRY_PLAYED_MESSAGE = "Events can be entered once the match has been played.";
export const CAPTAIN_SHEET_FROZEN_MESSAGE =
  "This score sheet has been submitted. Reopen it before changing anything.";
/**
 * Said when Postgres refuses a captain's write. The database policy still names
 * the organizer as the only writer (20260831060000), so until a migration
 * changes that, the refusal must reach the captain as a sentence, not a success.
 */
export const CAPTAIN_WRITE_BLOCKED_MESSAGE =
  "Captain entries cannot be saved yet. Ask the organizer to record them.";

function captainOf(ctx: FixtureContext, teamId: string): string | null {
  if (teamId === ctx.homeTeamId) return ctx.homeCaptainId;
  if (teamId === ctx.awayTeamId) return ctx.awayCaptainId;
  return null;
}

/**
 * The organizer or an admin keeps the path they had. Otherwise the caller must
 * be the captain of THIS team. Anyone else gets the same sentence as before,
 * and nothing is written.
 */
async function assertTeamWriter(
  supabase: any,
  userId: string,
  ctx: FixtureContext,
  teamId: string,
): Promise<"scorer" | "captain"> {
  try {
    await assertScorer(supabase, userId, ctx);
    return "scorer";
  } catch {
    const captain = captainOf(ctx, teamId);
    if (captain && captain === userId) return "captain";
    throw new Error(SCORE_SHEET_FORBIDDEN_MESSAGE);
  }
}

function assertCaptainWindow(ctx: FixtureContext) {
  if (ctx.status !== "played") throw new Error(CAPTAIN_ENTRY_PLAYED_MESSAGE);
  if (ctx.sheetStatus === "pending_confirm" || ctx.sheetStatus === "confirmed") {
    throw new Error(CAPTAIN_SHEET_FROZEN_MESSAGE);
  }
}

async function squadUserIds(supabase: any, fixtureId: string, teamId: string): Promise<string[]> {
  const { data, error } = await (supabase as any)
    .from("league_fixture_squads")
    .select("user_id")
    .eq("fixture_id", fixtureId)
    .eq("team_id", teamId);
  if (error) throw new Error(error.message);
  return ((data ?? []) as Array<{ user_id: string }>).map((r) => r.user_id);
}

export async function addMatchEventAs(
  supabase: any,
  userId: string,
  data: {
    fixture_id: string;
    team_id: string;
    user_id: string;
    kind: string;
    minute?: number | null;
    note?: string | null;
  },
) {
  const ctx = await loadFixtureContext(supabase, data.fixture_id);
  const role = await assertTeamWriter(supabase, userId, ctx, data.team_id);
  if (data.team_id !== ctx.homeTeamId && data.team_id !== ctx.awayTeamId) {
    throw new Error("That team is not playing in this fixture");
  }

  const row = {
    fixture_id: data.fixture_id,
    team_id: data.team_id,
    user_id: data.user_id,
    kind: data.kind,
    minute: data.minute ?? null,
    note: data.note ?? null,
    created_by: userId,
  };

  if (role === "captain") {
    // 024-E: a captain writes through the SECURITY DEFINER RPC. The organizer-only RLS policy refuses a
    // direct insert from a captain, so the RPC (20261026140150) is the only captain door.
    assertCaptainWindow(ctx);
    const checked = validateMatchEntry({
      kind: data.kind,
      userId: data.user_id,
      minute: data.minute,
      note: data.note,
      squadUserIds: await squadUserIds(supabase, data.fixture_id, data.team_id),
    });
    if (!checked.ok) throw new Error(checked.error);
    const { error: rpcError } = await (supabase as any).rpc("captain_add_league_match_event", {
      p_fixture_id: data.fixture_id,
      p_team_id: data.team_id,
      p_player_id: data.user_id,
      p_kind: checked.value.kind,
      p_minute: checked.value.minute,
      p_note: checked.value.note,
    });
    if (rpcError) throw captainRpcFailure(rpcError);
    return { ok: true };
  }

  const { error } = await (supabase as any).from("league_match_events").insert(row);
  if (error) {
    // The trigger's message is the useful one; anything else is Postgres.
    if (/not named for this match/i.test(error.message)) {
      throw new Error("That player was not named in this team's squad for this match.");
    }
    throw new Error(error.message);
  }
  return { ok: true };
}

/**
 * PostgREST and Postgres codes for "this RPC does not exist on the database". Only these say the
 * captain path is not deployed. Every other failure is a real refusal and shows its own sentence.
 */
const CAPTAIN_RPC_MISSING_CODES = new Set(["PGRST202", "42883"]);

function captainRpcFailure(error: { code?: string; message: string }): Error {
  if (error.code && CAPTAIN_RPC_MISSING_CODES.has(error.code)) {
    return new Error(CAPTAIN_WRITE_BLOCKED_MESSAGE);
  }
  if (/not named for this match/i.test(error.message)) {
    return new Error("That player was not named in this team's squad for this match.");
  }
  return new Error(error.message);
}

export const addMatchEvent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        fixture_id: z.string().uuid(),
        team_id: z.string().uuid(),
        user_id: z.string().uuid(),
        kind: KindSchema,
        minute: z.number().int().min(0).max(200).nullable().optional(),
        note: z.string().trim().max(200).nullable().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) =>
    addMatchEventAs(context.supabase, context.userId as string, data),
  );

export async function removeMatchEventAs(
  supabase: any,
  userId: string,
  data: { fixture_id: string; event_id: string },
) {
  const ctx = await loadFixtureContext(supabase, data.fixture_id);
  const { data: event } = await (supabase as any)
    .from("league_match_events")
    .select("team_id")
    .eq("id", data.event_id)
    .eq("fixture_id", data.fixture_id)
    .maybeSingle();
  const role = await assertTeamWriter(supabase, userId, ctx, (event as any)?.team_id ?? "");
  if (role === "captain") {
    // 024-E: a captain removes through captain_remove_league_match_event (SECURITY DEFINER), for the same
    // RLS reason as the add path. The RPC re-checks captaincy and the sheet state.
    assertCaptainWindow(ctx);
    const { error: rpcError } = await (supabase as any).rpc("captain_remove_league_match_event", {
      p_event_id: data.event_id,
    });
    if (rpcError) throw captainRpcFailure(rpcError);
    return { ok: true };
  }

  // Fail closed: RLS refusing the delete reports zero rows, not an error.
  const { error, count } = await (supabase as any)
    .from("league_match_events")
    .delete({ count: "exact" })
    .eq("id", data.event_id)
    .eq("fixture_id", data.fixture_id);
  if (error) throw new Error(error.message);
  if (count !== 1) throw new Error(SCORE_SHEET_FORBIDDEN_MESSAGE);
  return { ok: true };
}

export const removeMatchEvent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ fixture_id: z.string().uuid(), event_id: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) =>
    removeMatchEventAs(context.supabase, context.userId as string, data),
  );

/**
 * Season totals — the golden boot, the assists chart, the discipline table.
 * A league could not answer any of these before the events table existed.
 */
export const getSeasonScorers = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({ season_id: z.string().uuid(), limit: z.number().int().min(1).max(50).default(20) })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase } = context;

    // Only a sheet both captains signed may feed the board. A pending, draft or
    // disputed sheet's scorers are not final, so they are not ranked. A NULL
    // sheet_status is a pre-sheet legacy row; the standings gate counts it as
    // confirmed (COALESCE in 20261003108500), so this board does the same.
    const { data: fixtures } = await (supabase as any)
      .from("league_fixtures")
      .select("id")
      .eq("season_id", data.season_id)
      .eq("status", "played")
      .or("sheet_status.eq.confirmed,sheet_status.is.null");
    const fixtureIds = (fixtures ?? []).map((f: any) => f.id);
    if (fixtureIds.length === 0) return { scorers: [] };

    // league_match_events.user_id has no FK to profiles, so an embedded
    // profiles read fails with PGRST200. Read the events, then the names.
    const { data: rows, error } = await (supabase as any)
      .from("league_match_events")
      .select("team_id, user_id, kind")
      .in("fixture_id", fixtureIds);
    if (error) throw new Error(error.message);

    const { playerLines } = await import("@/lib/league-match-events");
    const userIds = [
      ...new Set((rows ?? []).map((r: { user_id: string }) => r.user_id).filter(Boolean)),
    ] as string[];
    const names = new Map<string, { display_name: string | null; avatar_url: string | null }>();
    if (userIds.length > 0) {
      const { data: profiles } = await supabase
        .from("profiles")
        .select("id, display_name, avatar_url")
        .in("id", userIds);
      for (const p of profiles ?? [])
        names.set(p.id, { display_name: p.display_name, avatar_url: p.avatar_url });
    }
    const lines = playerLines((rows ?? []) as MatchEvent[]).slice(0, data.limit);
    return {
      scorers: lines.map((l) => ({
        ...l,
        displayName: names.get(l.userId)?.display_name ?? null,
        avatarUrl: names.get(l.userId)?.avatar_url ?? null,
      })),
    };
  });
