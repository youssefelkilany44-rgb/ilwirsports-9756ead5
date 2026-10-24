/** Competition-staff admin surface for league/season lifecycle controls. */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertStaffRole } from "@/lib/staff-guard.server";
import { COMPETITION_ROLES } from "@/lib/competition-roles";
import { leagueDeleteDecision } from "@/lib/leagues/league-delete-guard";
import { readLifecycleSnapshot } from "@/lib/leagues/lifecycle-snapshot";
import { seasonReopenDecision } from "@/lib/leagues/season-reopen-guard";

async function requireCompetitionStaff(supabase: any, userId: string) {
  try {
    return await assertStaffRole(supabase, userId, COMPETITION_ROLES);
  } catch (error: any) {
    if (error?.message === "Forbidden") throw new Error("Forbidden: competition staff required.");
    throw new Error("Could not verify competition staff access. Nothing changed.");
  }
}

/** Counts the active entrant records from the table used by each league format. */
export function countCompetitionEntrantsBySeason(
  format: string,
  seasons: Array<{ id: string }>,
  teamEntries: Array<{ season_id: string }>,
  flexPlayers: Array<{ season_id: string }>,
) {
  const counts = new Map(seasons.map((season) => [season.id, 0]));
  const rows = format === "team" ? teamEntries : flexPlayers;
  for (const row of rows) {
    if (counts.has(row.season_id)) counts.set(row.season_id, (counts.get(row.season_id) ?? 0) + 1);
  }
  return counts;
}

async function lifecycleRpc(args: {
  action: string;
  targetType: "league" | "season";
  targetId: string;
  actorId: string;
  patch?: Record<string, unknown>;
  reason?: string;
  expectedState?: { row: Record<string, unknown>; parent: Record<string, unknown> | null };
}): Promise<any> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await (supabaseAdmin as any).rpc("manage_league_lifecycle", {
    p_action: args.action,
    p_target_type: args.targetType,
    p_target_id: args.targetId,
    p_actor_id: args.actorId,
    p_patch: args.patch ?? {},
    p_reason: args.reason ?? null,
    p_expected_state: args.expectedState ?? null,
  });
  if (error) throw new Error("Lifecycle action could not be completed. Nothing changed.");
  if ((data as any)?.audit_failed) {
    return {
      ok: false,
      audit_failed: true,
      trace_id: String((data as any).trace_id ?? ""),
      message: "Could not record the audit. Nothing changed.",
    };
  }
  if (!(data as any)?.ok) throw new Error((data as any)?.reason ?? "Lifecycle action was refused.");
  return data as Record<string, unknown>;
}

export const staffListLeagues = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };
    const role = await requireCompetitionStaff(supabase, userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: leagues, error } = await supabaseAdmin
      .from("leagues")
      .select("id,name,slug,sport,format,status,is_hidden,city,region,created_at")
      .order("created_at", { ascending: false });
    if (error) throw new Error("Could not load leagues. Try again.");
    const ids = (leagues ?? []).map((row: any) => row.id);
    if (!ids.length) return { leagues: [], isAdmin: role === "admin" || role === "super_admin" };
    const { data: seasons, error: seasonError } = await supabaseAdmin
      .from("league_seasons").select("id,league_id").in("league_id", ids);
    if (seasonError) throw new Error("Could not load league seasons. Try again.");
    const seasonIds = (seasons ?? []).map((row: any) => row.id);
    const entrantsBySeason = new Map<string, number>();
    if (seasonIds.length) {
      const formats = new Map((leagues ?? []).map((row: any) => [row.id, row.format]));
      const seasonRows = (seasons ?? []) as Array<{ id: string; league_id: string }>;
      const [teamResult, flexResult] = await Promise.all([
        supabaseAdmin.from("league_teams").select("season_id").in("season_id", seasonIds).eq("status", "confirmed"),
        supabaseAdmin.from("flex_players").select("season_id").in("season_id", seasonIds).eq("status", "active"),
      ]);
      if (teamResult.error || flexResult.error) throw new Error("Could not load competition entry counts. Try again.");
      for (const [leagueId, format] of formats) {
        const selectedSeasons = seasonRows.filter((row) => row.league_id === leagueId);
        const counts = countCompetitionEntrantsBySeason(
          String(format ?? ""), selectedSeasons,
          teamResult.data ?? [], flexResult.data ?? [],
        );
        for (const [seasonId, count] of counts) entrantsBySeason.set(seasonId, count);
      }
    }
    const seasonsByLeague = new Map<string, number>();
    for (const season of seasons ?? []) seasonsByLeague.set(season.league_id, (seasonsByLeague.get(season.league_id) ?? 0) + 1);
    const leagueBySeason = new Map((seasons ?? []).map((season: any) => [season.id, season.league_id]));
    const entrantsByLeague = new Map<string, number>();
    for (const [seasonId, count] of entrantsBySeason) {
      const leagueId = leagueBySeason.get(seasonId);
      if (leagueId) entrantsByLeague.set(leagueId, (entrantsByLeague.get(leagueId) ?? 0) + count);
    }
    return {
      leagues: (leagues ?? []).map((row: any) => ({
        ...row,
        seasonCount: seasonsByLeague.get(row.id) ?? 0,
        entryCount: entrantsByLeague.get(row.id) ?? 0,
      })),
      isAdmin: role === "admin" || role === "super_admin",
    };
  });

export const staffGetLeague = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ leagueId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };
    await requireCompetitionStaff(supabase, userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [{ data: league, error: leagueError }, { data: seasons, error: seasonError }, { data: divisions, error: divisionError }] = await Promise.all([
      supabaseAdmin.from("leagues").select("*").eq("id", data.leagueId).maybeSingle(),
      supabaseAdmin.from("league_seasons").select("id,name,starts_at,ends_at,entry_fee_cents,currency,max_teams,status,is_hidden,registration_open,code_of_conduct_md,created_at").eq("league_id", data.leagueId).order("created_at", { ascending: false }),
      supabaseAdmin.from("league_divisions").select("id,code,name,min_rating,max_rating,sort").eq("league_id", data.leagueId).order("sort"),
    ]);
    if (leagueError || seasonError || divisionError) throw new Error("Could not load this league. Try again.");
    if (!league) throw new Error("League not found.");
    const seasonRows = (seasons ?? []) as Array<{ id: string }>;
    const seasonIds = seasonRows.map((row) => row.id);
    const entrantsBySeason = new Map<string, number>();
    if (seasonIds.length) {
      const [teamResult, flexResult] = await Promise.all([
        supabaseAdmin.from("league_teams").select("season_id").in("season_id", seasonIds).eq("status", "confirmed"),
        supabaseAdmin.from("flex_players").select("season_id").in("season_id", seasonIds).eq("status", "active"),
      ]);
      if (teamResult.error || flexResult.error) throw new Error("Could not load competition entry counts. Try again.");
      const counts = countCompetitionEntrantsBySeason(league.format, seasonRows, teamResult.data ?? [], flexResult.data ?? []);
      for (const [seasonId, count] of counts) entrantsBySeason.set(seasonId, count);
    }
    return {
      league,
      seasons: (seasons ?? []).map((row: any) => ({ ...row, entryCount: entrantsBySeason.get(row.id) ?? 0 })),
      divisions: divisions ?? [],
    };
  });

const leaguePatch = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  sport: z.string().trim().min(2).max(40).optional(),
  city: z.string().trim().max(80).nullable().optional(),
  region: z.string().trim().max(80).nullable().optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  logo_url: z.string().url().nullable().optional(),
}).strict();
const seasonPatch = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  starts_at: z.string().datetime().nullable().optional(),
  ends_at: z.string().datetime().nullable().optional(),
  max_teams: z.number().int().min(2).max(256).optional(),
  code_of_conduct_md: z.string().max(8000).nullable().optional(),
}).strict();

export const staffUpdateLeague = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ leagueId: z.string().uuid(), patch: leaguePatch }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };
    await requireCompetitionStaff(supabase, userId);
    return lifecycleRpc({ action: "league.update", targetType: "league", targetId: data.leagueId, actorId: userId, patch: data.patch });
  });

export const staffUpdateSeason = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ seasonId: z.string().uuid(), patch: seasonPatch }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };
    await requireCompetitionStaff(supabase, userId);
    return lifecycleRpc({ action: "season.update", targetType: "season", targetId: data.seasonId, actorId: userId, patch: data.patch });
  });

const entryPriceInput = z.object({
  seasonId: z.string().uuid(),
  entryFeeCents: z.number().int().min(0),
  /** The stored price the staff member saw. If the stored price has moved, the write is refused. */
  expectedEntryFeeCents: z.number().int().min(0),
}).strict();

/** Entry price applies to future payments only: paid and pending entries keep the amount they were given. */
export const staffSetSeasonEntryPrice = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => entryPriceInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };
    await requireCompetitionStaff(supabase, userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const snapshot = await readLifecycleSnapshot(supabaseAdmin, "season", data.seasonId);
    return lifecycleRpc({
      action: "season.price.update",
      targetType: "season",
      targetId: data.seasonId,
      actorId: userId,
      patch: { entry_fee_cents: data.entryFeeCents },
      expectedState: {
        row: { ...snapshot.row, entry_fee_cents: data.expectedEntryFeeCents },
        parent: snapshot.parent,
      },
    });
  });

const seasonLifecycleAction = z.enum([
  "league.hide", "league.show", "league.archive",
  "season.hide", "season.show", "season.archive", "season.registration.open", "season.registration.close", "season.reopen",
]);
export const staffManageLifecycle = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ action: seasonLifecycleAction, targetId: z.string().uuid(), reason: z.string().trim().max(500).optional() }).strict().parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };
    await requireCompetitionStaff(supabase, userId);
    if (data.action === "season.reopen") {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const snapshot = await readLifecycleSnapshot(supabaseAdmin, "season", data.targetId);
      const decision = seasonReopenDecision({
        seasonStatus: String(snapshot.row.status ?? ""),
        seasonHidden: snapshot.row.is_hidden === true,
        leagueStatus: String(snapshot.parent?.status ?? ""),
        leagueHidden: snapshot.parent?.is_hidden === true,
        reason: data.reason,
      });
      if (!decision.allowed) throw new Error(decision.reason);
    }
    const targetType = data.action.startsWith("league.") ? "league" : "season";
    return lifecycleRpc({ action: data.action, targetType, targetId: data.targetId, actorId: userId, reason: data.reason });
  });

export const staffPreviewLeagueDelete = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ leagueId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };
    await requireCompetitionStaff(supabase, userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: counts, error } = await (supabaseAdmin as any).rpc("league_delete_counts", { p_league_id: data.leagueId });
    if (error) throw new Error("Could not check whether this league can be deleted.");
    return { counts, decision: leagueDeleteDecision({
      seasonCount: Number(counts?.season_count ?? 0),
      paidEntryCount: Number(counts?.paid_entry_count ?? 0),
      pendingEntryCount: Number(counts?.pending_entry_count ?? 0),
      activeTeamEntryCount: Number(counts?.active_team_entry_count ?? 0),
      activeFlexEntryCount: Number(counts?.active_flex_entry_count ?? 0),
      playedFixtureCount: Number(counts?.played_fixture_count ?? 0),
      scheduledFixtureCount: Number(counts?.scheduled_fixture_count ?? 0),
      playedFlexMatchCount: Number(counts?.played_flex_match_count ?? 0),
      openFlexMatchCount: Number(counts?.open_flex_match_count ?? 0),
      honourRecordCount: Number(counts?.honour_record_count ?? 0),
      historyRecordCount: Number(counts?.history_record_count ?? 0),
    }) };
  });

export const staffDeleteLeague = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ leagueId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };
    await requireCompetitionStaff(supabase, userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: result, error } = await (supabaseAdmin as any).rpc("delete_league_if_unused", { p_league_id: data.leagueId, p_actor_id: userId });
    if (error) throw new Error("Could not delete this league. Nothing changed.");
    return result;
  });

export const staffPreviewSeasonDelete = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ seasonId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };
    await requireCompetitionStaff(supabase, userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: counts, error } = await (supabaseAdmin as any).rpc("season_delete_counts", { p_season_id: data.seasonId });
    if (error) throw new Error("Could not check whether this season can be deleted. Try again.");
    const snapshot = await readLifecycleSnapshot(supabaseAdmin, "season", data.seasonId);
    return {
      counts,
      // The confirm call sends this back so the database re-checks the same record under lock.
      expectedState: serializableState(snapshot),
      decision: leagueDeleteDecision({
        seasonCount: 0,
        paidEntryCount: Number(counts?.paid_entry_count ?? 0),
        pendingEntryCount: Number(counts?.pending_entry_count ?? 0),
        activeTeamEntryCount: Number(counts?.active_team_entry_count ?? 0),
        activeFlexEntryCount: Number(counts?.active_flex_entry_count ?? 0),
        playedFixtureCount: Number(counts?.played_fixture_count ?? 0),
        scheduledFixtureCount: Number(counts?.scheduled_fixture_count ?? 0),
        playedFlexMatchCount: Number(counts?.played_flex_match_count ?? 0),
        openFlexMatchCount: Number(counts?.open_flex_match_count ?? 0),
        honourRecordCount: Number(counts?.honour_record_count ?? 0),
        historyRecordCount: Number(counts?.history_record_count ?? 0),
      }),
    };
  });

/** Database values in these records are JSON primitives; the server-function contract needs that spelled out. */
const serializablePrimitive = z.union([z.string(), z.number(), z.boolean(), z.null()]);
type SerializableRecord = Record<string, z.infer<typeof serializablePrimitive>>;

/** The record the staff member saw in the preview. Required on confirm so a changed season is refused. */
const seasonExpectedState = z.object({
  row: z.record(serializablePrimitive),
  parent: z.record(serializablePrimitive),
});

function serializableState(snapshot: { row: Record<string, unknown>; parent: Record<string, unknown> | null }): {
  row: SerializableRecord;
  parent: SerializableRecord | null;
} {
  return {
    row: snapshot.row as SerializableRecord,
    parent: snapshot.parent as SerializableRecord | null,
  };
}

export const staffDeleteSeason = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ seasonId: z.string().uuid(), expectedState: seasonExpectedState }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };
    await requireCompetitionStaff(supabase, userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: result, error } = await (supabaseAdmin as any).rpc("delete_season_if_unused", {
      p_season_id: data.seasonId,
      p_actor_id: userId,
      p_expected_state: data.expectedState,
    });
    if (error) throw new Error("Could not delete this season. Nothing changed.");
    return result;
  });
