import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { COMPETITION_ROLES, guardStaffError, requireStaff } from "./_staff";
import { supabaseServiceRole } from "./_admin";
import { compareStandings } from "@/lib/leagues/standings-order";

export default defineTool({
  name: "admin_standings_review",
  description:
    "Review league standings with official tiebreaker rules, promotion/relegation cutoff analysis, and playoff qualification spots. Restricted to competition staff (tournament_manager, super_admin, admin).",
  annotations: {
    title: "Competition Staff: Standings Review",
    readOnlyHint: true,
  },
  parameters: z.object({
    season_id: z.string().uuid().describe("League season UUID"),
  }),
  handler: async (args, ctx) => {
    const g = await requireStaff(ctx, COMPETITION_ROLES);
    if (!g.ok) return guardStaffError(g);

    const sb = supabaseServiceRole();
    const { data: rows, error } = await sb
      .from("league_standings")
      .select("team_id, points, won, drawn, lost, goals_for, goals_against, league_teams(id, name, logo_url)")
      .eq("season_id", args.season_id);

    if (error) {
      return {
        content: [{ type: "text", text: `[query_failed] ${error.message}` }],
        structuredContent: { error: { code: "query_failed", message: error.message } },
        isError: true,
      };
    }

    const ordered = ((rows ?? []) as any[])
      .map((r: any) => ({
        team_id: r.team_id,
        name: r.league_teams?.name ?? "Unknown",
        logo_url: r.league_teams?.logo_url ?? null,
        points: r.points ?? 0,
        won: r.won ?? 0,
        drawn: r.drawn ?? 0,
        lost: r.lost ?? 0,
        goals_for: r.goals_for ?? 0,
        goals_against: r.goals_against ?? 0,
        goal_diff: (r.goals_for ?? 0) - (r.goals_against ?? 0),
      }))
      .sort((a, b) => compareStandings(a, b))
      .map((row, index) => ({
        rank: index + 1,
        ...row,
        zone: index < 2 ? "promotion" : index < 4 ? "playoff" : index >= (rows?.length ?? 0) - 2 && (rows?.length ?? 0) > 4 ? "relegation" : "midtable",
      }));

    return {
      content: [{ type: "text", text: JSON.stringify({ season_id: args.season_id, count: ordered.length, standings: ordered }, null, 2) }],
      structuredContent: { season_id: args.season_id, count: ordered.length, standings: ordered },
    };
  },
});
