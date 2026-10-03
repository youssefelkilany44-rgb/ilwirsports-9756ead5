/**
 * Postponing and voiding a league fixture.
 *
 * `league_fixture_status` has been ('scheduled','played','postponed','void')
 * since 20260617211958 and nothing has ever written the last two. A washed-out
 * matchday had no representation: the organizer could invent a result or leave
 * the fixture hanging forever.
 *
 * A postponement starts with the people it happens to — either captain files a
 * request with a reason, and the organizer decides. Voiding is the organizer's
 * alone: an abandoned match is a ruling, not a request.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const POSTPONE_ORGANIZER_ONLY_MESSAGE =
  "Only the league organizer can decide a postponement.";

type Fx = {
  id: string;
  season_id: string;
  status: string;
  homeTeamId: string;
  awayTeamId: string;
  homeCaptain: string | null;
  awayCaptain: string | null;
  organizerId: string | null;
  organizerUserId: string | null;
  leagueId: string | null;
  requestedBy: string | null;
  requestedAt: string | null;
  reason: string | null;
  decision: string | null;
};

async function loadFx(supabase: any, fixtureId: string): Promise<Fx> {
  const { data } = await (supabase as any)
    .from("league_fixtures")
    .select(
      "id, season_id, status, home_team_id, away_team_id, postpone_requested_by, postpone_requested_at, postpone_reason, postpone_decision, home:home_team_id(captain_user_id), away:away_team_id(captain_user_id), league_seasons(league_id, leagues(organizer_id, organizer_user_id))",
    )
    .eq("id", fixtureId)
    .maybeSingle();
  if (!data) throw new Error("Fixture not found");
  const row = data as any;
  const league = row?.league_seasons?.leagues ?? null;
  return {
    id: row.id,
    season_id: row.season_id,
    status: row.status,
    homeTeamId: row.home_team_id,
    awayTeamId: row.away_team_id,
    homeCaptain: row?.home?.captain_user_id ?? null,
    awayCaptain: row?.away?.captain_user_id ?? null,
    organizerId: league?.organizer_id ?? null,
    organizerUserId: league?.organizer_user_id ?? null,
    leagueId: row?.league_seasons?.league_id ?? null,
    requestedBy: row.postpone_requested_by ?? null,
    requestedAt: row.postpone_requested_at ?? null,
    reason: row.postpone_reason ?? null,
    decision: row.postpone_decision ?? null,
  };
}

async function assertOrganizer(supabase: any, userId: string, fx: Fx) {
  if (fx.organizerId === userId || fx.organizerUserId === userId) return;
  const { data: isAdmin } = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
  if (isAdmin === true) return;
  throw new Error(POSTPONE_ORGANIZER_ONLY_MESSAGE);
}

async function notifySafe(args: {
  userIds: (string | null)[];
  title: string;
  body: string;
  url: string;
  event: string;
  dedupeKey: string;
}) {
  try {
    const ids = Array.from(new Set(args.userIds.filter(Boolean) as string[]));
    if (ids.length === 0) return;
    const { notifyUsers } = await import("@/lib/notify.server");
    await notifyUsers({
      userIds: ids,
      category: "sessions",
      title: args.title,
      body: args.body,
      url: args.url,
      source: "league-postponement",
      event: args.event,
      dedupeKey: args.dedupeKey,
    });
  } catch (e) {
    console.warn("[league-postponement] notify failed", (e as Error).message);
  }
}

const consolePath = (leagueId: string | null) =>
  leagueId ? `/leagues/${leagueId}/console` : "/leagues";
const teamHqPath = (leagueId: string | null, teamId: string) =>
  leagueId ? `/leagues/${leagueId}/team/${teamId}` : "/leagues";

export const requestPostponement = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({ fixture_id: z.string().uuid(), reason: z.string().trim().min(2).max(500) })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const fx = await loadFx(supabase, data.fixture_id);

    const { error } = await supabase.rpc("request_league_fixture_postponement" as never, {
      _fixture_id: data.fixture_id,
      _reason: data.reason,
    } as never);
    if (error) throw new Error(error.message);

    await notifySafe({
      userIds: [fx.organizerId, fx.organizerUserId],
      title: "Postponement requested",
      body: "A captain asked to move a fixture. Approve it or decline.",
      url: consolePath(fx.leagueId) + "?tab=fixtures",
      event: "league_postpone_requested",
      dedupeKey: `league_postpone_requested:${data.fixture_id}`,
    });
    return { ok: true };
  });

export const decidePostponement = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({ fixture_id: z.string().uuid(), approve: z.boolean() })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const fx = await loadFx(supabase, data.fixture_id);
    await assertOrganizer(supabase, userId, fx);

    if (!fx.requestedAt || fx.decision) {
      throw new Error("There is no open postponement request on this fixture.");
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const patch: Record<string, unknown> = {
      postpone_decision: data.approve ? "approved" : "declined",
      postpone_decided_by: userId,
      postpone_decided_at: new Date().toISOString(),
    };
    if (data.approve) {
      // The match is off until it is given a new date. Clearing scheduled_at
      // is what stops the squad lock firing against a kick-off that will not
      // happen, and reopens both team sheets.
      patch.status = "postponed";
      patch.scheduled_at = null;
      patch.home_squad_locked_at = null;
      patch.away_squad_locked_at = null;
    }

    const { error } = await (supabaseAdmin as any)
      .from("league_fixtures")
      .update(patch)
      .eq("id", data.fixture_id);
    if (error) throw new Error(error.message);

    for (const [captain, teamId] of [
      [fx.homeCaptain, fx.homeTeamId],
      [fx.awayCaptain, fx.awayTeamId],
    ] as const) {
      if (!captain) continue;
      await notifySafe({
        userIds: [captain],
        title: data.approve ? "Fixture postponed" : "Postponement declined",
        body: data.approve
          ? "The organizer moved this match. A new kick-off will follow."
          : "The organizer kept this match on. Check the kick-off time.",
        url: teamHqPath(fx.leagueId, teamId),
        event: data.approve ? "league_postpone_approved" : "league_postpone_declined",
        dedupeKey: `league_postpone_decided:${data.fixture_id}:${captain}`,
      });
    }
    return { ok: true, status: data.approve ? "postponed" : fx.status };
  });

/**
 * Organizer only. An abandoned match is a ruling, not a request — and a void
 * fixture drops out of the standings on its own, because
 * recompute_league_standings counts only status='played'.
 */
export const voidFixture = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({ fixture_id: z.string().uuid(), reason: z.string().trim().min(2).max(500) })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const fx = await loadFx(supabase, data.fixture_id);
    await assertOrganizer(supabase, userId, fx);

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await (supabaseAdmin as any)
      .from("league_fixtures")
      .update({
        status: "void",
        void_reason: data.reason,
        // A void match has no result to keep, and keeping one would leave the
        // score sheet arguing with a fixture that never counted.
        home_score: null,
        away_score: null,
      })
      .eq("id", data.fixture_id);
    if (error) throw new Error(error.message);

    for (const [captain, teamId] of [
      [fx.homeCaptain, fx.homeTeamId],
      [fx.awayCaptain, fx.awayTeamId],
    ] as const) {
      if (!captain) continue;
      await notifySafe({
        userIds: [captain],
        title: "Fixture voided",
        body: data.reason,
        url: teamHqPath(fx.leagueId, teamId),
        event: "league_fixture_voided",
        dedupeKey: `league_fixture_voided:${data.fixture_id}:${captain}`,
      });
    }
    try {
      const { writeAdminAudit } = await import("@/lib/admin-audit.server");
      await writeAdminAudit({
        actorUserId: userId,
        action: "league.fixture_voided",
        targetTable: "league_fixtures",
        targetId: data.fixture_id,
        before: { status: fx.status },
        after: { status: "void", reason: data.reason },
      });
    } catch {
      /* audit is best-effort */
    }
    return { ok: true };
  });

/**
 * Spec 015 T073 — staff note to every confirmed squad in a season.
 * Organizer or platform admin only. One message, captains only, confirm-gated
 * in the UI; returns the recipient count so the operator sees what happened.
 */
export const notifySeasonCaptains = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({ season_id: z.string().uuid(), message: z.string().trim().min(2).max(500) })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: season } = await supabase
      .from("league_seasons")
      .select("id, league_id, leagues(organizer_id)")
      .eq("id", data.season_id)
      .maybeSingle();
    if (!season) throw new Error("Season not found");
    const organizerId = (season as any)?.leagues?.organizer_id as string | undefined;
    if (organizerId !== userId) {
      const { data: isAdmin } = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
      if (!isAdmin) throw new Error(POSTPONE_ORGANIZER_ONLY_MESSAGE);
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: teams, error } = await supabaseAdmin
      .from("league_teams")
      .select("captain_user_id")
      .eq("season_id", data.season_id)
      .eq("status", "confirmed");
    if (error) throw new Error(error.message);
    const captains = Array.from(
      new Set(((teams ?? []) as any[]).map((t) => t.captain_user_id).filter(Boolean)),
    ) as string[];
    await notifySafe({
      userIds: captains,
      title: "League notice",
      body: data.message,
      url: `/leagues/${(season as any).league_id}`,
      event: "league_staff_notice",
      dedupeKey: `league_staff_notice:${data.season_id}:${Date.now()}`,
    });
    try {
      const { writeAdminAudit } = await import("@/lib/admin-audit.server");
      await writeAdminAudit({
        actorUserId: userId,
        action: "league.season_notified",
        targetTable: "league_seasons",
        targetId: data.season_id,
        after: { recipients: captains.length },
      });
    } catch {
      /* audit is best-effort */
    }
    return { ok: true, recipients: captains.length };
  });

/** Open postponement requests across a season — the organizer's queue. */
export const listPostponementRequests = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ season_id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const { data: rows, error } = await (supabase as any)
      .from("league_fixtures")
      .select(
        "id, round, scheduled_at, postpone_reason, postpone_requested_at, postpone_requested_by, home:home_team_id(name), away:away_team_id(name)",
      )
      .eq("season_id", data.season_id)
      .not("postpone_requested_at", "is", null)
      .is("postpone_decision", null)
      .order("postpone_requested_at", { ascending: true });
    if (error) throw new Error(error.message);
    return { requests: rows ?? [] };
  });
