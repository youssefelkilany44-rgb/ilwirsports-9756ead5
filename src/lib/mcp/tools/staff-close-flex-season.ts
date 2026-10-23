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
import { closeFlexSeason } from "@/lib/flex-leagues.functions";

const TOOL_NAME = "staff_close_flex_season";

export default defineTool({
  name: TOOL_NAME,
  title: "ILWIR Staff: close flex season (preview & confirm)",
  description:
    "Two-step preview and confirm closure of a flex league season. Computes promotion/relegation movements via closeFlexSeason, requires competition staff role and an audit reason (>=8 chars).",
  inputSchema: {
    season_id: z.string().uuid().describe("Target flex_seasons UUID to close."),
    top_n_per_division: z
      .number()
      .int()
      .min(0)
      .max(16)
      .optional()
      .describe("Number of players promoted/relegated per division boundary (default 2)."),
    reason: z.string().trim().min(8).max(500).describe("Audit reason for closing the flex season (8-500 chars)."),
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

    const topN = input.top_n_per_division ?? 2;
    const previewState = {
      action: "close_flex_season" as const,
      season_id: input.season_id,
      top_n_per_division: topN,
      reason: input.reason,
    };
    const fingerprint = fingerprintConfirmState(previewState);

    if (!input.confirm_token) {
      const confirm_token = issueConfirmToken({
        actorId: guard.userId,
        tool: TOOL_NAME,
        target: input.season_id,
        fingerprint,
      });
      return jsonResult({
        mode: "preview",
        ...previewState,
        confirm_token,
        next_action:
          "Re-call staff_close_flex_season with the same season_id, top_n_per_division, reason, and confirm_token to close the season.",
      });
    }

    const sb = supabaseServiceRole();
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
      const result = await closeFlexSeason({
        data: {
          season_id: input.season_id,
          top_n_per_division: topN,
        },
      });

      // The write has succeeded from here on; an audit failure must not be reported as failure.
      let auditFailed = false;
      try {
        await logAdminMutation(sb, guard.userId, "flex_season.close", {
          tool: TOOL_NAME,
          traceId,
        table: "flex_seasons",
        rowCount: 1,
        extra: {
          season_id: input.season_id,
          top_n_per_division: topN,
          reason: input.reason,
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
        top_n_per_division: topN,
        reason: input.reason,
        result,
      });
    } catch (err: any) {
      const msg = err?.message || "Could not close flex season.";
      if (/not found/i.test(msg)) {
        return errorResult(msg, "not_found");
      }
      return errorResult(msg, "invalid_input");
    }
  },
});
