import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { COMPETITION_ROLES, guardStaffError, requireStaff } from "./_staff";
import { supabaseServiceRole } from "./_admin";
import { compareStandings, buildHeadToHeadIndex } from "@/lib/leagues/standings-order";
import { readSeasonPlayoffTopN } from "@/lib/leagues/playoff-size";

export default defineTool({
  name: "admin_standings_review",
  title: "Competition Staff: Standings Review",
  description:
    "Inspect the official standings order for a league season and which confirmed teams sit inside the season's playoff qualifier rule (top N, default 8). The close seeds the playoff from the same order. Restricted to competition staff.",
  annotations: {
    readOnlyHint: true,
    idempotentHint: true,
    openWorldHint: false,
  },
  inputSchema: {
    season_id: z.string().uuid().describe("League season UUID to inspect"),
  },
  handler: async (input: any, ctx) => {
    const g = await requireStaff(ctx, COMPETITION_ROLES);
    if (!g.ok) return guardStaffError(g);

    const sb = supabaseServiceRole();
    const { data: season, error: sErr } = await sb
      .from("league_seasons")
      .select("id, league_id, name, status, leagues(name, sport)")
      .eq("id", input.season_id)
      .maybeSingle();

    if (sErr) {
      return {
        content: [{ type: "text", text: `[query_failed] ${sErr.message}` }],
        isError: true,
      };
    }
    if (!season) {
      return {
        content: [{ type: "text", text: `[not_found] Season ${input.season_id} not found.` }],
        isError: true,
      };
    }

    const [{ data: standingsRows, error: stErr }, { data: fixturesRows }] = await Promise.all([
      sb
        .from("league_standings")
        .select("team_id, points, won, drawn, lost, goals_for, goals_against, league_teams(id, name)")
        .eq("season_id", input.season_id),
      sb
        .from("league_fixtures")
        .select("home_team_id, away_team_id, home_score, away_score, status")
        .eq("season_id", input.season_id)
        .eq("status", "played"),
    ]);

    if (stErr) {
      return {
        content: [{ type: "text", text: `[query_failed] ${stErr.message}` }],
        isError: true,
      };
    }

    const h2h = buildHeadToHeadIndex(fixturesRows);

    const rows = (standingsRows || []).map((r: any) => ({
      team_id: r.team_id,
      points: r.points ?? 0,
      goals_for: r.goals_for ?? 0,
      goals_against: r.goals_against ?? 0,
      name: r.league_teams?.name || "Unknown Team",
    }));

    const sorted = [...rows].sort((a, b) => compareStandings(a, b, h2h));

    // The playoff seeds only confirmed teams (the close engine's rule), so qualification is ranked among them.
    let playoffTopN: number;
    try {
      playoffTopN = await readSeasonPlayoffTopN(sb, input.season_id);
    } catch (err: any) {
      return {
        content: [{ type: "text", text: `[unavailable] ${err?.message ?? "Could not read the playoff size."}` }],
        isError: true,
      };
    }
    const { data: confirmedRows, error: cErr } = await sb
      .from("league_teams")
      .select("id")
      .eq("season_id", input.season_id)
      .eq("status", "confirmed");
    if (cErr) {
      return {
        content: [{ type: "text", text: `[query_failed] ${cErr.message}` }],
        isError: true,
      };
    }
    const confirmedIds = new Set((confirmedRows ?? []).map((t: any) => t.id as string));
    let eligibleRank = 0;
    const withQualification = sorted.map((s, idx) => {
      const eligible = confirmedIds.has(s.team_id);
      if (eligible) eligibleRank += 1;
      return {
        ...s,
        rank: idx + 1,
        qualifies_for_playoff: eligible && eligibleRank <= playoffTopN,
      };
    });

    return {
      content: [
        {
          type: "text",
          text:
            `Official Standings for ${(season as any).name || input.season_id} (${sorted.length} teams). ` +
            `Playoff: top ${playoffTopN} confirmed teams (the season's qualifier rule).\n` +
            withQualification
              .map((s) => `${s.rank}. ${s.name} (${s.points} pts, GD: ${s.goals_for - s.goals_against})${s.qualifies_for_playoff ? " · playoff" : ""}`)
              .join("\n"),
        },
      ],
      structuredContent: {
        season_id: input.season_id,
        playoff_top_n: playoffTopN,
        standings: withQualification.map((s) => ({
          rank: s.rank,
          team_id: s.team_id,
          name: s.name,
          points: s.points,
          qualifies_for_playoff: s.qualifies_for_playoff,
        })),
      },
    };
  },
});
