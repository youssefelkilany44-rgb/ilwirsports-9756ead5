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
import * as flexLeagues from "@/lib/flex-leagues.functions";
import { adminResolveFlexDispute as hubResolveFlexDispute } from "@/lib/admin-competitions-hub.functions";
import { forceConfirmFlexMatch, voidFlexMatch } from "@/lib/staff-surfaces.functions";

const setScoreSchema = z.object({
  a: z.number().int().min(0).max(99),
  b: z.number().int().min(0).max(99),
});

export default defineTool({
  name: "staff_flex_match_action",
  title: "ILWIR Staff: flex match action (preview & confirm)",
  description:
    "Two-step preview and confirm staff intervention on a flex league match: resolve_dispute, void_match, or force_confirm. Requires competition staff role, an audit reason (>=8 chars), and a confirm_token on execution.",
  inputSchema: {
    action: z
      .enum(["resolve_dispute", "void_match", "force_confirm"])
      .describe("Action to execute on the flex match."),
    match_id: z.string().uuid().describe("Target flex_matches UUID."),
    winner_side: z
      .enum(["a", "b"])
      .optional()
      .describe("Required when action is 'resolve_dispute': winning side ('a' or 'b')."),
    sets: z
      .array(setScoreSchema)
      .max(7)
      .optional()
      .describe("Optional validated set scores when resolving a dispute."),
    reason: z.string().trim().min(8).max(500).describe("Audit reason for this flex match intervention (8-500 chars)."),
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

    if (input.action === "resolve_dispute" && !input.winner_side) {
      return errorResult(
        "winner_side ('a' or 'b') is required when action is 'resolve_dispute'.",
        "invalid_input",
      );
    }

    const previewState = {
      action: input.action,
      match_id: input.match_id,
      winner_side: input.action === "resolve_dispute" ? input.winner_side ?? null : null,
      sets: input.action === "resolve_dispute" ? input.sets ?? null : null,
      reason: input.reason,
    };
    const fingerprint = fingerprintPublishState(previewState);

    if (!input.confirm_token) {
      const confirm_token = issuePublishConfirmToken({
        productId: input.match_id,
        fingerprint,
      });
      return jsonResult({
        mode: "preview",
        ...previewState,
        confirm_token,
        next_action:
          "Re-call staff_flex_match_action with the identical parameters and confirm_token to execute this match action.",
      });
    }

    const verified = verifyPublishConfirmToken({
      token: input.confirm_token,
      productId: input.match_id,
      fingerprint,
    });
    if (!verified.ok) {
      return errorResult(
        `Flex match action refused (${verified.code}). Request a fresh preview before confirming.`,
        verified.code,
      );
    }

    try {
      let result: unknown;
      if (input.action === "resolve_dispute") {
        let customResolveFn:
          | ((args: { data: Record<string, unknown> }) => Promise<unknown>)
          | undefined;
        try {
          const candidate = (flexLeagues as Record<string, unknown>).adminResolveFlexDispute;
          if (typeof candidate === "function") {
            customResolveFn = candidate as (args: { data: Record<string, unknown> }) => Promise<unknown>;
          }
        } catch {
          customResolveFn = undefined;
        }
        const resolveFn =
          customResolveFn ??
          hubResolveFlexDispute ??
          flexLeagues.organizerResolveDispute;

        result = await resolveFn({
          data: {
            match_id: input.match_id,
            winner_side: input.winner_side!,
            sets: input.sets,
          },
        });
      } else if (input.action === "void_match") {
        result = await voidFlexMatch({
          data: {
            matchId: input.match_id,
            reason: input.reason,
          },
        });
      } else {
        result = await forceConfirmFlexMatch({
          data: {
            matchId: input.match_id,
            reason: input.reason,
          },
        });
      }

      const sb = supabaseServiceRole();
      await logAdminMutation(sb, guard.userId, `flex_match.${input.action}`, {
        tool: "staff_flex_match_action",
        table: "flex_matches",
        rowCount: 1,
        extra: {
          match_id: input.match_id,
          action: input.action,
          winner_side: input.winner_side ?? null,
          reason: input.reason,
        },
      });

      return jsonResult({
        ok: true,
        mode: "confirmed",
        action: input.action,
        match_id: input.match_id,
        reason: input.reason,
        result,
      });
    } catch (err: any) {
      const msg = err?.message || "Could not complete flex match action.";
      if (/not found/i.test(msg)) {
        return errorResult(msg, "not_found");
      }
      return errorResult(msg, "invalid_input");
    }
  },
});
