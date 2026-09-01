import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { COMPETITION_ROLES, guardStaffError, requireStaff } from "./_staff";
import { supabaseServiceRole } from "./_admin";
import { compareStandings } from "@/lib/leagues/standings-order";

export default defineTool({
  name: "admin_season_close_readiness",
  description:
    "Check whether a league season is ready to be closed. Inspects fixture completion, pending match sheets, standings ordering with tiebreakers, and calculates promotion, relegation, and playoff qualifier slots. Restricted to competition staff (tournament_manager, super_admin, admin).",
  annotations: {
    title: "Competition Staff: Season Close Readiness",
    readOnlyHint: true,
  },
  parameters: z.object({
    season_id: z.string().uuid().describe("League season UUID to check"),
  }),
  handler: async (args, ctx) => {
    const g = await requireStaff(ctx, COMPETITION_ROLES);
    if (!g.ok) return guardStaffError(g);

    const sb = supabaseServiceRole();
    const { data: season, error: sErr } = await sb
      .from("league_seasons")
      .select("id, league_id, name, status, start_date, end_date, leagues(name, sport)")
      .eq("id", args.season_id)
      .maybeSingle();

    if (sErr) {
      return {
        content: [{ type: "text", text: `[query_failed] ${sErr.message}` }],
        structuredContent: { error: { code: "query_failed", message: sErr.message } },
        isError: true,
      };
    }

    if (!season) {
      return {
        content: [{ type: "text", text: `[not_found] Season ${args.season_id} not found.` }],
        structuredContent: { error: { code: "not_found", message: "Season not found" } },
        isError: true,
      };
    }

    const [matchesRes, standingsRes] = await Promise.all([
      sb
        .from("league_matches")
        .select("id, home_team_id, away_team_id, status, round")
        .eq("season_id", args.season_id),
      sb
        .from("league_standings")
        .select("team_id, points, won, drawn, lost, goals_for, goals_against, league_teams(name)")
        .eq("season_id", args.season_id),
    ]);

    if (matchesRes.error) {
      return {
        content: [{ type: "text", text: `[query_failed] Matches query failed: ${matchesRes.error.message}` }],
        isError: true,
      };
    }

    const matches = (matchesRes.data ?? []) as any[];
    const pendingMatches = matches.filter(
      (m: any) => m.status !== "completed" && m.status !== "cancelled" && m.status !== "walkover",
    );

    const rawStandings = (standingsRes.data ?? []) as any[];
    const sortedStandings = [...rawStandings]
      .map((r: any) => ({
        team_id: r.team_id as string,
        name: (r.league_teams?.name as string) ?? null,
        points: (r.points ?? 0) as number,
        won: (r.won ?? 0) as number,
        drawn: (r.drawn ?? 0) as number,
        lost: (r.lost ?? 0) as number,
        goals_for: (r.goals_for ?? 0) as number,
        goals_against: (r.goals_against ?? 0) as number,
        goal_diff: ((r.goals_for ?? 0) - (r.goals_against ?? 0)) as number,
      }))
      .sort((a, b) => compareStandings(a, b));

    const readyToClose = matches.length > 0 && pendingMatches.length === 0;

    const playoffQualifiers = sortedStandings.slice(0, 4);
    const promotionSlots = sortedStandings.slice(0, 2);
    const relegationSlots = sortedStandings.length > 4 ? sortedStandings.slice(-2) : [];

    const summary = {
      season_id: args.season_id,
      season_name: season.name,
      league: (season.leagues as any)?.name ?? "Unknown",
      status: season.status,
      total_matches: matches.length,
      pending_matches: pendingMatches.length,
      ready_to_close: readyToClose,
      standings: sortedStandings,
      playoff_qualifiers: playoffQualifiers.map((s, idx) => ({ seed: idx + 1, ...s })),
      promotion_slots: promotionSlots,
      relegation_slots: relegationSlots,
    };

    return {
      content: [{ type: "text", text: JSON.stringify(summary, null, 2) }],
      structuredContent: summary,
    };
  },
});
