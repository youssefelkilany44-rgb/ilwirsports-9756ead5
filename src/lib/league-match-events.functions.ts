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

    const { data: rows, error } = await ((supabase as any).from("league_match_events"))
      .select("id, team_id, user_id, kind, minute, note, profiles:profiles(display_name)")
      .eq("fixture_id", data.fixture_id)
      .order("minute", { ascending: true, nullsFirst: false })
      .order("created_at", { ascending: true });
    if (error) throw new Error(error.message);

    return {
      events: (rows ?? []) as Array<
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
      canManage:
        ctx.organizerId === userId || ctx.organizerUserId === userId,
    };
  });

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
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const ctx = await loadFixtureContext(supabase, data.fixture_id);
    await assertScorer(supabase, userId, ctx);
    if (data.team_id !== ctx.homeTeamId && data.team_id !== ctx.awayTeamId) {
      throw new Error("That team is not playing in this fixture");
    }

    const { error } = await ((supabase as any).from("league_match_events")).insert({
      fixture_id: data.fixture_id,
      team_id: data.team_id,
      user_id: data.user_id,
      kind: data.kind,
      minute: data.minute ?? null,
      note: data.note ?? null,
      created_by: userId,
    });
    if (error) {
      // The trigger's message is the useful one; anything else is Postgres.
      if (/not named for this match/i.test(error.message)) {
        throw new Error("That player was not named in this team's squad for this match.");
      }
      throw new Error(error.message);
    }
    return { ok: true };
  });

export const removeMatchEvent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ fixture_id: z.string().uuid(), event_id: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const ctx = await loadFixtureContext(supabase, data.fixture_id);
    await assertScorer(supabase, userId, ctx);

    // Fail closed: RLS refusing the delete reports zero rows, not an error.
    const { error, count } = await ((supabase as any).from("league_match_events"))
      .delete({ count: "exact" })
      .eq("id", data.event_id)
      .eq("fixture_id", data.fixture_id);
    if (error) throw new Error(error.message);
    if (count !== 1) throw new Error(SCORE_SHEET_FORBIDDEN_MESSAGE);
    return { ok: true };
  });

/**
 * Season totals — the golden boot, the assists chart, the discipline table.
 * A league could not answer any of these before the events table existed.
 */
export const getSeasonScorers = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ season_id: z.string().uuid(), limit: z.number().int().min(1).max(50).default(20) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase } = context;

    const { data: fixtures } = await (supabase as any)
      .from("league_fixtures")
      .select("id")
      .eq("season_id", data.season_id);
    const fixtureIds = (fixtures ?? []).map((f: any) => f.id);
    if (fixtureIds.length === 0) return { scorers: [] };

    const { data: rows, error } = await ((supabase as any).from("league_match_events"))
      .select("team_id, user_id, kind, profiles:profiles(display_name, avatar_url)")
      .in("fixture_id", fixtureIds);
    if (error) throw new Error(error.message);

    const { playerLines } = await import("@/lib/league-match-events");
    const names = new Map<string, { display_name: string | null; avatar_url: string | null }>();
    for (const r of rows ?? []) {
      if ((r as any).profiles) names.set((r as any).user_id, (r as any).profiles);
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
