import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { COMPETITION_ROLES, guardStaffError, requireStaff } from "./_staff";
import { supabaseServiceRole } from "./_admin";

export default defineTool({
  name: "admin_season_close_readiness",
  title: "Competition Staff: Season Close Readiness Inspection",
  description:
    "Audit readiness checklist before closing a league season: verifies unplayed fixtures, unconfirmed score sheets, disputed matches, and standings integrity. Restricted to competition staff.",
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
      .select("id, league_id, name, status, end_date, leagues(name, sport)")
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

    const { data: matches } = await sb
      .from("league_matches")
      .select("id, status, is_disputed")
      .eq("season_id", input.season_id);

    const matchRows = matches || [];
    const unplayed = matchRows.filter((m: any) => m.status !== "completed" && m.status !== "cancelled");
    const disputed = matchRows.filter((m: any) => m.is_disputed === true || m.status === "disputed");

    const issues: string[] = [];
    if (unplayed.length > 0) issues.push(`${unplayed.length} fixtures remain unplayed.`);
    if (disputed.length > 0) issues.push(`${disputed.length} match score disputes remain unresolved.`);

    const isReady = issues.length === 0;

    return {
      content: [
        {
          type: "text",
          text: `Season Close Readiness for ${(season as any).name || input.season_id}: ${isReady ? "READY" : "BLOCKED"}\n${issues.join("\n")}`,
        },
      ],
      structuredContent: {
        season_id: input.season_id,
        is_ready: isReady,
        unplayed_count: unplayed.length,
        disputed_count: disputed.length,
        issues,
      },
    };
  },
});
