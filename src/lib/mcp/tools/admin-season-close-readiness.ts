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

    // Flex seasons keep their matches in flex_matches (lifecycle proposed -> accepted -> confirmed;
    // void is terminal). Without this read a flex season reported READY with fixture_count 0.
    const { data: flexMatches, error: mErr } = await sb
      .from("flex_matches")
      .select("id, status")
      .eq("season_id", input.season_id);
    if (mErr) {
      return {
        content: [{ type: "text", text: `[query_failed] ${mErr.message}` }],
        isError: true,
      };
    }
    const flexRows = (flexMatches || []) as Array<{ id: string; status: string }>;
    // Phase C: same rule as season-close-readiness.functions.ts — a flex match is unplayed unless it is
    // confirmed or void, and a match whose result is still pending_confirm counts too (once, as a set).
    const flexUnplayed = new Set(
      flexRows.filter((m) => m.status !== "confirmed" && m.status !== "void").map((m) => m.id),
    );
    const flexIds = flexRows.map((m) => m.id);
    let flexDisputed: Array<{ match_id: string; status: string }> = [];
    if (flexIds.length > 0) {
      const { data: flexResults, error: rErr } = await sb
        .from("flex_match_results")
        .select("match_id, status")
        .in("match_id", flexIds)
        .in("status", ["disputed", "pending_confirm"]);
      if (rErr) {
        return {
          content: [{ type: "text", text: `[query_failed] ${rErr.message}` }],
          isError: true,
        };
      }
      const results = (flexResults || []) as Array<{ match_id: string; status: string }>;
      flexDisputed = results.filter((r) => r.status === "disputed");
      for (const r of results) if (r.status === "pending_confirm") flexUnplayed.add(r.match_id);
    }

    const issues: string[] = [];
    if (unplayed.length > 0) issues.push(`${unplayed.length} fixtures remain unplayed.`);
    if (flexUnplayed.size > 0) issues.push(`${flexUnplayed.size} flex matches remain unplayed.`);
    if (unconfirmed.length > 0) issues.push(`${unconfirmed.length} played fixtures have unconfirmed score sheets.`);
    if (disputed.length > 0) issues.push(`${disputed.length} match score disputes remain unresolved.`);
    if (flexDisputed.length > 0) issues.push(`${flexDisputed.length} flex match score disputes remain unresolved.`);
    // An empty season has zero of every blocker above, so it used to pass all
    // of them. Closing it would freeze an empty table and seed a knockout out
    // of nothing, so the absence of matches is itself a blocker.
    if (fixtureRows.length === 0 && flexRows.length === 0) {
      issues.push("This season holds no matches — nothing to close.");
    }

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
