import { defineTool } from "@lovable.dev/mcp-js";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { COMPETITION_ROLES, guardStaffError, requireStaff } from "./_staff";
import { errorResult, jsonResult, supabaseServiceRole } from "./_admin";
import { logAdminMutation } from "./_admin-audit";
import { fingerprintConfirmState, issueConfirmToken, redeemConfirmTokens } from "./_confirm-token";
import { runLeagueSeasonClose } from "@/lib/leagues.functions";
import { evaluateSeasonCloseGate } from "@/lib/leagues/season-close-gate";
import { readSeasonPlayoffTopN } from "@/lib/leagues/playoff-size";
import { computeSeasonCloseReadiness } from "@/lib/season-close-readiness.functions";

const TOOL_NAME = "admin_close_season";

/**
 * C3-E: this used to re-implement the team close (its own standings, its own playoff
 * seeding of four teams, no readiness check, no confirm token). It now calls the canonical
 * engine, runLeagueSeasonClose, so the readiness gate, the override audit and the playoff
 * seeding are the same ones the admin screens use.
 */
export default defineTool({
  name: TOOL_NAME,
  title: "Competition Staff: Close Season (preview & confirm)",
  description:
    "Two-step close of a league season through the canonical engine: preview first, then confirm with the bound confirm_token. The close seeds the playoff from the standings, sized by the season's qualifier rule (the preview reports playoff_top_n; default top 8). Disputed results block the close unless override_disputes=true with a reason (8+ chars), which is recorded in the audit log. Unplayed matches, unsigned results and unpaid teams always block it. Restricted to competition staff.",
  annotations: {
    destructiveHint: true,
  },
  inputSchema: {
    season_id: z.string().uuid().describe("League season UUID to close"),
    confirm: z.boolean().describe("Explicit confirmation to close the season (required for preview and confirm)"),
    override_disputes: z
      .boolean()
      .optional()
      .describe("Close over disputed results. Needs a reason. Staff only; default false."),
    reason: z
      .string()
      .trim()
      .min(8)
      .max(500)
      .optional()
      .describe("Audit reason (8-500 chars). Required when override_disputes is true."),
    confirm_token: z
      .string()
      .max(512)
      .optional()
      .describe("Confirmation token returned by a prior preview call for the exact same parameters."),
  },
  handler: async (input: any, ctx) => {
    const g = await requireStaff(ctx, COMPETITION_ROLES);
    if (!g.ok) return guardStaffError(g);

    if (!input?.confirm) {
      return errorResult("Set confirm: true to close the season.", "confirmation_required");
    }
    if (input.override_disputes === true && !input.reason) {
      return errorResult("override_disputes needs a reason of at least 8 characters.", "invalid_input");
    }

    const sb = supabaseServiceRole();
    const { data: season, error: sErr } = await sb
      .from("league_seasons")
      .select("id, name, status")
      .eq("id", input.season_id)
      .maybeSingle();
    if (sErr) return errorResult(`Could not read the season: ${sErr.message}`, "query_failed");
    if (!season) return errorResult(`Season ${input.season_id} not found.`, "not_found");

    // The playoff size is the season's qualifier rule. It is bound into the confirm state, so a rule
    // change between preview and confirm refuses the stale token instead of seeding a new size.
    let playoffTopN: number;
    try {
      playoffTopN = await readSeasonPlayoffTopN(sb, input.season_id);
    } catch (err: any) {
      return errorResult(err?.message || "Could not read the season's playoff size.", "unavailable");
    }
    const override = input.override_disputes === true ? { reason: input.reason as string } : null;
    const previewState = {
      action: "close_league_season" as const,
      season_id: input.season_id as string,
      playoff_top_n: playoffTopN,
      override_disputes: input.override_disputes === true,
      reason: (input.reason as string | undefined) ?? null,
    };
    const fingerprint = fingerprintConfirmState(previewState);

    if (!input.confirm_token) {
      let readiness;
      try {
        readiness = await computeSeasonCloseReadiness(input.season_id);
      } catch {
        return errorResult("Could not read the season's outstanding items. Try the preview again.", "unavailable");
      }
      const gate = evaluateSeasonCloseGate(readiness, override);
      const confirm_token = issueConfirmToken({
        actorId: g.userId,
        tool: TOOL_NAME,
        target: input.season_id,
        fingerprint,
      });
      return jsonResult({
        mode: "preview",
        ...previewState,
        would_close: gate.ok,
        gate_message: gate.ok ? null : gate.message,
        outstanding: {
          unplayed_fixtures: readiness.unplayedFixtures,
          flex_unplayed: readiness.flexUnplayed,
          flex_disputed: readiness.flexDisputed,
          disputed_sheets: readiness.disputedSheets.length,
          played_without_confirmed_sheet: readiness.playedWithoutConfirmedSheet,
          unpaid_teams: readiness.unpaidTeams,
          has_matches: readiness.hasMatches,
          end_date_passed: readiness.endDatePassed,
        },
        confirm_token,
        next_action: gate.ok
          ? "Re-call admin_close_season with the same season_id, confirm, override_disputes, reason and confirm_token to close the season."
          : "The close is blocked: see gate_message. Resolve the blocker, or set override_disputes=true with a reason when only disputed results remain, then preview again.",
      });
    }

    const redeemed = await redeemConfirmTokens(sb, {
      actorId: g.userId,
      tool: TOOL_NAME,
      entries: [{ token: input.confirm_token, target: input.season_id, fingerprint }],
    });
    if (!redeemed.ok) {
      return errorResult(
        `Season close refused (${redeemed.code}). Request a fresh preview before confirming.`,
        redeemed.code,
      );
    }

    const traceId = randomUUID();
    try {
      const result = (await runLeagueSeasonClose(
        sb,
        { season_id: input.season_id, override },
        g.userId,
      )) as { tournamentId?: string; seeded?: number; alreadyClosed?: boolean } | null;

      // The write has succeeded from here on; an audit failure must not be reported as a failed close.
      let auditFailed = false;
      try {
        await logAdminMutation(sb, g.userId, "admin_close_season", {
          tool: TOOL_NAME,
          traceId,
          table: "league_seasons",
          rowCount: 1,
          extra: {
            season_id: input.season_id,
            override_disputes: previewState.override_disputes,
            reason: previewState.reason,
            playoff_tournament_id: result?.tournamentId ?? null,
            already_closed: result?.alreadyClosed === true,
          },
        });
      } catch {
        auditFailed = true;
      }

      return jsonResult({
        ok: true,
        trace_id: traceId,
        audit_failed: auditFailed,
        mode: "confirmed",
        season_id: input.season_id,
        status: "completed",
        playoff_tournament_id: result?.tournamentId ?? null,
        seeded: result?.seeded ?? 0,
        already_closed: result?.alreadyClosed === true,
      });
    } catch (err: any) {
      const msg = err?.message || "Could not close the season.";
      if (/not found/i.test(msg)) return errorResult(msg, "not_found");
      if (/Only ILWIR staff/i.test(msg)) return errorResult(msg, "forbidden");
      if (/cannot close yet|disputed result\(s\)|reason of at least|No standings/i.test(msg)) {
        return errorResult(msg, "season_not_ready");
      }
      return errorResult(msg, "invalid_input");
    }
  },
});
