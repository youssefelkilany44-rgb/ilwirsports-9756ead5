/**
 * Admin-scoped league/season management server fns.
 *
 * Every fn re-checks has_role('admin') against the authenticated caller —
 * UI gating is not sufficient. Reuses createFlexLeague/createFlexSeason
 * for inserts; this module adds list / update / archive / delete.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Json } from "@/integrations/supabase/types";

/**
 * Best-effort audit writer — never throws, never blocks the mutation.
 * Loads supabaseAdmin lazily so this module stays client-bundle-safe.
 */
async function audit(args: {
  actorUserId: string;
  action: string;
  targetTable: string;
  targetId: string;
  before: unknown;
  after: unknown;
  metadata?: Record<string, unknown>;
}) {
  try {
    const { writeAdminAudit } = await import("@/lib/admin-audit.server");
    await writeAdminAudit(args);
  } catch (e) {
    console.warn("[admin-leagues] audit failed", e);
  }
}

async function assertAdmin(supabase: any, userId: string) {
  const { data, error } = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
  if (error) throw new Error(`role_check_failed: ${error.message}`);
  if (!data) throw new Error("Forbidden: admin role required");
}

// ─── List ────────────────────────────────────────────────────────────────
export const adminListLeagues = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };
    await assertAdmin(supabase, userId);
    const { data: leagues, error } = await supabase
      .from("leagues")
      .select("id,name,slug,sport,format,status,is_hidden,city,region,created_at")
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);

    const ids = (leagues ?? []).map((l: any) => l.id);
    if (ids.length === 0) return { leagues: [] };

    const [{ data: seasons }, { data: players }] = await Promise.all([
      supabase.from("league_seasons").select("league_id").in("league_id", ids),
      supabase
        .from("flex_players")
        .select("season_id,league_seasons!inner(league_id)")
        .in("league_seasons.league_id", ids),
    ]);
    const seasonCount = new Map<string, number>();
    (seasons ?? []).forEach((s: any) =>
      seasonCount.set(s.league_id, (seasonCount.get(s.league_id) ?? 0) + 1),
    );

    // simpler player count: count flex_players per season then sum per league
    const { data: seasonsWithIds } = await supabase
      .from("league_seasons")
      .select("id,league_id")
      .in("league_id", ids);
    const seasonToLeague = new Map<string, string>();
    (seasonsWithIds ?? []).forEach((s: any) => seasonToLeague.set(s.id, s.league_id));
    const seasonIds = (seasonsWithIds ?? []).map((s: any) => s.id);
    const playerCount = new Map<string, number>();
    if (seasonIds.length > 0) {
      const { data: fp } = await supabase
        .from("flex_players")
        .select("season_id")
        .in("season_id", seasonIds);
      (fp ?? []).forEach((row: any) => {
        const leagueId = seasonToLeague.get(row.season_id);
        if (leagueId) playerCount.set(leagueId, (playerCount.get(leagueId) ?? 0) + 1);
      });
    }

    return {
      leagues: (leagues ?? []).map((l: any) => ({
        ...l,
        seasonCount: seasonCount.get(l.id) ?? 0,
        playerCount: playerCount.get(l.id) ?? 0,
      })),
    };
  });

// ─── Get one league + seasons + divisions ────────────────────────────────
export const adminGetLeague = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ leagueId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };
    await assertAdmin(supabase, userId);
    const [{ data: league }, { data: seasons }, { data: divisions }] = await Promise.all([
      supabase.from("leagues").select("*").eq("id", data.leagueId).maybeSingle(),
      supabase
        .from("league_seasons")
        .select(
          "id,name,starts_at,ends_at,entry_fee_cents,currency,max_teams,status,is_hidden,registration_open,code_of_conduct_md,created_at",
        )
        .eq("league_id", data.leagueId)
        .order("created_at", { ascending: false }),
      supabase
        .from("league_divisions")
        .select("id,code,name,min_rating,max_rating,sort")
        .eq("league_id", data.leagueId)
        .order("sort"),
    ]);
    if (!league) throw new Error("not_found");

    const seasonIds = (seasons ?? []).map((s: any) => s.id);
    const playersBySeason = new Map<string, number>();
    if (seasonIds.length > 0) {
      const { data: fp } = await supabase
        .from("flex_players")
        .select("season_id")
        .in("season_id", seasonIds);
      (fp ?? []).forEach((row: any) =>
        playersBySeason.set(row.season_id, (playersBySeason.get(row.season_id) ?? 0) + 1),
      );
    }
    return {
      league,
      seasons: (seasons ?? []).map((s: any) => ({
        ...s,
        playerCount: playersBySeason.get(s.id) ?? 0,
      })),
      divisions: divisions ?? [],
    };
  });

// ─── Update league ───────────────────────────────────────────────────────
type LifecycleRpcResult = {
  ok: boolean;
  target_type?: "league" | "season";
  target_id?: string;
  after?: Json;
  deleted?: boolean;
  counts?: Json;
  reason?: string;
  audit_failed?: boolean;
  trace_id?: string;
  message?: string;
};

async function callLeagueLifecycleRpc(input: {
  action: string;
  targetType: "league" | "season";
  targetId: string;
  actorId: string;
  patch?: Record<string, unknown>;
  reason?: string | null;
}): Promise<LifecycleRpcResult> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await (supabaseAdmin as any).rpc("manage_league_lifecycle", {
    p_action: input.action,
    p_target_type: input.targetType,
    p_target_id: input.targetId,
    p_actor_id: input.actorId,
    p_patch: input.patch ?? {},
    p_reason: input.reason ?? null,
  });
  if (error) throw new Error("Could not update the competition.");
  const payload = data as Partial<LifecycleRpcResult> | null;
  if (payload?.audit_failed) {
    return {
      ok: false,
      audit_failed: true,
      trace_id: typeof payload.trace_id === "string" ? payload.trace_id : "",
      message: "Could not record the audit. Nothing changed.",
    };
  }
  if (!payload?.ok) throw new Error(payload?.reason ?? "Lifecycle action was refused.");

  const result: LifecycleRpcResult = { ok: true };
  if (payload.target_type === "league" || payload.target_type === "season") result.target_type = payload.target_type;
  if (typeof payload.target_id === "string") result.target_id = payload.target_id;
  if (typeof payload.after === "object" && payload.after !== null) result.after = payload.after;
  if (typeof payload.deleted === "boolean") result.deleted = payload.deleted;
  if (typeof payload.counts === "object" && payload.counts !== null) result.counts = payload.counts;
  return result;
}

export const adminUpdateLeague = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({
      leagueId: z.string().uuid(),
      patch: z.object({
        name: z.string().trim().min(2).max(120).optional(),
        sport: z.string().trim().min(2).max(40).optional(),
        city: z.string().trim().max(80).nullable().optional(),
        region: z.string().trim().max(80).nullable().optional(),
        description: z.string().trim().max(2000).nullable().optional(),
        format: z.enum(["team", "flex_singles", "flex_doubles"]).optional(),
        logo_url: z.string().url().nullable().optional(),
      }).strict(),
    }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };
    await assertAdmin(supabase, userId);
    return callLeagueLifecycleRpc({ action: "league.update", targetType: "league", targetId: data.leagueId, actorId: userId, patch: data.patch });
  });

export const adminUpdateSeason = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({
      seasonId: z.string().uuid(),
      patch: z.object({
        name: z.string().trim().min(2).max(120).optional(),
        starts_at: z.string().datetime().nullable().optional(),
        ends_at: z.string().datetime().nullable().optional(),
        max_teams: z.number().int().min(2).max(256).optional(),
        code_of_conduct_md: z.string().max(8000).nullable().optional(),
      }).strict(),
    }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };
    await assertAdmin(supabase, userId);
    return callLeagueLifecycleRpc({ action: "season.update", targetType: "season", targetId: data.seasonId, actorId: userId, patch: data.patch });
  });

// Existing idempotent season-one definitions continue below.
export const SEASON1_SEED_LEAGUES = [
  {
    name: "KL Tennis Singles Flex League",
    slug: "kl-tennis-singles-flex-league-s1",
    sport: "tennis",
    format: "flex_singles" as const,
    city: "Kuala Lumpur",
    region: "Klang Valley",
    description:
      "Inaugural KL tennis singles flex league. Play ranked opponents on your schedule; Glicko-rated, divisions E/A/B/C/V.",
    season_name: "Season 1",
    entry_fee_cents: 3000,
  },
  {
    name: "Selangor Padel Doubles Flex League",
    slug: "selangor-padel-doubles-flex-league-s1",
    sport: "padel",
    format: "flex_doubles" as const,
    city: "Shah Alam",
    region: "Selangor",
    description:
      "Selangor-wide padel doubles flex league. Register a pair, climb your division across the season.",
    season_name: "Season 1",
    entry_fee_cents: 3000,
  },
  {
    name: "Subang Pickleball Flex League",
    slug: "subang-pickleball-flex-league-s1",
    sport: "pickleball",
    format: "flex_singles" as const,
    city: "Subang Jaya",
    region: "Selangor",
    description:
      "Subang pickleball flex league — singles ladder play with smart placement into E/A/B/C/V divisions.",
    season_name: "Season 1",
    entry_fee_cents: 3000,
  },
  {
    name: "PJ Badminton Singles Flex",
    slug: "pj-badminton-singles-ladder-s1",
    sport: "badminton",
    format: "flex_singles" as const,
    city: "Petaling Jaya",
    region: "Selangor",
    description:
      "Petaling Jaya badminton singles flex ladder. Challenge up, defend your rung, earn Honours XP.",
    season_name: "Season 1",
    entry_fee_cents: 3000,
  },
] as const;

// Division template mirrored from flex-leagues.functions DEFAULT_DIVISIONS
// (E/A/B/C/V with the same rating bands) so seeds match UI-created leagues.
const SEED_DIVISIONS = [
  { code: "E", name: "Elite", min_rating: 1800, max_rating: null, sort: 0 },
  { code: "A", name: "Division A", min_rating: 1600, max_rating: 1799, sort: 1 },
  { code: "B", name: "Division B", min_rating: 1400, max_rating: 1599, sort: 2 },
  { code: "C", name: "Division C", min_rating: null, max_rating: 1399, sort: 3 },
  { code: "V", name: "Veterans", min_rating: null, max_rating: null, sort: 4 },
];

export const seedSeasonOneLeagues = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };
    await assertAdmin(supabase, userId);

    const created: string[] = [];
    const skipped: string[] = [];
    let seasonsCreated = 0;

    for (const def of SEASON1_SEED_LEAGUES) {
      // Idempotency gate: slug is UNIQUE at DB level — look up before insert so
      // a partially-applied prior run resumes cleanly instead of erroring out.
      const { data: existing } = await supabase
        .from("leagues")
        .select("id")
        .eq("slug", def.slug)
        .maybeSingle();
      if (existing?.id) {
        // Ensure the league carries an open Season 1 row even if a previous
        // partial run created only the shell.
        const { count } = await supabase
          .from("league_seasons")
          .select("id", { count: "exact", head: true })
          .eq("league_id", existing.id);
        if ((count ?? 0) === 0) {
          const { error: sErr } = await supabase.from("league_seasons").insert({
            league_id: existing.id,
            name: def.season_name,
            entry_fee_cents: def.entry_fee_cents,
            currency: "MYR",
            max_teams: 32,
            status: "open",
            registration_open: true,
          });
          if (!sErr) seasonsCreated += 1;
        }
        skipped.push(def.slug);
        continue;
      }

      // organizer_id must reference auth.users; the calling admin becomes the
      // organizer of record for platform-owned leagues.
      const { data: league, error } = await supabase
        .from("leagues")
        .insert({
          name: def.name,
          slug: def.slug,
          sport: def.sport,
          city: def.city,
          region: def.region,
          description: def.description,
          organizer_id: userId,
          format: def.format,
          status: "active",
          // Public read policy requires review_status='approved' AND status<>'draft'.
          // Column default is 'approved' but stamp it explicitly so the seed can
          // never be silently hidden by a future default change.
          review_status: "approved",
        })
        .select("id")
        .single();
      if (error || !league) throw new Error(`seed_league_failed:${def.slug}: ${error?.message}`);

      // Same divisions contract as createFlexLeague (E/A/B/C/V).
      const { error: divErr } = await supabase.from("league_divisions").insert(
        SEED_DIVISIONS.map((d) => ({ ...d, league_id: league.id })),
      );
      if (divErr) throw new Error(`seed_divisions_failed:${def.slug}: ${divErr.message}`);

      const { error: sErr } = await supabase.from("league_seasons").insert({
        league_id: league.id,
        name: def.season_name,
        entry_fee_cents: def.entry_fee_cents,
        currency: "MYR",
        max_teams: 32,
        status: "open",
        registration_open: true,
      });
      if (sErr) throw new Error(`seed_season_failed:${def.slug}: ${sErr.message}`);

      created.push(def.slug);
      seasonsCreated += 1;

      await audit({
        actorUserId: userId,
        action: "league.seed_season_one",
        targetTable: "leagues",
        targetId: league.id as string,
        before: null,
        after: null,
        metadata: {
          slug: def.slug,
          sport: def.sport,
          format: def.format,
          entry_fee_cents: def.entry_fee_cents,
        },
      });
    }

    return {
      created,
      skipped,
      totalLeagues: SEASON1_SEED_LEAGUES.length,
      seasonsCreated,
    };
  });

// ─── Archive league (soft) ───────────────────────────────────────────────
export const adminManageLeagueLifecycle = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    action: z.enum([
      "league.hide", "league.show", "league.archive", "season.hide", "season.show", "season.archive",
      "season.registration.open", "season.registration.close", "season.reopen",
    ]),
    targetType: z.enum(["league", "season"]),
    targetId: z.string().uuid(),
    reason: z.string().trim().max(500).optional(),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };
    await assertAdmin(supabase, userId);
    return callLeagueLifecycleRpc({ action: data.action, targetType: data.targetType, targetId: data.targetId, actorId: userId, reason: data.reason });
  });

export const adminPreviewLeagueDelete = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ leagueId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };
    await assertAdmin(supabase, userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: raw, error } = await (supabaseAdmin as any).rpc("league_delete_counts", { p_league_id: data.leagueId });
    if (error) throw new Error(error.message);
    const counts = raw as Record<string, number>;
    const { leagueDeleteDecision } = await import("@/lib/leagues/league-delete-guard");
    const decision = leagueDeleteDecision({
      seasonCount: Number(counts.season_count ?? 0),
      paidEntryCount: Number(counts.paid_entry_count ?? 0),
      pendingEntryCount: Number(counts.pending_entry_count ?? 0),
      playedFixtureCount: Number(counts.played_fixture_count ?? 0),
      playedFlexMatchCount: Number(counts.played_flex_match_count ?? 0),
    });
    return { counts, decision };
  });

export const adminDeleteLeague = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ leagueId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };
    await assertAdmin(supabase, userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: result, error } = await (supabaseAdmin as any).rpc("delete_league_if_unused", {
      p_league_id: data.leagueId,
      p_actor_id: userId,
    });
    if (error) throw new Error(error.message);
    return result;
  });

export const adminArchiveLeague = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ leagueId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };
    await assertAdmin(supabase, userId);
    return callLeagueLifecycleRpc({ action: "league.archive", targetType: "league", targetId: data.leagueId, actorId: userId });
  });

/* --- archiveCompetitionTestData --------------------------------------- */
/**
 * Spec 015 T074 � audited archive for known test artifacts ("klklkk",
 * "klllll"). Preview lists every matching row; confirm withdraws entries
 * WITHOUT deletes (code never issues SQL deletes):
 *   - league_teams with a test name and zero played fixtures ? withdrawn;
 *   - tournament_registrations on test-named teams ? withdrawn.
 * Rows tied to played fixtures are SKIPPED with a reason � a name collision
 * with a real team must never rewrite history. tournament_teams rows have no
 * status column; leftovers are reported for the owner to clear in Phase D.
 * Admin only. Owner runs this in Phase D.
 */
const TEST_TEAM_NAMES = ["klklkk", "klllll"];

export const archiveCompetitionTestData = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({ confirm: z.boolean().default(false) })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };
    await assertAdmin(supabase, userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const lowered = TEST_TEAM_NAMES.map((n) => n.toLowerCase());
    const { data: leagueTeams, error: ltErr } = await supabaseAdmin
      .from("league_teams")
      .select("id, name, season_id, status")
      .in("status", ["pending_payment", "confirmed"]);
    if (ltErr) throw new Error(ltErr.message);
    const leagueHits = ((leagueTeams ?? []) as any[]).filter((t) =>
      lowered.includes(String(t.name ?? "").toLowerCase()),
    );

    const { data: tourTeams, error: ttErr } = await supabaseAdmin
      .from("tournament_teams")
      .select("id, name, tournament_id");
    if (ttErr) throw new Error(ttErr.message);
    const tourHits = ((tourTeams ?? []) as any[]).filter((t) =>
      lowered.includes(String(t.name ?? "").toLowerCase()),
    );
    const { data: tourRegs, error: trErr } = await supabaseAdmin
      .from("tournament_registrations")
      .select("id, team_id, status")
      .in("team_id", tourHits.map((t) => t.id))
      .in("status", ["pending_payment", "confirmed"]);
    if (trErr) throw new Error(trErr.message);

    // Protect history: teams with played fixtures are never touched.
    const { data: played } = await supabaseAdmin
      .from("league_fixtures")
      .select("home_team_id, away_team_id")
      .in("home_team_id", leagueHits.map((t) => t.id))
      .eq("status", "played");
    const playedIds = new Set<string>();
    for (const f of (played ?? []) as any[]) {
      if (f.home_team_id) playedIds.add(f.home_team_id);
      if (f.away_team_id) playedIds.add(f.away_team_id);
    }
    const awayPlayed = await supabaseAdmin
      .from("league_fixtures")
      .select("home_team_id, away_team_id")
      .in("away_team_id", leagueHits.map((t) => t.id))
      .eq("status", "played");
    for (const f of ((awayPlayed as any)?.data ?? []) as any[]) {
      if (f.home_team_id) playedIds.add(f.home_team_id);
      if (f.away_team_id) playedIds.add(f.away_team_id);
    }

    const preview = {
      league_teams: leagueHits.map((t) => ({
        id: t.id, name: t.name, status: t.status,
        action: playedIds.has(t.id) ? ("skip: played fixtures" as const) : ("withdraw" as const),
      })),
      tournament_teams: tourHits.map((t) => ({ id: t.id, name: t.name, note: "team rows have no status; registrations withdrawn below" })),
      tournament_registrations: ((tourRegs ?? []) as any[]).map((r) => ({ id: r.id, team_id: r.team_id, status: r.status, action: "withdraw" as const })),
    };
    if (!data.confirm) return { preview, archived: null };

    const withdrawnLeague: string[] = [];
    for (const t of leagueHits) {
      if (playedIds.has(t.id)) continue;
      const { error } = await supabaseAdmin
        .from("league_teams")
        .update({ status: "withdrawn" })
        .eq("id", t.id)
        .neq("status", "withdrawn");
      if (!error) withdrawnLeague.push(t.id);
    }
    const withdrawnRegs: string[] = [];
    for (const r of (tourRegs ?? []) as any[]) {
      const { error } = await supabaseAdmin
        .from("tournament_registrations")
        .update({ status: "withdrawn" })
        .eq("id", r.id)
        .neq("status", "withdrawn");
      if (!error) withdrawnRegs.push(r.id);
    }
    await audit({
      actorUserId: userId,
      action: "competition.test_data_archived",
      targetTable: "league_teams",
      targetId: "klklkk/klllll",
      before: preview,
      after: { withdrawnLeague, withdrawnRegs },
    });
    return {
      preview,
      archived: {
        withdrawn_league_teams: withdrawnLeague,
        withdrawn_registrations: withdrawnRegs,
        skipped_with_history: [...playedIds],
      },
    };
  });