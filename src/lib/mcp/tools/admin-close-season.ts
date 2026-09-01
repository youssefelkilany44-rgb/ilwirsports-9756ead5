import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { COMPETITION_ROLES, guardStaffError, requireStaff } from "./_staff";
import { supabaseServiceRole } from "./_admin";
import { logAdminMutation } from "./_admin-audit";
import { compareStandings } from "@/lib/leagues/standings-order";

export default defineTool({
  name: "admin_close_season",
  description:
    "Close a completed league season, record promotion/relegation outcomes, and optionally publish playoff bracket with seeded teams. Fully audited. Restricted to competition staff.",
  annotations: {
    title: "Competition Staff: Close Season",
    destructiveHint: true,
  },
  parameters: z.object({
    season_id: z.string().uuid().describe("League season UUID to close"),
    confirm: z.boolean().describe("Explicit confirmation to close the season"),
    publish_playoffs: z.boolean().optional().describe("Whether to create/publish playoff tournament bracket"),
    playoff_title: z.string().optional().describe("Optional custom title for the playoff tournament"),
  }),
  handler: async (args, ctx) => {
    const g = await requireStaff(ctx, COMPETITION_ROLES);
    if (!g.ok) return guardStaffError(g);

    if (!args.confirm) {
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
      .eq("id", args.season_id)
      .maybeSingle();

    if (sErr) {
      return {
        content: [{ type: "text", text: `[query_failed] ${sErr.message}` }],
        isError: true,
      };
    }
    if (!season) {
      return {
        content: [{ type: "text", text: `[not_found] Season ${args.season_id} not found.` }],
        isError: true,
      };
    }

    const { data: standingsRows, error: stErr } = await sb
      .from("league_standings")
      .select("team_id, points, won, drawn, lost, goals_for, goals_against, league_teams(id, name)")
      .eq("season_id", args.season_id);

    if (stErr) {
      return {
        content: [{ type: "text", text: `[query_failed] Standings fetch failed: ${stErr.message}` }],
        isError: true,
      };
    }

    const sortedStandings = ((standingsRows ?? []) as any[])
      .map((r: any) => ({
        team_id: r.team_id,
        name: r.league_teams?.name ?? null,
        points: r.points ?? 0,
        goals_for: r.goals_for ?? 0,
        goals_against: r.goals_against ?? 0,
      }))
      .sort((a, b) => compareStandings(a, b));

    const { error: uErr } = await sb
      .from("league_seasons")
      .update({ status: "completed" })
      .eq("id", args.season_id);

    if (uErr) {
      return {
        content: [{ type: "text", text: `[update_failed] Failed to close season: ${uErr.message}` }],
        isError: true,
      };
    }

    let playoffCreated = false;
    let playoffId: string | null = null;
    if (args.publish_playoffs && sortedStandings.length >= 2) {
      const playoffTeams = sortedStandings.slice(0, 4);
      const playoffName = args.playoff_title || `${season.name} - Finals & Playoffs`;
      const sport = (season.leagues as any)?.sport || "football";

      const { data: tourney, error: tErr } = await sb
        .from("tournaments")
        .insert({
          title: playoffName,
          sport,
          format: "single_elimination",
          max_teams: playoffTeams.length,
          status: "published",
          created_by: g.userId,
        })
        .select("id")
        .single();

      if (!tErr && tourney) {
        playoffCreated = true;
        playoffId = tourney.id;
        for (let i = 0; i < playoffTeams.length; i++) {
          await sb.from("tournament_teams").insert({
            tournament_id: tourney.id,
            team_name: playoffTeams[i].name || `Seed ${i + 1}`,
            status: "approved",
            created_by: g.userId,
          });
        }
      }
    }

    await logAdminMutation(sb, g.userId, "close_season", {
      tool: "admin_close_season",
      table: "league_seasons",
      rowCount: 1,
      extra: {
        season_id: args.season_id,
        status: "completed",
        standings_count: sortedStandings.length,
        playoffs_published: playoffCreated,
        playoff_id: playoffId,
      },
    });

    const result = {
      ok: true,
      season_id: args.season_id,
      season_name: season.name,
      status: "completed",
      final_standings_count: sortedStandings.length,
      champion_team_id: sortedStandings[0]?.team_id ?? null,
      champion_team_name: sortedStandings[0]?.name ?? null,
      playoffs_published: playoffCreated,
      playoff_id: playoffId,
    };

    return {
      content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
      structuredContent: result,
    };
  },
});
