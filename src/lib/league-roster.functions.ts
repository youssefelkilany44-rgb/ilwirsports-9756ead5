/**
 * Team League rosters and matchday squads.
 *
 * Before migration 20260831050000 a Team League team was a name and a captain
 * id — there was no roster anywhere in either competition product, so nothing
 * a score sheet, a substitution or a discipline record could attach to.
 *
 * Two levels:
 *   - the season roster  (`league_team_players`) — who is registered
 *   - the matchday squad (`league_fixture_squads`) — who is named for a fixture
 *
 * The lock is enforced by the database trigger, not here. These functions
 * surface the same rule early so a captain is told rather than refused, and
 * fail closed when the write is denied.
 *
 * `as any` on the query builders: the generated Supabase types are a snapshot
 * that predates this migration, so the new tables resolve to SelectQueryError.
 * Same cast the listing_kind reads in clubs.functions.ts already use.
 */
import { createServerFn } from "@tanstack/react-start";
import { searchConnectedPlayers } from "@/lib/league-roster-eligibility";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { SQUAD_POSITIONS, squadLockState } from "@/lib/league-roster";
import { rosterRule } from "@/lib/roster-rules";
import { playFormatSpec, type PlayFormatSpec } from "@/lib/play-format";

const PositionSchema = z.enum(["GK", "DEF", "MID", "FWD"]);

export const ROSTER_FORBIDDEN_MESSAGE =
  "Only the team captain or the league organizer can change this roster.";

type TeamContext = {
  teamId: string;
  seasonId: string;
  captainUserId: string;
  organizerId: string | null;
  organizerUserId: string | null;
  /** The league's squad rules, or null for a sport that has no squad shape. */
  formatSpec: PlayFormatSpec | null;
  /** League sport slug for FR-050 roster-size rules (may be null). */
  sport: string | null;
};

async function loadTeamContext(supabase: any, teamId: string): Promise<TeamContext> {
  const { data: teamRows, error: teamErr } = await (supabase as any).rpc(
    "list_public_league_teams",
    { _team_ids: [teamId] },
  );
  if (teamErr) throw new Error(teamErr.message);
  const team = (teamRows as any[])?.[0];
  if (!team) throw new Error("Team not found");

  const { data: seasonData } = await (supabase as any)
    .from("league_seasons")
    .select("league_id, leagues(organizer_id, organizer_user_id, sport, play_format)")
    .eq("id", team.season_id)
    .maybeSingle();

  const league = (seasonData as any)?.leagues ?? null;
  return {
    teamId: team.id,
    seasonId: team.season_id,
    captainUserId: team.captain_user_id,
    organizerId: league?.organizer_id ?? null,
    organizerUserId: league?.organizer_user_id ?? null,
    formatSpec: playFormatSpec(league?.sport ?? null, league?.play_format ?? null),
    sport: (league?.sport ?? null) as string | null,
  };
}

/** Captain, league organizer, or platform admin. Anyone else is refused. */
async function assertRosterManager(supabase: any, userId: string, ctx: TeamContext) {
  if (ctx.captainUserId === userId) return;
  if (ctx.organizerId === userId || ctx.organizerUserId === userId) return;
  const { data: isAdmin } = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
  if (isAdmin === true) return;
  throw new Error(ROSTER_FORBIDDEN_MESSAGE);
}

// ─── Season roster ──────────────────────────────────────────────────────────

export const listTeamRoster = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ team_id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const ctx = await loadTeamContext(supabase, data.team_id);
    const { data: rows, error } = await ((supabase as any).from("league_team_players"))
      .select("id, user_id, shirt_number, position, created_at")
      .eq("team_id", data.team_id)
      .order("shirt_number", { ascending: true, nullsFirst: false });
    if (error) throw new Error(error.message);

    // Two-step profile fetch. league_team_players.user_id has a foreign key to
    // auth.users, NOT to profiles, so the old PostgREST embed
    // `profiles:profiles(...)` failed with PGRST200 ("Could not find a
    // relationship between 'league_team_players' and 'profiles'") and the whole
    // Team HQ page collapsed to "Something went wrong". Fetch the roster, then
    // the profiles for exactly those user ids, and merge in code. Do NOT add an
    // FK to profiles — auth.users is the real parent.
    const playerRows = (rows ?? []) as Array<{
      id: string;
      user_id: string;
      shirt_number: number | null;
      position: string | null;
      created_at: string | null;
    }>;
    const rosterUserIds = Array.from(new Set(playerRows.map((r) => r.user_id)));
    const { data: profileRows } = rosterUserIds.length
      ? await supabase
          .from("profiles")
          .select("id, display_name, avatar_url")
          .in("id", rosterUserIds)
      : { data: [] as any[] };
    const profileById = new Map(
      (profileRows ?? []).map((p: any) => [
        p.id as string,
        {
          display_name: (p.display_name ?? null) as string | null,
          avatar_url: (p.avatar_url ?? null) as string | null,
        },
      ]),
    );

    return {
      players: playerRows.map((r) => ({
        id: r.id,
        user_id: r.user_id,
        shirt_number: r.shirt_number,
        position: r.position,
        profiles:
          (profileById.get(r.user_id) as
            | { display_name: string | null; avatar_url: string | null }
            | undefined) ?? null,
      })),
      captainUserId: ctx.captainUserId,
      formatSpec: ctx.formatSpec,
      canManage:
        ctx.captainUserId === userId ||
        ctx.organizerId === userId ||
        ctx.organizerUserId === userId,
    };
  });

export const addRosterPlayer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        team_id: z.string().uuid(),
        user_id: z.string().uuid(),
        shirt_number: z.number().int().min(0).max(99).nullable().optional(),
        position: PositionSchema.nullable().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const ctx = await loadTeamContext(supabase, data.team_id);
    await assertRosterManager(supabase, userId, ctx);

    // One player, one team per season: refuse a player already rostered on a
    // DIFFERENT team in this season. Roster SELECT is authenticated-wide, so
    // this check sees across teams; the within-team duplicate stays on the
    // UNIQUE(team_id, user_id) index mapped below.
    //
    // Resolve the seasons through the SECURITY DEFINER RPC, not an embed:
    // league_teams' only SELECT policy is "captain reads own", so the old
    // `league_teams!inner(season_id)` embed was filtered out for a player on
    // another captain's team and the clash went unseen. The DB trigger
    // (20261008230000) is the backstop for any path that skips this check.
    const { data: myTeamRows } = await ((supabase as any).from("league_team_players"))
      .select("team_id")
      .eq("user_id", data.user_id);
    const otherTeamIds = Array.from(
      new Set(
        ((myTeamRows ?? []) as Array<{ team_id: string }>)
          .map((r) => r.team_id)
          .filter((id) => id && id !== data.team_id),
      ),
    );
    if (otherTeamIds.length > 0) {
      const { listPublicLeagueTeams } = await import("@/lib/public-league-teams");
      const otherTeams = await listPublicLeagueTeams(supabase, { _team_ids: otherTeamIds });
      if (otherTeams.some((t) => t.season_id === ctx.seasonId)) {
        throw new Error("already_on_another_team: one player, one team per season.");
      }
    }

    // Roster MAX (FR-050) at add time: count + newcomer vs the sport rule.
    // MIN is not enforced here — a roster grows toward it; registration and
    // the match sheet enforce fieldability, not the add button.
    const { count: rosterCount } = await ((supabase as any).from("league_team_players"))
      .select("id", { count: "exact", head: true })
      .eq("team_id", data.team_id);
    const maxRule = rosterRule(ctx.sport);
    if ((rosterCount ?? 0) + 1 > maxRule.max) {
      throw new Error(
        `${maxRule.sport} allows at most ${maxRule.max} players (${maxRule.label})`,
      );
    }

    const { error } = await ((supabase as any).from("league_team_players")).insert({
      team_id: data.team_id,
      user_id: data.user_id,
      shirt_number: data.shirt_number ?? null,
      position: data.position ?? null,
      added_by: userId,
    });
    if (error) {
      // The partial unique index on (team_id, shirt_number) is the likeliest
      // failure, and "duplicate key" tells a captain nothing.
      if (/league_team_players_shirt_uniq/.test(error.message)) {
        throw new Error(`Shirt number ${data.shirt_number} is already taken in this squad.`);
      }
      // Backstop trigger (20261008230000) fired for a cross-team duplicate the
      // app-level check could not see.
      if (/player_already_on_another_team/.test(error.message)) {
        throw new Error("already_on_another_team: one player, one team per season.");
      }
      if (/roster_player_not_connected/.test(error.message)) {
        throw new Error("You can only add your friends or clubmates to a team.");
      }
      if (/duplicate key/i.test(error.message)) {
        throw new Error("That player is already on this roster.");
      }
      throw new Error(error.message);
    }
    return { ok: true };
  });

export const updateRosterPlayer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        team_id: z.string().uuid(),
        user_id: z.string().uuid(),
        shirt_number: z.number().int().min(0).max(99).nullable(),
        position: PositionSchema.nullable(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const ctx = await loadTeamContext(supabase, data.team_id);
    await assertRosterManager(supabase, userId, ctx);

    const { error, count } = await ((supabase as any).from("league_team_players"))
      .update(
        { shirt_number: data.shirt_number, position: data.position },
        { count: "exact" },
      )
      .eq("team_id", data.team_id)
      .eq("user_id", data.user_id);
    if (error) {
      if (/league_team_players_shirt_uniq/.test(error.message)) {
        throw new Error(`Shirt number ${data.shirt_number} is already taken in this squad.`);
      }
      throw new Error(error.message);
    }
    // Fail closed: an RLS-denied update reports zero rows, not an error.
    if (count !== 1) throw new Error(ROSTER_FORBIDDEN_MESSAGE);
    return { ok: true };
  });

export const removeRosterPlayer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ team_id: z.string().uuid(), user_id: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const ctx = await loadTeamContext(supabase, data.team_id);
    // A player may always take themselves off; anyone else needs the role.
    if (data.user_id !== userId) await assertRosterManager(supabase, userId, ctx);
    // The captain is the one person who cannot leave their own roster — the
    // team would then have nobody accountable for it.
    if (data.user_id === ctx.captainUserId) {
      throw new Error("The captain stays on their own roster. Transfer the team first.");
    }

    const { error } = await ((supabase as any).from("league_team_players"))
      .delete()
      .eq("team_id", data.team_id)
      .eq("user_id", data.user_id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const transferTeamCaptain = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ team_id: z.string().uuid(), new_captain_user_id: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const ctx = await loadTeamContext(supabase, data.team_id);
    await assertRosterManager(supabase, userId, ctx);
    if (ctx.captainUserId === data.new_captain_user_id) return { ok: true, changed: false };

    const { data: rostered } = await ((supabase as any).from("league_team_players"))
      .select("user_id")
      .eq("team_id", data.team_id)
      .eq("user_id", data.new_captain_user_id)
      .maybeSingle();
    if (!rostered) throw new Error("The new captain must be on this team roster first.");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("league_teams")
      .update({ captain_user_id: data.new_captain_user_id })
      .eq("id", data.team_id)
      .eq("captain_user_id", ctx.captainUserId);
    if (error) throw new Error(error.message);
    return { ok: true, changed: true };
  });

// ─── Matchday squad ─────────────────────────────────────────────────────────

export const getFixtureSquad = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ fixture_id: z.string().uuid(), team_id: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: fixture } = await ((supabase as any).from("league_fixtures"))
      .select(
        "id, scheduled_at, status, home_team_id, away_team_id, home_squad_locked_at, away_squad_locked_at",
      )
      .eq("id", data.fixture_id)
      .maybeSingle();
    if (!fixture) throw new Error("Fixture not found");

    const isHome = (fixture as any).home_team_id === data.team_id;
    const isAway = (fixture as any).away_team_id === data.team_id;
    if (!isHome && !isAway) throw new Error("That team is not playing in this fixture");
    const lockedAt = isHome
      ? (fixture as any).home_squad_locked_at
      : (fixture as any).away_squad_locked_at;

    const [{ data: squad }, ctx] = await Promise.all([
      ((supabase as any).from("league_fixture_squads"))
        .select("user_id, is_starter")
        .eq("fixture_id", data.fixture_id)
        .eq("team_id", data.team_id),
      loadTeamContext(supabase, data.team_id),
    ]);

    return {
      scheduledAt: (fixture as any).scheduled_at as string | null,
      lockedAt: (lockedAt ?? null) as string | null,
      lock: squadLockState({ scheduledAt: (fixture as any).scheduled_at, lockedAt }),
      formatSpec: ctx.formatSpec,
      squad: (squad ?? []) as Array<{ user_id: string; is_starter: boolean }>,
      canManage:
        ctx.captainUserId === userId ||
        ctx.organizerId === userId ||
        ctx.organizerUserId === userId,
    };
  });

/**
 * Replace the named squad for one team in one fixture.
 *
 * Sent whole rather than as add/remove deltas: a captain edits a team sheet,
 * not a diff, and a whole-sheet write cannot leave the squad half-applied if
 * the lock lands mid-edit.
 */
export const setFixtureSquad = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        fixture_id: z.string().uuid(),
        team_id: z.string().uuid(),
        players: z
          .array(z.object({ user_id: z.string().uuid(), is_starter: z.boolean().default(true) }))
          .max(40),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const ctx = await loadTeamContext(supabase, data.team_id);
    await assertRosterManager(supabase, userId, ctx);

    const { data: fixture } = await ((supabase as any).from("league_fixtures"))
      .select("id, scheduled_at, home_team_id, away_team_id, home_squad_locked_at, away_squad_locked_at")
      .eq("id", data.fixture_id)
      .maybeSingle();
    if (!fixture) throw new Error("Fixture not found");
    const isHome = (fixture as any).home_team_id === data.team_id;
    const isAway = (fixture as any).away_team_id === data.team_id;
    if (!isHome && !isAway) throw new Error("That team is not playing in this fixture");

    const lockedAt = isHome
      ? (fixture as any).home_squad_locked_at
      : (fixture as any).away_squad_locked_at;
    const lock = squadLockState({ scheduledAt: (fixture as any).scheduled_at, lockedAt });
    // The trigger refuses this too. Checking here turns a raw Postgres error
    // into the sentence the captain needs.
    if (lock.locked) {
      throw new Error(
        lock.reason === "captain_locked"
          ? "This squad is locked. Ask the organizer to reopen it."
          : "Squads lock 2 hours before kick-off — this one is closed.",
      );
    }

    // Everyone named must be on the season roster. The trigger enforces this
    // row by row; checking the set up front names the first offender instead.
    const ids = Array.from(new Set(data.players.map((p) => p.user_id)));
    if (ids.length > 0) {
      const { data: roster } = await ((supabase as any).from("league_team_players"))
        .select("user_id")
        .eq("team_id", data.team_id)
        .in("user_id", ids);
      const known = new Set((roster ?? []).map((r: any) => r.user_id));
      const stranger = ids.find((id) => !known.has(id));
      if (stranger) throw new Error("Everyone named has to be on the team roster first.");
    }

    const { error: delErr } = await ((supabase as any).from("league_fixture_squads"))
      .delete()
      .eq("fixture_id", data.fixture_id)
      .eq("team_id", data.team_id);
    if (delErr) throw new Error(delErr.message);

    if (ids.length > 0) {
      const rows = data.players.map((p) => ({
        fixture_id: data.fixture_id,
        team_id: data.team_id,
        user_id: p.user_id,
        is_starter: p.is_starter,
      }));
      const { error } = await ((supabase as any).from("league_fixture_squads")).insert(rows);
      if (error) throw new Error(error.message);
    }
    return { ok: true, named: ids.length };
  });

export const lockFixtureSquad = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ fixture_id: z.string().uuid(), team_id: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const ctx = await loadTeamContext(supabase, data.team_id);
    await assertRosterManager(supabase, userId, ctx);

    // SECURITY DEFINER RPC: it re-checks the caller and sets the column that
    // matches the side this team is playing on. Requires 20260831050000.
    const { data: lockedAt, error } = await supabase.rpc("lock_league_fixture_squad" as never, {
      _fixture_id: data.fixture_id,
      _team_id: data.team_id,
    } as never);
    if (error) throw new Error(error.message);
    return { ok: true, lockedAt: (lockedAt ?? null) as string | null };
  });

/** Organizer-only. Reopens a squad a captain locked too early. */
export const reopenFixtureSquad = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ fixture_id: z.string().uuid(), team_id: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const ctx = await loadTeamContext(supabase, data.team_id);
    const isOrganizer = ctx.organizerId === userId || ctx.organizerUserId === userId;
    if (!isOrganizer) {
      const { data: isAdmin } = await supabase.rpc("has_role", {
        _user_id: userId,
        _role: "admin",
      });
      if (isAdmin !== true) throw new Error("Only the organizer can reopen a locked squad.");
    }

    const { data: fixture } = await ((supabase as any).from("league_fixtures"))
      .select("home_team_id, away_team_id")
      .eq("id", data.fixture_id)
      .maybeSingle();
    if (!fixture) throw new Error("Fixture not found");
    const isHome = (fixture as any).home_team_id === data.team_id;
    if (!isHome && (fixture as any).away_team_id !== data.team_id) {
      throw new Error("That team is not playing in this fixture");
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await ((supabaseAdmin as any).from("league_fixtures"))
      .update(isHome ? { home_squad_locked_at: null } : { away_squad_locked_at: null })
      .eq("id", data.fixture_id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export { SQUAD_POSITIONS };

/**
 * Find a player to add to a roster.
 *
 * Reuses the same sanitised LIKE the chat search uses (postgrest-like.ts), and
 * projects only the three columns the `authenticated` role is granted on
 * profiles plus the tier chip — widening this select to a revoked column would
 * reject the whole query with "permission denied".
 */
export const searchRosterCandidates = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ team_id: z.string().uuid(), q: z.string().trim().max(60) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const raw = data.q.trim();
    if (raw.length < 2) return { players: [] };

    const ctx = await loadTeamContext(supabase, data.team_id);
    await assertRosterManager(supabase, userId, ctx);

    const { likeContains } = await import("@/lib/postgrest-like");
    const like = likeContains(raw);
    const handleLike = likeContains(raw.replace(/^@/, ""));

    // A captain may roster only friends and clubmates (database trigger), so
    // only they are offered. Organizers and admins search every player.
    const [{ data: found }, { data: existing }] = await Promise.all([
      ctx.captainUserId === userId
        ? searchConnectedPlayers(supabase as any, userId, like, handleLike).then((data) => ({ data }))
        : supabase
        .from("profiles")
        .select("id, display_name, username, avatar_url")
        .or(`display_name.ilike.${like},username.ilike.${handleLike}`)
        .limit(12),
      ((supabase as any).from("league_team_players"))
        .select("user_id")
        .eq("team_id", data.team_id),
    ]);

    const already = new Set((existing ?? []).map((r: any) => r.user_id));
    return {
      players: (found ?? [])
        .filter((p: any) => !already.has(p.id))
        .map((p: any) => ({
          id: p.id as string,
          display_name: (p.display_name ?? null) as string | null,
          username: (p.username ?? null) as string | null,
          avatar_url: (p.avatar_url ?? null) as string | null,
        })),
    };
  });
