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
import {
  approveRegistration,
  enterResult,
  generateFixtures,
  rejectRegistration,
} from "@/lib/leagues.functions";
import { reopenMatchSheet } from "@/lib/league-sheet-confirm.functions";

export default defineTool({
  name: "staff_team_league_action",
  title: "ILWIR Staff: team league action (preview & confirm)",
  description:
    "Two-step preview and confirm staff action on team leagues: generate_fixtures, approve_registration, reject_registration, enter_result, or reopen_sheet. Requires competition staff role, an audit reason (>=8 chars), and a confirm_token on execution.",
  inputSchema: {
    action: z
      .enum([
        "generate_fixtures",
        "approve_registration",
        "reject_registration",
        "enter_result",
        "reopen_sheet",
      ])
      .describe("Team league staff action to perform."),
    season_id: z
      .string()
      .uuid()
      .optional()
      .describe("Required for 'generate_fixtures': league_seasons UUID."),
    replace_played: z
      .boolean()
      .optional()
      .describe("Optional for 'generate_fixtures': whether to replace played fixtures (default false)."),
    team_id: z
      .string()
      .uuid()
      .optional()
      .describe("Required for 'approve_registration' and 'reject_registration': league_teams UUID."),
    fixture_id: z
      .string()
      .uuid()
      .optional()
      .describe("Required for 'enter_result' and 'reopen_sheet': league_fixtures UUID."),
    home_score: z
      .number()
      .int()
      .min(0)
      .max(99)
      .optional()
      .describe("Required for 'enter_result': home team score (0-99)."),
    away_score: z
      .number()
      .int()
      .min(0)
      .max(99)
      .optional()
      .describe("Required for 'enter_result': away team score (0-99)."),
    reason: z
      .string()
      .trim()
      .min(8)
      .max(500)
      .describe("Audit reason for this team league action (8-500 chars)."),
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

    let targetId: string | undefined;
    let targetTable = "league_seasons";

    if (input.action === "generate_fixtures") {
      if (!input.season_id) {
        return errorResult("season_id is required when action is 'generate_fixtures'.", "invalid_input");
      }
      targetId = input.season_id;
      targetTable = "league_fixtures";
    } else if (input.action === "approve_registration" || input.action === "reject_registration") {
      if (!input.team_id) {
        return errorResult(`team_id is required when action is '${input.action}'.`, "invalid_input");
      }
      targetId = input.team_id;
      targetTable = "league_teams";
    } else if (input.action === "enter_result") {
      if (!input.fixture_id || typeof input.home_score !== "number" || typeof input.away_score !== "number") {
        return errorResult(
          "fixture_id, home_score, and away_score are required when action is 'enter_result'.",
          "invalid_input",
        );
      }
      targetId = input.fixture_id;
      targetTable = "league_fixtures";
    } else if (input.action === "reopen_sheet") {
      if (!input.fixture_id) {
        return errorResult("fixture_id is required when action is 'reopen_sheet'.", "invalid_input");
      }
      targetId = input.fixture_id;
      targetTable = "league_fixtures";
    }

    if (!targetId) {
      return errorResult("Missing target identifier for team league action.", "invalid_input");
    }

    const previewState = {
      action: input.action,
      season_id: input.season_id ?? null,
      replace_played: input.replace_played ?? false,
      team_id: input.team_id ?? null,
      fixture_id: input.fixture_id ?? null,
      home_score: input.home_score ?? null,
      away_score: input.away_score ?? null,
      reason: input.reason,
    };
    const fingerprint = fingerprintPublishState(previewState);

    if (!input.confirm_token) {
      const confirm_token = issuePublishConfirmToken({
        productId: targetId,
        fingerprint,
      });
      return jsonResult({
        mode: "preview",
        ...previewState,
        confirm_token,
        next_action:
          "Re-call staff_team_league_action with the identical parameters and confirm_token to execute this action.",
      });
    }

    const verified = verifyPublishConfirmToken({
      token: input.confirm_token,
      productId: targetId,
      fingerprint,
    });
    if (!verified.ok) {
      return errorResult(
        `Team league action refused (${verified.code}). Request a fresh preview before confirming.`,
        verified.code,
      );
    }

    try {
      let result: unknown;
      if (input.action === "generate_fixtures") {
        result = await generateFixtures({
          data: {
            season_id: input.season_id!,
            replace_played: input.replace_played ?? false,
          },
        });
      } else if (input.action === "approve_registration") {
        result = await approveRegistration({
          data: {
            team_id: input.team_id!,
          },
        });
      } else if (input.action === "reject_registration") {
        result = await rejectRegistration({
          data: {
            team_id: input.team_id!,
            reason: input.reason,
          },
        });
      } else if (input.action === "enter_result") {
        result = await enterResult({
          data: {
            fixture_id: input.fixture_id!,
            home_score: input.home_score!,
            away_score: input.away_score!,
          },
        });
      } else {
        result = await reopenMatchSheet({
          data: {
            fixture_id: input.fixture_id!,
          },
        });
      }

      const sb = supabaseServiceRole();
      await logAdminMutation(sb, guard.userId, `team_league.${input.action}`, {
        tool: "staff_team_league_action",
        table: targetTable,
        rowCount: 1,
        extra: {
          ...previewState,
        },
      });

      return jsonResult({
        ok: true,
        mode: "confirmed",
        ...previewState,
        result,
      });
    } catch (err: any) {
      const msg = err?.message || "Could not complete team league action.";
      if (/not found/i.test(msg)) {
        return errorResult(msg, "not_found");
      }
      return errorResult(msg, "invalid_input");
    }
  },
});
