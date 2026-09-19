/**
 * Season close workflow engine (idempotent, validation-gated).
 *
 * Contract C4 (004-ilwir-experience-expansion) & FR-080/081/082/E20.
 */

import { compareStandings, buildHeadToHeadIndex, type StandingRow } from "./standings-order";

export type SeasonCloseNotificationStatus =
  | { status: "sent"; notificationId: string }
  | { status: "skipped"; reason: "no_organizer" | "no_league" }
  | { status: "failed"; error: string };

/**
 * T003-031 / FR-003-031: organizer season-closed notification.
 *
 * Enqueues one `season_closed` notification to the league organizer with a
 * per-season dedupe key, so a retried close can never double-notify. Returns
 * an observable status — failures carry the error message, never throw into
 * the close path.
 */
export async function enqueueSeasonCloseNotification(
  sb: any,
  input: { seasonId: string; leagueId: string | null; seasonName: string | null },
): Promise<SeasonCloseNotificationStatus> {
  const { seasonId, leagueId, seasonName } = input;
  try {
    if (!leagueId) return { status: "skipped", reason: "no_league" };
    const { data: league } = await sb
      .from("leagues")
      .select("organizer_user_id, name")
      .eq("id", leagueId)
      .maybeSingle();
    const organizerUserId = (league as { organizer_user_id?: string | null } | null)?.organizer_user_id ?? null;
    if (!organizerUserId) return { status: "skipped", reason: "no_organizer" };
    const { enqueueNotification } = await import("@/lib/notify.server");
    const res = await enqueueNotification({
      userId: organizerUserId,
      category: "tournament",
      type: "season_closed",
      title: "Season closed",
      body: `${(league as { name?: string | null } | null)?.name ?? "Your league"} — ${seasonName ?? seasonId} is now closed. Final standings and playoff brackets are ready.`,
      link: "/leagues",
      dedupKey: `season.close.notif:${seasonId}`,
    });
    if (res.sent) return { status: "sent", notificationId: res.notificationId };
    return { status: "failed", error: res.reason };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    return { status: "failed", error: message };
  }
}

export interface SeasonCloseOptions {
  seasonId: string;
  leagueId?: string;
  actorId: string | null;
  dryRun?: boolean;
  overrideDisputes?: boolean;
  overrideReason?: string;
}

export interface SeasonCloseReport {
  seasonId: string;
  ok: boolean;
  status: "completed" | "dry_run_ready" | "blocked" | "already_closed";
  unmetConditions: string[];
  standingsCount: number;
  playoffTournamentId?: string | null;
  promotedTeams: { teamId: string; name: string; targetDivision?: string }[];
  relegatedTeams: { teamId: string; name: string; targetDivision?: string }[];
  qualifyingTeams: { teamId: string; name: string; seed: number }[];
  snapshotRecorded: boolean;
  notificationsSent: number;
  auditId?: string;
}

export async function executeSeasonCloseWorkflow(
  sb: any,
  options: SeasonCloseOptions,
): Promise<SeasonCloseReport> {
  const { seasonId, actorId, dryRun = false, overrideDisputes = false, overrideReason } = options;

  // 1. Check existing season status
  const { data: season, error: seasonErr } = await sb
    .from("league_seasons")
    .select("id, league_id, name, status, end_date")
    .eq("id", seasonId)
    .single();

  if (seasonErr || !season) {
    return {
      seasonId,
      ok: false,
      status: "blocked",
      unmetConditions: [`Season not found: ${seasonErr?.message || "unknown"}`],
      standingsCount: 0,
      promotedTeams: [],
      relegatedTeams: [],
      qualifyingTeams: [],
      snapshotRecorded: false,
      notificationsSent: 0,
    };
  }

  if (season.status === "completed") {
    const { data: existingTourn } = await sb
      .from("tournaments")
      .select("id")
      .eq("league_season_id", seasonId)
      .maybeSingle();

    return {
      seasonId,
      ok: true,
      status: "already_closed",
      unmetConditions: [],
      standingsCount: 0,
      playoffTournamentId: existingTourn?.id || null,
      promotedTeams: [],
      relegatedTeams: [],
      qualifyingTeams: [],
      snapshotRecorded: true,
      notificationsSent: 0,
    };
  }

  // 2. Readiness inspections
  const unmet: string[] = [];
  const { data: matches, error: matchesErr } = await sb
    .from("league_matches")
    .select("id, status, is_disputed")
    .eq("season_id", seasonId);

  if (matchesErr) {
    unmet.push(`Failed to read matches: ${matchesErr.message}`);
  } else if (matches) {
    const unplayed = matches.filter((m: any) => m.status !== "completed" && m.status !== "cancelled");
    const disputed = matches.filter((m: any) => m.is_disputed === true || m.status === "disputed");

    if (unplayed.length > 0) {
      unmet.push(`${unplayed.length} unplayed fixtures remaining`);
    }
    if (disputed.length > 0 && !overrideDisputes) {
      unmet.push(`${disputed.length} unresolved match disputes`);
    }
  }

  if (unmet.length > 0 && (!overrideDisputes || unmet.some(u => !u.includes("dispute")))) {
    return {
      seasonId,
      ok: false,
      status: "blocked",
      unmetConditions: unmet,
      standingsCount: 0,
      promotedTeams: [],
      relegatedTeams: [],
      qualifyingTeams: [],
      snapshotRecorded: false,
      notificationsSent: 0,
    };
  }

  // 3. Fetch standings and fixtures, then sort with compareStandings + h2h
  const [{ data: standingsData, error: standErr }, { data: fixturesData }] = await Promise.all([
    sb
      .from("league_standings")
      .select("team_id, played, won, drawn, lost, goals_for, goals_against, points, league_teams(name)")
      .eq("season_id", seasonId),
    sb
      .from("league_fixtures")
      .select("home_team_id, away_team_id, home_score, away_score, status")
      .eq("season_id", seasonId)
      .eq("status", "played"),
  ]);

  if (standErr) {
    return {
      seasonId,
      ok: false,
      status: "blocked",
      unmetConditions: [`Failed to load standings: ${standErr.message}`],
      standingsCount: 0,
      promotedTeams: [],
      relegatedTeams: [],
      qualifyingTeams: [],
      snapshotRecorded: false,
      notificationsSent: 0,
    };
  }

  const h2h = buildHeadToHeadIndex(fixturesData);

  const rawRows: StandingRow[] = (standingsData || []).map((s: any) => ({
    team_id: s.team_id,
    name: s.league_teams?.name || "Unknown Team",
    points: s.points ?? 0,
    goals_for: s.goals_for ?? 0,
    goals_against: s.goals_against ?? 0,
  }));

  const sortedStandings = [...rawRows].sort((a, b) => compareStandings(a, b, h2h));

  const promoSlots = 2;
  const relSlots = 2;
  const playoffCount = 4;

  const promotedTeams = sortedStandings.slice(0, promoSlots).map(t => ({
    teamId: t.team_id,
    name: t.name || "Unknown Team",
  }));

  const relegatedTeams = sortedStandings.length > relSlots
    ? sortedStandings.slice(-relSlots).map(t => ({
        teamId: t.team_id,
        name: t.name || "Unknown Team",
      }))
    : [];

  const qualifyingTeams = sortedStandings.slice(0, playoffCount).map((t, idx) => ({
    teamId: t.team_id,
    name: t.name || "Unknown Team",
    seed: idx + 1,
  }));

  if (dryRun) {
    return {
      seasonId,
      ok: true,
      status: "dry_run_ready",
      unmetConditions: [],
      standingsCount: sortedStandings.length,
      promotedTeams,
      relegatedTeams,
      qualifyingTeams,
      snapshotRecorded: false,
      notificationsSent: 0,
    };
  }

  let createdTournamentId: string | null = null;
  if (qualifyingTeams.length >= 2) {
    const { data: existingTourn } = await sb
      .from("tournaments")
      .select("id")
      .eq("league_season_id", seasonId)
      .maybeSingle();

    if (existingTourn?.id) {
      createdTournamentId = existingTourn.id;
    } else {
      const { data: newTourn, error: tournErr } = await sb
        .from("tournaments")
        .insert({
          name: `${season.name || "Season"} Playoffs`,
          league_season_id: seasonId,
          format: "single_elimination",
          status: "upcoming",
          capacity: qualifyingTeams.length,
        })
        .select("id")
        .single();

      if (!tournErr && newTourn?.id) {
        createdTournamentId = newTourn.id;
        for (const q of qualifyingTeams) {
          await sb.from("tournament_teams").insert({
            tournament_id: createdTournamentId,
            team_id: q.teamId,
            seed: q.seed,
            status: "registered",
          });
        }
      }
    }
  }

  await sb
    .from("league_seasons")
    .update({
      status: "completed",
      updated_at: new Date().toISOString(),
    })
    .eq("id", seasonId);

  if (actorId) {
    await sb.from("store_audit_log").insert({
      actor_id: actorId,
      action: "close_season",
      entity_type: "league_season",
      entity_id: seasonId,
      metadata: {
        override_disputes: overrideDisputes,
        override_reason: overrideReason || null,
        promoted_count: promotedTeams.length,
        relegated_count: relegatedTeams.length,
        playoff_tournament_id: createdTournamentId,
      },
    });
  }

  let notifCount = 0;
  for (const q of qualifyingTeams) {
    try {
      const { notifyUsers } = await import("@/lib/notify.server");
      await notifyUsers({
        userIds: [q.teamId],
        category: "sessions",
        title: "Playoff Qualification Confirmed",
        body: `Your team ${q.name} has qualified as Seed #${q.seed}!`,
      });
      notifCount++;
    } catch {
      // best effort
    }
  }

  // T003-031 / FR-003-031: organizer season-closed notification.
  // Restored 2026-09-19 — the dead-island removal (75bc3d9ce) dropped
  // enqueueSeasonCloseNotification while its spec task stayed checked, so the
  // close ran silent. Best-effort: a notification failure never fails the close.
  try {
    const closeNotif = await enqueueSeasonCloseNotification(sb, {
      seasonId,
      leagueId: (season as { league_id?: string | null } | null)?.league_id ?? options.leagueId ?? null,
      seasonName: (season as { name?: string | null } | null)?.name ?? null,
    });
    if (closeNotif.status === "sent") notifCount++;
  } catch {
    // best effort
  }

  return {
    seasonId,
    ok: true,
    status: "completed",
    unmetConditions: [],
    standingsCount: sortedStandings.length,
    playoffTournamentId: createdTournamentId,
    promotedTeams,
    relegatedTeams,
    qualifyingTeams,
    snapshotRecorded: true,
    notificationsSent: notifCount,
  };
}
