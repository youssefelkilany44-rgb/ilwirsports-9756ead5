import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { COMPETITION_ROLES, guardStaffError, requireStaff } from "./_staff";
import { supabaseServiceRole } from "./_admin";
import { compareStandings, buildHeadToHeadIndex } from "@/lib/leagues/standings-order";

export default defineTool({
  name: "admin_standings_review",
  title: "Competition Staff: Standings Review",
  description:
    "Inspect official standings order and playoff qualification projections for a league season. Restricted to competition staff.",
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

    return {
      content: [
        {
          type: "text",
          text:
            `Official Standings for ${(season as any).name || input.season_id} (${sorted.length} teams):\n` +
            sorted.map((s, idx) => `${idx + 1}. ${s.name} (${s.points} pts, GD: ${s.goals_for - s.goals_against})`).join("\n"),
        },
      ],
      structuredContent: {
        season_id: input.season_id,
        standings: sorted.map((s, idx) => ({ rank: idx + 1, team_id: s.team_id, name: s.name, points: s.points })),
      },
    };
  },
});
