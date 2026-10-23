import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { errorResult, jsonResult, supabaseServiceRole } from "./_admin";
import { logAdminMutation } from "./_admin-audit";
import { COMPETITION_ROLES, guardStaffError, requireStaff } from "./_staff";
import {
  fingerprintPublishState,
  issuePublishConfirmToken,
  verifyPublishConfirmToken,
} from "./_store-publish-confirm";
import { closeFlexSeason } from "@/lib/flex-leagues.functions";

export default defineTool({
  name: "staff_close_flex_season",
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
    const guard = await requireStaff(ctx, COMPETITION_ROLES);
    if ("error" in guard) return guardStaffError(guard);

    const topN = input.top_n_per_division ?? 2;
    const previewState = {
      action: "close_flex_season" as const,
      season_id: input.season_id,
      top_n_per_division: topN,
      reason: input.reason,
    };
    const fingerprint = fingerprintPublishState(previewState);

    if (!input.confirm_token) {
      const confirm_token = issuePublishConfirmToken({
        productId: input.season_id,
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

    const verified = verifyPublishConfirmToken({
      token: input.confirm_token,
      productId: input.season_id,
      fingerprint,
    });
    if (!verified.ok) {
      return errorResult(
        `Flex season close refused (${verified.code}). Request a fresh preview before confirming.`,
        verified.code,
      );
    }

    try {
      const result = await closeFlexSeason({
        data: {
          season_id: input.season_id,
          top_n_per_division: topN,
        },
      });

      const sb = supabaseServiceRole();
      await logAdminMutation(sb, guard.userId, "flex_season.close", {
        tool: "staff_close_flex_season",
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

      return jsonResult({
        ok: true,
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
