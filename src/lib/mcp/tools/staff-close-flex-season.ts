import { defineTool } from "@lovable.dev/mcp-js";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { errorResult, jsonResult, supabaseServiceRole } from "./_admin";
import { logAdminMutation } from "./_admin-audit";
import { COMPETITION_ROLES, guardStaffError, requireStaff } from "./_staff";
import { requestMatchesStaffContext } from "./_admin-pulse";
import {
  fingerprintConfirmState,
  issueConfirmToken,
  redeemConfirmTokens,
} from "./_confirm-token";
import { runFlexSeasonClose } from "@/lib/flex-leagues.functions";
import { evaluateSeasonCloseGate } from "@/lib/leagues/season-close-gate";
import { readSeasonPlayoffTopN } from "@/lib/leagues/playoff-size";
import { computeSeasonCloseReadiness } from "@/lib/season-close-readiness.functions";

const TOOL_NAME = "staff_close_flex_season";

export default defineTool({
  name: TOOL_NAME,
  title: "ILWIR Staff: close flex season (preview & confirm)",
  description:
    "Two-step preview and confirm closure of a flex league season, through the canonical close engine (runFlexSeasonClose). The playoff size (top N per division) is the season's qualifier rule, default 8; the preview reports it as playoff_top_n and the confirm refuses if it changed. Requires a competition staff role and an audit reason (>=8 chars). Disputed results block the close unless override_disputes=true, which records the reason in the audit log. Unplayed matches, unsigned results and unpaid teams always block it.",
  inputSchema: {
    season_id: z.string().uuid().describe("Target league season UUID (league_seasons) to close."),
    reason: z.string().trim().min(8).max(500).describe("Audit reason for closing the flex season (8-500 chars)."),
    override_disputes: z
      .boolean()
      .optional()
      .describe(
        "Close over disputed results. The reason above is recorded as the override reason. Staff only; default false.",
      ),
    confirm_token: z
      .string()
      .max(512)
      .optional()
      .describe("Confirmation token returned by a prior preview call for the exact same parameters."),
  },
  annotations: {
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint: false,
    openWorldHint: false,
  },
  handler: async (input, ctx) => {
    if (!requestMatchesStaffContext(ctx)) {
      return errorResult(
        "The authenticated MCP identity does not match the active request.",
        "auth_context_mismatch",
      );
    }
    const guard = await requireStaff(ctx, COMPETITION_ROLES);
    if ("error" in guard) return guardStaffError(guard);

    const sb = supabaseServiceRole();
    // The playoff size is the season's qualifier rule. It is part of the bound state, so a rule
    // change between preview and confirm refuses the stale token instead of seeding a new size.
    let playoffTopN: number;
    try {
      playoffTopN = await readSeasonPlayoffTopN(sb, input.season_id);
    } catch (err: any) {
      return errorResult(err?.message || "Could not read the season's playoff size.", "unavailable");
    }
    const previewState = {
      action: "close_flex_season" as const,
      season_id: input.season_id,
      playoff_top_n: playoffTopN,
      reason: input.reason,
      override_disputes: input.override_disputes === true,
    };
    const fingerprint = fingerprintConfirmState(previewState);

    if (!input.confirm_token) {
      const confirm_token = issueConfirmToken({
        actorId: guard.userId,
        tool: TOOL_NAME,
        target: input.season_id,
        fingerprint,
      });
      let readiness;
      try {
        readiness = await computeSeasonCloseReadiness(input.season_id);
      } catch {
        return errorResult("Could not read the season's outstanding items. Try the preview again.", "unavailable");
      }
      const gate = evaluateSeasonCloseGate(
        readiness,
        input.override_disputes === true ? { reason: input.reason } : null,
      );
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
          ? "Re-call staff_close_flex_season with the same season_id, reason, override_disputes and confirm_token to close the season."
          : "The close is blocked: see gate_message. Resolve the blocker, or set override_disputes=true when only disputed results remain, then preview again.",
      });
    }

    const redeemed = await redeemConfirmTokens(sb, {
      actorId: guard.userId,
      tool: TOOL_NAME,
      entries: [{ token: input.confirm_token, target: input.season_id, fingerprint }],
    });
    if (!redeemed.ok) {
      return errorResult(
        `Flex season close refused (${redeemed.code}). Request a fresh preview before confirming.`,
        redeemed.code,
      );
    }

    const traceId = randomUUID();
    try {
      // The canonical engine, with the staff identity this tool already verified. The engine runs the
      // same readiness gate and override audit as the admin screens.
      const result = await runFlexSeasonClose(
        sb,
        {
          season_id: input.season_id,
          override: input.override_disputes === true ? { reason: input.reason } : null,
        },
        guard.userId,
      );

      // The write has succeeded from here on; an audit failure must not be reported as failure.
      let auditFailed = false;
      try {
        await logAdminMutation(sb, guard.userId, "flex_season.close", {
          tool: TOOL_NAME,
          traceId,
        table: "league_seasons",
        rowCount: 1,
        extra: {
          season_id: input.season_id,
          playoff_top_n: playoffTopN,
          reason: input.reason,
          override_disputes: input.override_disputes === true,
          movements_count: Array.isArray((result as any)?.movements)
            ? (result as any).movements.length
            : 0,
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
        playoff_top_n: playoffTopN,
        reason: input.reason,
        result,
      });
    } catch (err: any) {
      const msg = err?.message || "Could not close flex season.";
      if (/not found/i.test(msg)) {
        return errorResult(msg, "not_found");
      }
      if (/Only ILWIR staff/i.test(msg)) return errorResult(msg, "forbidden");
      if (/cannot close yet|disputed result\(s\)|reason of at least/i.test(msg)) {
        return errorResult(msg, "season_not_ready");
      }
      return errorResult(msg, "invalid_input");
    }
  },
});
