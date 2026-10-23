import { defineTool } from "@lovable.dev/mcp-js";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  liftSuspension,
  setUserRole,
  suspendUser,
} from "@/lib/admin.functions";
import { classifyAccount } from "@/lib/admin-player-command.functions";
import {
  errorResult,
  guardError,
  jsonResult,
  requireAdmin,
  supabaseServiceRole,
} from "./_admin";
import { logAdminMutation } from "./_admin-audit";
import { requestMatchesStaffContext } from "./_admin-pulse";
import {
  fingerprintConfirmState,
  issueConfirmToken,
  redeemConfirmTokens,
  verifyConfirmToken,
} from "./_confirm-token";

const TOOL_NAME = "admin_user_action";

const AccountKindEnum = z.enum([
  "real",
  "internal",
  "test",
  "needs_classification",
]);

const RoleEnum = z.enum([
  "admin",
  "super_admin",
  "moderator",
  "store_manager",
  "tournament_manager",
  "user",
]);

export default defineTool({
  name: TOOL_NAME,
  title: "ILWIR Admin: user moderation, classification & role actions",
  description:
    "Admin user action tool supporting suspend, unsuspend, classify, grant_role, and revoke_role. All actions require reason (>=8 chars) and preview -> confirm_token. grant_role and revoke_role are restricted to super_admin and require a second confirmation step (second_confirm_token). Both confirmation tokens are returned to the calling agent, so the second stage is a re-confirmation in the same conversation, not an out-of-band approval. Tokens are bound to the calling admin, expire after 15 minutes and are single-use.",
  inputSchema: {
    action: z
      .enum(["suspend", "unsuspend", "classify", "grant_role", "revoke_role"])
      .describe("User action to perform."),
    user_id: z
      .string()
      .uuid()
      .optional()
      .describe("Target user UUID."),
    target_user_id: z
      .string()
      .uuid()
      .optional()
      .describe("Alias for user_id (target user UUID)."),
    reason: z
      .string()
      .trim()
      .min(8)
      .max(500)
      .describe("Mandatory audit reason (8-500 chars)."),
    account_kind: AccountKindEnum.optional().describe(
      "Target account classification when action='classify'.",
    ),
    role: RoleEnum.optional().describe(
      "Target role when action='grant_role' or 'revoke_role'.",
    ),
    confirm_token: z
      .string()
      .max(512)
      .optional()
      .describe("First-stage confirmation token returned by the preview step."),
    second_confirm_token: z
      .string()
      .max(512)
      .optional()
      .describe(
        "Second-stage confirmation token required for super_admin grant_role and revoke_role actions.",
      ),
    trace_id: z.string().max(120).optional(),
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
    const guard = await requireAdmin(ctx);
    if (!guard.ok) return guardError(guard);

    const targetUserId = input.user_id ?? input.target_user_id;
    if (!targetUserId) {
      return errorResult("user_id is required.", "invalid_input");
    }

    const isRoleAction =
      input.action === "grant_role" || input.action === "revoke_role";

    if (input.action === "classify" && !input.account_kind) {
      return errorResult(
        "classify requires account_kind ('real' | 'internal' | 'test' | 'needs_classification').",
        "invalid_input",
      );
    }

    if (isRoleAction && !input.role) {
      return errorResult(
        `${input.action} requires role.`,
        "invalid_input",
      );
    }

    const sb = supabaseServiceRole();

    if (isRoleAction) {
      const { data: isSuperAdmin, error: roleErr } = await sb.rpc("has_role", {
        _user_id: guard.userId,
        _role: "super_admin",
      });
      if (roleErr) {
        return errorResult(
          `Super admin check failed: ${roleErr.message}`,
          "role_check_failed",
        );
      }
      if (!isSuperAdmin) {
        return errorResult(
          "Super admin access required for grant_role and revoke_role (role='super_admin').",
          "super_admin_required",
        );
      }
    }

    const targetId = `user:${targetUserId}:${input.action}`;
    const previewPayload: Record<string, unknown> = {
      action: input.action,
      target_user_id: targetUserId,
      account_kind: input.account_kind ?? null,
      role: input.role ?? null,
      reason: input.reason,
    };
    const fingerprint = fingerprintConfirmState(previewPayload);

    if (!input.confirm_token) {
      const confirm_token = issueConfirmToken({
        actorId: guard.userId,
        tool: TOOL_NAME,
        target: targetId,
        fingerprint,
      });
      return jsonResult({
        mode: "preview",
        stage: 1,
        requires_confirmation: true,
        requires_second_confirmation: isRoleAction,
        action: input.action,
        user_id: targetUserId,
        reason: input.reason,
        preview: previewPayload,
        confirm_token,
        next_action: isRoleAction
          ? "Re-call admin_user_action with confirm_token to advance to the second confirmation stage."
          : "Re-call admin_user_action with confirm_token to execute the user action.",
      });
    }

    const stage1Target = targetId;
    const stage1 = verifyConfirmToken({
      token: input.confirm_token,
      actorId: guard.userId,
      tool: TOOL_NAME,
      target: stage1Target,
      fingerprint,
    });
    if (!stage1.ok) {
      return errorResult(
        `User action refused (${stage1.code}). Request a fresh preview before confirming.`,
        stage1.code,
      );
    }

    const stage2ProductId = `${targetId}:stage2`;
    const stage2Fingerprint = fingerprintConfirmState({
      ...previewPayload,
      stage: 2,
    });

    if (isRoleAction) {
      if (!input.second_confirm_token) {
        const second_confirm_token = issueConfirmToken({
          actorId: guard.userId,
          tool: TOOL_NAME,
          target: stage2ProductId,
          fingerprint: stage2Fingerprint,
        });
        return jsonResult({
          mode: "second_confirm_required",
          stage: 2,
          requires_second_confirmation: true,
          action: input.action,
          user_id: targetUserId,
          role: input.role,
          reason: input.reason,
          preview: previewPayload,
          confirm_token: input.confirm_token,
          second_confirm_token,
          next_action:
            "Re-call admin_user_action with both confirm_token and second_confirm_token to finalize the super_admin role change.",
        });
      }

      const stage2 = verifyConfirmToken({
        token: input.second_confirm_token,
        actorId: guard.userId,
        tool: TOOL_NAME,
        target: stage2ProductId,
        fingerprint: stage2Fingerprint,
      });
      if (!stage2.ok) {
        return errorResult(
          `Second confirmation refused (${stage2.code}). Complete both confirmation steps before changing roles.`,
          stage2.code,
        );
      }
    }

    // Single-use: both stages are spent here, before the write.
    const entries = [
      { token: input.confirm_token, target: stage1Target, fingerprint },
      ...(isRoleAction
        ? [
            {
              token: input.second_confirm_token!,
              target: stage2ProductId,
              fingerprint: stage2Fingerprint,
            },
          ]
        : []),
    ];
    const redeemed = await redeemConfirmTokens(sb, {
      actorId: guard.userId,
      tool: TOOL_NAME,
      entries,
    });
    if (!redeemed.ok) {
      return errorResult(
        `User action refused (${redeemed.code}). Request a fresh preview before confirming.`,
        redeemed.code,
      );
    }

    const traceId = input.trace_id ?? randomUUID();
    let result: unknown;
    try {
      let tableName = "profiles";

      if (input.action === "suspend") {
        tableName = "user_suspensions";
        result = await suspendUser({
          data: {
            user_id: targetUserId,
            reason: input.reason,
          },
        });
      } else if (input.action === "unsuspend") {
        tableName = "user_suspensions";
        result = await liftSuspension({
          data: {
            user_id: targetUserId,
          },
        });
      } else if (input.action === "classify") {
        tableName = "account_classifications";
        result = await classifyAccount({
          data: {
            userId: targetUserId,
            kind: input.account_kind!,
            reason: input.reason,
          },
        });
      } else if (input.action === "grant_role") {
        tableName = "user_roles";
        result = await setUserRole({
          data: {
            user_id: targetUserId,
            role: input.role!,
            grant: true,
          },
        });
      } else if (input.action === "revoke_role") {
        tableName = "user_roles";
        result = await setUserRole({
          data: {
            user_id: targetUserId,
            role: input.role!,
            grant: false,
          },
        });
      }

      // The mutation has succeeded from here on; audit failures must not be reported as failure.
      let auditFailed = false;
      try {
        await logAdminMutation(sb, guard.userId, `user.${input.action}`, {
          tool: TOOL_NAME,
          table: tableName,
          traceId,
          rowCount: 1,
          patch: previewPayload,
          extra: {
            reason: input.reason,
            target_user_id: targetUserId,
            second_confirmed: isRoleAction,
          },
        });
      } catch {
        auditFailed = true;
        if (isRoleAction) {
          console.error(`[${TOOL_NAME}] audit write failed after role change (trace ${traceId})`);
        }
      }

      return jsonResult({
        ok: true,
        mode: "confirmed",
        action: input.action,
        user_id: targetUserId,
        reason: input.reason,
        trace_id: traceId,
        audit_failed: auditFailed,
        result,
      });
    } catch (err: any) {
      return errorResult(
        err?.message || "User action failed.",
        "user_action_failed",
      );
    }
  },
});
