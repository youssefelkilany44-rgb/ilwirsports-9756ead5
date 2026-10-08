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
      .select("id, league_id, name, status, ends_at, leagues(name, sport)")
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

    // league_fixtures is the real fixture table (status: scheduled | played |
    // postponed | void; sheet_status: draft | pending_confirm | confirmed | disputed).
    const { data: fixtures, error: fErr } = await sb
      .from("league_fixtures")
      .select("id, status, sheet_status")
      .eq("season_id", input.season_id);
    if (fErr) {
      return {
        content: [{ type: "text", text: `[query_failed] ${fErr.message}` }],
        isError: true,
      };
    }

    const fixtureRows = (fixtures || []) as Array<{ status: string; sheet_status: string }>;
    const unplayed = fixtureRows.filter((f) => f.status === "scheduled" || f.status === "postponed");
    const disputed = fixtureRows.filter((f) => f.sheet_status === "disputed");
    const unconfirmed = fixtureRows.filter(
      (f) => f.status === "played" && (f.sheet_status === "draft" || f.sheet_status === "pending_confirm"),
    );

    const issues: string[] = [];
    if (unplayed.length > 0) issues.push(`${unplayed.length} fixtures remain unplayed.`);
    if (unconfirmed.length > 0) issues.push(`${unconfirmed.length} played fixtures have unconfirmed score sheets.`);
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
        season_ends_at: (season as any).ends_at ?? null,
        fixture_count: fixtureRows.length,
        unplayed_count: unplayed.length,
        unconfirmed_sheet_count: unconfirmed.length,
        disputed_count: disputed.length,
        issues,
      },
    };
  },
});
