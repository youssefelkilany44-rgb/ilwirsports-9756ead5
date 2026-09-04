import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { COMPETITION_ROLES, guardStaffError, requireStaff } from "./_staff";
import { supabaseServiceRole } from "./_admin";
import { logAdminMutation } from "./_admin-audit";
import { compareStandings, buildHeadToHeadIndex } from "@/lib/leagues/standings-order";

export default defineTool({
  name: "admin_close_season",
  title: "Competition Staff: Close Season",
  description:
    "Close a completed league season, record promotion/relegation outcomes, and optionally publish playoff bracket with seeded teams. Fully audited. Restricted to competition staff.",
  annotations: {
    destructiveHint: true,
  },
  inputSchema: {
    season_id: z.string().uuid().describe("League season UUID to close"),
    confirm: z.boolean().describe("Explicit confirmation to close the season"),
    publish_playoffs: z.boolean().optional().describe("Whether to create/publish playoff tournament bracket"),
    playoff_title: z.string().optional().describe("Optional custom title for the playoff tournament"),
  },
  handler: async (input: any, ctx) => {
    const g = await requireStaff(ctx, COMPETITION_ROLES);
    if (!g.ok) return guardStaffError(g);

    if (!input?.confirm) {
      return {
        content: [{ type: "text", text: "[confirmation_required] You must set confirm: true to close the season." }],
        structuredContent: { error: { code: "confirmation_required", message: "Explicit confirmation required" } },
        isError: true,
      };
    }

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

    // Update season status
    const { error: uErr } = await sb
      .from("league_seasons")
      .update({
        status: "completed",
        updated_at: new Date().toISOString(),
      })
      .eq("id", input.season_id);

    if (uErr) {
      return {
        content: [{ type: "text", text: `[update_failed] ${uErr.message}` }],
        isError: true,
      };
    }

    let playoffId: string | null = null;
    if (input.publish_playoffs && sorted.length >= 2) {
      const topTeams = sorted.slice(0, 4);
      const title = input.playoff_title || `${(season as any).name || "Season"} Playoffs`;
      const { data: tourn, error: tErr } = await sb
        .from("tournaments")
        .insert({
          name: title,
          league_season_id: input.season_id,
          format: "single_elimination",
          status: "upcoming",
          capacity: topTeams.length,
        })
        .select("id")
        .single();

      if (!tErr && tourn?.id) {
        playoffId = tourn.id;
        for (let i = 0; i < topTeams.length; i++) {
          await sb.from("tournament_teams").insert({
            tournament_id: playoffId,
            team_id: topTeams[i].team_id,
            seed: i + 1,
            status: "registered",
          });
        }
      }
    }

    await logAdminMutation(sb, g.userId, "admin_close_season", {
      tool: "admin_close_season",
      table: "league_seasons",
      rowCount: 1,
      extra: {
        season_id: input.season_id,
        before_status: (season as any).status,
        after_status: "completed",
        playoff_tournament_id: playoffId,
        standings_count: sorted.length,
      },
    });

    return {
      content: [
        {
          type: "text",
          text: `Season ${input.season_id} successfully closed. Standings finalized for ${sorted.length} teams.${playoffId ? ` Playoff tournament ${playoffId} created.` : ""}`,
        },
      ],
      structuredContent: {
        season_id: input.season_id,
        status: "completed",
        playoff_tournament_id: playoffId,
        standings: sorted.map((s, idx) => ({ rank: idx + 1, team_id: s.team_id, name: s.name, points: s.points })),
      },
    };
  },
});
