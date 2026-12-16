/**
 * Two-sided sign-off on a Team League score sheet, and league MVP voting.
 *
 * A Flex match result has been two-sided since it shipped: reportFlexResult
 * puts it in `pending_confirm`, the opponent confirms or disputes, and a
 * dispute goes to the organizer. A Team League fixture had no equivalent —
 * whatever the organizer typed was the record and neither captain could say
 * otherwise.
 *
 * A team fixture has two sides, so "the opponent" is both captains: the sheet
 * is confirmed only once both have signed. Either can dispute, and a dispute
 * goes to the organizer exactly as a flex dispute does.
 *
 * The state transitions live in SECURITY DEFINER RPCs (20260831070000) because
 * a captain owns neither the fixture row nor the league, and RLS does not let
 * them update it. These functions are the door, the notifications, and the
 * translation from a Postgres exception into a sentence.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { SHEET_AUTO_CONFIRM_HOURS, type LeagueSheetStatus } from "@/lib/league-sheet";

export const SHEET_ORGANIZER_ONLY_MESSAGE =
  "Only the league organizer can submit or reopen a score sheet.";

type FixtureRow = {
  id: string;
  season_id: string;
  status: string;
  home_team_id: string;
  away_team_id: string;
  sheet_status: LeagueSheetStatus;
  home_sheet_confirmed_at: string | null;
  away_sheet_confirmed_at: string | null;
  sheet_dispute_note: string | null;
  organizerId: string | null;
  organizerUserId: string | null;
  leagueId: string | null;
  homeCaptain: string | null;
  awayCaptain: string | null;
};

async function loadFixture(supabase: any, fixtureId: string): Promise<FixtureRow> {
  const { data } = await (supabase as any)
    .from("league_fixtures")
    .select(
      "id, season_id, status, home_team_id, away_team_id, sheet_status, home_sheet_confirmed_at, away_sheet_confirmed_at, sheet_dispute_note, home:home_team_id(captain_user_id), away:away_team_id(captain_user_id), league_seasons(league_id, leagues(organizer_id, organizer_user_id))",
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
    home_team_id: row.home_team_id,
    away_team_id: row.away_team_id,
    sheet_status: (row.sheet_status ?? "draft") as LeagueSheetStatus,
    home_sheet_confirmed_at: row.home_sheet_confirmed_at ?? null,
    away_sheet_confirmed_at: row.away_sheet_confirmed_at ?? null,
    sheet_dispute_note: row.sheet_dispute_note ?? null,
    organizerId: league?.organizer_id ?? null,
    organizerUserId: league?.organizer_user_id ?? null,
    leagueId: row?.league_seasons?.league_id ?? null,
    homeCaptain: row?.home?.captain_user_id ?? null,
    awayCaptain: row?.away?.captain_user_id ?? null,
  };
}

async function assertOrganizer(supabase: any, userId: string, fx: FixtureRow) {
  if (fx.organizerId === userId || fx.organizerUserId === userId) return;
  const { data: isAdmin } = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
  if (isAdmin === true) return;
  throw new Error(SHEET_ORGANIZER_ONLY_MESSAGE);
}

async function notifySafe(args: {
  userIds: string[];
  title: string;
  body: string;
  url: string;
  event: string;
  dedupeKey: string;
}) {
  try {
    const ids = Array.from(new Set(args.userIds.filter(Boolean)));
    if (ids.length === 0) return;
    const { notifyUsers } = await import("@/lib/notify.server");
    await notifyUsers({
      userIds: ids,
      category: "sessions",
      title: args.title,
      body: args.body,
      url: args.url,
      source: "league-sheet-confirm",
      event: args.event,
      dedupeKey: args.dedupeKey,
    });
  } catch (e) {
    console.warn("[league-sheet] notify failed", (e as Error).message);
  }
}

const teamHqPath = (leagueId: string | null, teamId: string) =>
  leagueId ? `/leagues/${leagueId}/team/${teamId}` : "/leagues";

// ─── Organizer: submit for confirmation ─────────────────────────────────────

export const submitMatchSheet = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ fixture_id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const fx = await loadFixture(supabase, data.fixture_id);
    await assertOrganizer(supabase, userId, fx);

    if (fx.status !== "played") {
      throw new Error("Enter the result first — a sheet is confirmed against a played match.");
    }
    if (fx.sheet_status === "pending_confirm") {
      throw new Error("This sheet is already waiting on the captains.");
    }
    if (fx.sheet_status === "confirmed") {
      throw new Error("Both captains have already signed this sheet.");
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await (supabaseAdmin as any)
      .from("league_fixtures")
      .update({
        sheet_status: "pending_confirm",
        sheet_submitted_at: new Date().toISOString(),
        sheet_submitted_by: userId,
        // A resubmission after a dispute starts from a clean slate — a
        // signature on the old sheet is not a signature on this one.
        home_sheet_confirmed_at: null,
        home_sheet_confirmed_by: null,
        away_sheet_confirmed_at: null,
        away_sheet_confirmed_by: null,
        sheet_dispute_note: null,
        sheet_disputed_by: null,
        sheet_disputed_at: null,
      })
      .eq("id", data.fixture_id);
    if (error) throw new Error(error.message);

    // One link each, pointing at their OWN Team HQ. A single shared url would
    // land the away captain on the opponent's page to sign their own sheet.
    for (const [captain, teamId] of [
      [fx.homeCaptain, fx.home_team_id],
      [fx.awayCaptain, fx.away_team_id],
    ] as const) {
      if (!captain) continue;
      await notifySafe({
        userIds: [captain],
        title: "Score sheet ready to sign",
        body: "Check the scorers and cards for your match, then confirm or object.",
        url: teamHqPath(fx.leagueId, teamId),
        event: "league_sheet_submitted",
        dedupeKey: `league_sheet_submitted:${data.fixture_id}:${captain}`,
      });
    }
    return { ok: true, sheetStatus: "pending_confirm" as LeagueSheetStatus };
  });

/**
 * Organizer: take a disputed or signed sheet back to draft so it can be edited.
 *
 * 022 / lane LG / T034 — FR-044. This is the resolution half of a dispute: a
 * captain objects, the sheet goes to `disputed`, and the organizer reopens it so
 * the score can be corrected and re-signed. It is audited because reopening
 * clears two signatures and changes what the standings recompute sees — without
 * a row in `admin_audit_log` there is no way to explain, after the fact, why a
 * confirmed result became a draft.
 */
export const reopenMatchSheet = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ fixture_id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const fx = await loadFixture(supabase, data.fixture_id);
    await assertOrganizer(supabase, userId, fx);

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await (supabaseAdmin as any)
      .from("league_fixtures")
      .update({
        sheet_status: "draft",
        home_sheet_confirmed_at: null,
        home_sheet_confirmed_by: null,
        away_sheet_confirmed_at: null,
        away_sheet_confirmed_by: null,
      })
      .eq("id", data.fixture_id);
    if (error) throw new Error(error.message);

    // The audit row. Best-effort by design — a logging failure must never leave
    // a disputed sheet stuck — but awaited, so the run that reopened the sheet is
    // the run that is on record.
    try {
      const { writeAdminAudit } = await import("@/lib/admin-audit.server");
      await writeAdminAudit({
        actorUserId: userId,
        action: "league.sheet_reopened",
        targetTable: "league_fixtures",
        targetId: data.fixture_id,
        after: { league_id: fx.leagueId, sheet_status: "draft" },
      });
    } catch {
      /* audit is best-effort; never block the resolution */
    }
    return { ok: true, sheetStatus: "draft" as LeagueSheetStatus };
  });

// ─── Captains: sign, or object ──────────────────────────────────────────────

export const confirmMatchSheet = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ fixture_id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const fx = await loadFixture(supabase, data.fixture_id);

    const { data: status, error } = await supabase.rpc("confirm_league_match_sheet" as never, {
      _fixture_id: data.fixture_id,
    } as never);
    if (error) throw new Error(error.message);

    const sheetStatus = (status ?? "pending_confirm") as LeagueSheetStatus;
    if (sheetStatus === "confirmed") {
      for (const [who, teamId] of [
        [fx.homeCaptain, fx.home_team_id],
        [fx.awayCaptain, fx.away_team_id],
        [fx.organizerId, fx.home_team_id],
        [fx.organizerUserId, fx.home_team_id],
      ] as const) {
        if (!who) continue;
        await notifySafe({
          userIds: [who],
          title: "Score sheet confirmed",
          body: "Both captains signed off. Scorers, assists and cards are final.",
          url: teamHqPath(fx.leagueId, teamId),
          event: "league_sheet_confirmed",
          dedupeKey: `league_sheet_confirmed:${data.fixture_id}:${who}`,
        });
      }
    } else {
      // Tell the other captain they are the one still holding it up — and send
      // them to their own team, not to the side that just signed.
      const iAmHome = fx.homeCaptain === userId;
      const other = iAmHome ? fx.awayCaptain : fx.homeCaptain;
      const otherTeamId = iAmHome ? fx.away_team_id : fx.home_team_id;
      await notifySafe({
        userIds: [other].filter(Boolean) as string[],
        title: "One signature to go",
        body: "The other captain signed the score sheet. Yours is the last one.",
        url: teamHqPath(fx.leagueId, otherTeamId),
        event: "league_sheet_half_confirmed",
        dedupeKey: `league_sheet_half_confirmed:${data.fixture_id}:${userId}`,
      });
    }
    return { ok: true, sheetStatus };
  });

export const disputeMatchSheet = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({ fixture_id: z.string().uuid(), note: z.string().trim().min(2).max(1000) })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const fx = await loadFixture(supabase, data.fixture_id);

    const { error } = await supabase.rpc("dispute_league_match_sheet" as never, {
      _fixture_id: data.fixture_id,
      _note: data.note,
    } as never);
    if (error) throw new Error(error.message);

    await notifySafe({
      userIds: [fx.organizerId, fx.organizerUserId].filter(Boolean) as string[],
      title: "Score sheet disputed",
      body: "A captain objected to a match sheet. Review it and resubmit.",
      url: fx.leagueId ? `/leagues/${fx.leagueId}/console?tab=fixtures` : "/leagues",
      event: "league_sheet_disputed",
      dedupeKey: `league_sheet_disputed:${data.fixture_id}`,
    });
    return { ok: true, sheetStatus: "disputed" as LeagueSheetStatus };
  });

/**
 * Sheets nobody signed within the window go through, exactly as
 * autoConfirmStaleFlexResults does at 48 hours. Silence is not an objection
 * forever — a season cannot wait on a captain who has stopped answering.
 *
 * 022 / lane LG / T033 — FR-043. This is the ONE `autoConfirmStaleMatchSheets`.
 * It used to exist twice: here (silent, fixed 48 h window, no audit) and in
 * `leagues.functions.ts` (caller-supplied `older_than_hours`, super_admin reach,
 * audit-logged). Two "silence is consent" timers meant nobody could say whether a
 * season's standings had been audited, so the duplicate is gone and this one
 * carries what it was trusted for:
 *   - organizer OR admin OR super_admin, checked server-side;
 *   - the ONE documented window, `SHEET_AUTO_CONFIRM_HOURS` (48 h), never a
 *     caller-supplied number — a 1-hour "recovery" confirms sheets the opponent
 *     never had a chance to see;
 *   - one `admin_audit_log` row per run, because a flip that changes standings
 *     without a record is not recoverable in a dispute.
 */
export const autoConfirmStaleMatchSheets = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ season_id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: season } = await (supabase as any)
      .from("league_seasons")
      .select("league_id, leagues(organizer_id, organizer_user_id)")
      .eq("id", data.season_id)
      .maybeSingle();
    const league = (season as any)?.leagues ?? null;
    if (league?.organizer_id !== userId && league?.organizer_user_id !== userId) {
      const { data: isAdmin } = await supabase.rpc("has_role", {
        _user_id: userId,
        _role: "admin",
      });
      if (isAdmin !== true) {
        const { data: isSuper } = await supabase.rpc("has_role", {
          _user_id: userId,
          _role: "super_admin",
        });
        if (isSuper !== true) throw new Error(SHEET_ORGANIZER_ONLY_MESSAGE);
      }
    }

    const cutoff = new Date(Date.now() - SHEET_AUTO_CONFIRM_HOURS * 60 * 60 * 1000).toISOString();
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: rows, error } = await (supabaseAdmin as any)
      .from("league_fixtures")
      .update({ sheet_status: "confirmed" })
      .eq("season_id", data.season_id)
      .eq("sheet_status", "pending_confirm")
      .lt("sheet_submitted_at", cutoff)
      .select("id");
    if (error) throw new Error(error.message);
    const flipped = (rows ?? []).map((r: any) => r.id as string);

    // The audit row. Best-effort by design — a logging failure must never leave
    // a season stuck — but it is awaited, not fired and forgotten, so the run
    // that flipped standings is the run that is on record.
    try {
      const { writeAdminAudit } = await import("@/lib/admin-audit.server");
      await writeAdminAudit({
        actorUserId: userId,
        action: "league.sheets_auto_confirmed",
        targetTable: "league_fixtures",
        targetId: data.season_id,
        after: { flipped, window_hours: SHEET_AUTO_CONFIRM_HOURS },
      });
    } catch {
      /* audit is best-effort; never block the recovery */
    }

    return { ok: true, confirmed: flipped.length, flipped };
  });

// ─── League MVP ─────────────────────────────────────────────────────────────

export type MvpCandidate = {
  userId: string;
  teamId: string;
  displayName: string | null;
  avatarUrl: string | null;
  votes: number;
};

export const getFixtureMvp = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ fixture_id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const [{ data: votes }, { data: squad }, fx] = await Promise.all([
      (supabase as any)
        .from("league_mvp_votes")
        .select("voter_id, candidate_user_id")
        .eq("fixture_id", data.fixture_id),
      (supabase as any)
        .from("league_fixture_squads")
        .select("user_id, team_id")
        .eq("fixture_id", data.fixture_id),
      loadFixture(supabase, data.fixture_id),
    ]);

    const candidateIds: string[] = Array.from(
      new Set((squad ?? []).map((s: any) => s.user_id as string)),
    );
    const { data: profiles } = candidateIds.length
      ? await supabase
          .from("profiles")
          .select("id, display_name, avatar_url")
          .in("id", candidateIds)
      : { data: [] as any[] };
    const nameById = new Map(
      (profiles ?? []).map((p: any) => [p.id, { name: p.display_name, avatar: p.avatar_url }]),
    );

    const tally = new Map<string, number>();
    for (const v of votes ?? []) {
      tally.set(v.candidate_user_id, (tally.get(v.candidate_user_id) ?? 0) + 1);
    }

    const { mvpStanding } = await import("@/lib/league-sheet");
    return {
      open: fx.status === "played",
      myVote: (votes ?? []).find((v: any) => v.voter_id === userId)?.candidate_user_id ?? null,
      iAmEligible: (squad ?? []).some((s: any) => s.user_id === userId),
      totalVotes: (votes ?? []).length,
      candidates: (squad ?? []).map(
        (s: any): MvpCandidate => ({
          userId: s.user_id as string,
          teamId: s.team_id as string,
          displayName: (nameById.get(s.user_id)?.name ?? null) as string | null,
          avatarUrl: (nameById.get(s.user_id)?.avatar ?? null) as string | null,
          votes: tally.get(s.user_id) ?? 0,
        }),
      ),
      standing: mvpStanding(
        (votes ?? []).map((v: any) => ({ candidateUserId: v.candidate_user_id })),
      ),
    };
  });

export const castLeagueMvpVote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({ fixture_id: z.string().uuid(), candidate_user_id: z.string().uuid() })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    if (data.candidate_user_id === userId) throw new Error("You cannot vote for yourself.");

    // Upsert, not insert: a player changing their mind should not meet a
    // duplicate-key error. The unique index on (fixture_id, voter_id) is what
    // makes one vote one vote.
    const { error } = await (supabase as any).from("league_mvp_votes").upsert(
      {
        fixture_id: data.fixture_id,
        voter_id: userId,
        candidate_user_id: data.candidate_user_id,
      },
      { onConflict: "fixture_id,voter_id" },
    );
    if (error) {
      if (/named for this match/i.test(error.message)) {
        throw new Error("Only players named for this match can vote in it.");
      }
      if (/Voting opens once/i.test(error.message)) {
        throw new Error("Voting opens once the match has been played.");
      }
      throw new Error(error.message);
    }
    return { ok: true };
  });

export const clearLeagueMvpVote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ fixture_id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { error } = await (supabase as any)
      .from("league_mvp_votes")
      .delete()
      .eq("fixture_id", data.fixture_id)
      .eq("voter_id", userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/** Season MVP board — most player-of-the-match votes across the season. */
export const getSeasonMvps = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({ season_id: z.string().uuid(), limit: z.number().int().min(1).max(50).default(20) })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    // The board belongs to the people in that season: its organizer, and the
    // players on its teams. Before this, any signed-in caller could pass any
    // season id and read how everyone in another league had voted. Season to
    // teams is league_teams.season_id; teams to players is league_team_players.
    const { data: season, error: seasonErr } = await (supabase as any)
      .from("league_seasons")
      .select("league_id, leagues(organizer_id, organizer_user_id)")
      .eq("id", data.season_id)
      .maybeSingle();
    if (seasonErr) throw new Error(seasonErr.message);
    if (!season) throw new Error("Season not found");
    const seasonLeague = (season as any).leagues ?? null;
    const isOrganizer =
      !!seasonLeague &&
      (seasonLeague.organizer_id === userId || seasonLeague.organizer_user_id === userId);
    if (!isOrganizer) {
      const { data: teams, error: teamsErr } = await (supabase as any)
        .from("league_teams")
        .select("id")
        .eq("season_id", data.season_id);
      if (teamsErr) throw new Error(teamsErr.message);
      const teamIds = ((teams ?? []) as { id: string }[]).map((t) => t.id);
      let onRoster = false;
      if (teamIds.length > 0) {
        const { data: mine, error: mineErr } = await (supabase as any)
          .from("league_team_players")
          .select("id")
          .in("team_id", teamIds)
          .eq("user_id", userId)
          .limit(1);
        if (mineErr) throw new Error(mineErr.message);
        onRoster = ((mine ?? []) as unknown[]).length > 0;
      }
      if (!onRoster) throw new Error("mvp_board_forbidden");
    }
    // Aggregate-only path: season_mvp_counts is SECURITY DEFINER and returns
    // per-candidate vote counts without voter identity (league_mvp_votes row
    // reads are scoped to fixture participants/organizers).
    const { data: counts, error: countsErr } = await (supabase as any).rpc(
      "season_mvp_counts",
      { _season_id: data.season_id },
    );
    if (countsErr) throw new Error(countsErr.message);

    const { mvpStanding } = await import("@/lib/league-sheet");
    const standing = mvpStanding(
      (counts ?? []).flatMap((c: any) =>
        Array.from({ length: Number(c.votes) }, () => ({
          candidateUserId: c.candidate_user_id as string,
        })),
      ),
    ).slice(0, data.limit);
    if (standing.length === 0) return { mvps: [] };

    const { data: profiles } = await supabase
      .from("profiles")
      .select("id, display_name, avatar_url")
      .in(
        "id",
        standing.map((s) => s.userId),
      );
    const nameById = new Map((profiles ?? []).map((p: any) => [p.id, p]));
    return {
      mvps: standing.map((s) => ({
        ...s,
        displayName: (nameById.get(s.userId)?.display_name ?? null) as string | null,
        avatarUrl: (nameById.get(s.userId)?.avatar_url ?? null) as string | null,
      })),
    };
  });

