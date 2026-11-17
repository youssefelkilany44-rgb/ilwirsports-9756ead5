import { defineTool } from "@lovable.dev/mcp-js";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  adminGrantMembership,
  adminGrantTimedMembership,
  adminListMemberships,
  adminListPendingIntents,
  adminMembershipKpis,
  adminResetTestMembership,
  adminRevokeMembership,
} from "@/lib/membership-admin.functions";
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
} from "./_confirm-token";

const TOOL_NAME = "admin_membership_action";

const PaidTierEnum = z.enum(["plus", "pro", "elite"]);
const AllTierEnum = z.enum(["free", "plus", "pro", "elite"]);
const StatusEnum = z.enum(["active", "past_due", "cancelled", "expired"]);
const CycleEnum = z.enum(["monthly", "yearly"]);

export default defineTool({
  name: TOOL_NAME,
  title: "ILWIR Admin: membership view, grant, revoke & test reset",
  description:
    "Admin-only membership management tool wrapping membership-admin.functions.ts. Supports view (list memberships, KPIs, and pending manual billing intents) and mutating actions (grant, revoke, reset_test). All calls require reason (>=8 chars); mutations require a preview -> confirm_token handshake, tokens are bound to the calling admin, expire after 15 minutes and are single-use, and mutations write an audit row.",
  inputSchema: {
    action: z
      .enum(["view", "grant", "revoke", "reset_test"])
      .describe("Membership action to perform."),
    reason: z
      .string()
      .trim()
      .min(8)
      .max(500)
      .describe("Mandatory audit reason (8-500 chars)."),
    user_id: z
      .string()
      .uuid()
      .optional()
      .describe("Target user UUID (required for grant, revoke, and reset_test; optional filter for view)."),
    tier: AllTierEnum.optional().describe(
      "Membership tier ('plus' | 'pro' | 'elite' for grant/revoke; optional filter including 'free' for view).",
    ),
    status: StatusEnum.optional().describe(
      "Optional membership status filter when action='view'.",
    ),
    q: z
      .string()
      .max(120)
      .optional()
      .describe("Optional search query when action='view'."),
    limit: z
      .number()
      .int()
      .min(1)
      .max(500)
      .optional()
      .describe("Optional row limit when action='view' (default 100)."),
    offset: z
      .number()
      .int()
      .min(0)
      .optional()
      .describe("Optional pagination offset when action='view' (default 0)."),
    cycle: CycleEnum.optional().describe(
      "Legacy grant duration ('monthly' | 'yearly', default monthly). These are non-renewing gifts, NOT HitPay billing.",
    ),
    grant_kind: z.enum(["gift", "trial"]).optional().describe("Optional non-renewing admin gift or free trial. A trial must be days, 1–30."),
    grant_unit: z.enum(["days", "months"]).optional().describe("Exact duration unit for a timed grant; provide grant_quantity too."),
    grant_quantity: z.number().int().min(1).max(366).optional().describe("1–366 days or 1–12 months; free trial is 1–30 days."),
    hard: z
      .boolean()
      .optional()
      .describe("When action='revoke', whether to hard-cancel immediately (default false)."),
    note: z
      .string()
      .max(500)
      .optional()
      .describe("Optional admin note passed to membership-admin.functions.ts (defaults to reason)."),
    confirm_token: z
      .string()
      .max(512)
      .optional()
      .describe("Confirmation token returned by a prior preview call for the exact same parameters."),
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

    if (input.action === "view") {
      try {
        const [memberships, kpis, pendingIntents] = await Promise.all([
          adminListMemberships({
            data: {
              tier: input.tier,
              status: input.status,
              q: input.q,
              limit: input.limit ?? 100,
              offset: input.offset ?? 0,
            },
          }),
          adminMembershipKpis(),
          adminListPendingIntents(),
        ]);

        const list = Array.isArray(memberships) ? memberships : [];
        const filtered = input.user_id
          ? list.filter((row: any) => row?.user_id === input.user_id)
          : list;

        return jsonResult({
          ok: true,
          action: "view",
          reason: input.reason,
          user_id: input.user_id ?? null,
          kpis: kpis ?? {},
          memberships: filtered,
          pending_intents: Array.isArray(pendingIntents) ? pendingIntents : [],
        });
      } catch (err: any) {
        return errorResult(
          err?.message || "Could not load membership admin view.",
          "membership_view_failed",
        );
      }
    }

    if (!input.user_id) {
      return errorResult(
        `${input.action} requires user_id (UUID).`,
        "invalid_input",
      );
    }

    const paidTierParsed =
      input.action === "grant" || input.action === "revoke"
        ? PaidTierEnum.safeParse(input.tier)
        : null;

    if (
      (input.action === "grant" || input.action === "revoke") &&
      (!paidTierParsed || !paidTierParsed.success)
    ) {
      return errorResult(
        `${input.action} requires tier ('plus' | 'pro' | 'elite').`,
        "invalid_input",
      );
    }

    const paidTier = paidTierParsed?.success ? paidTierParsed.data : undefined;
    if (input.action === "grant") {
      const timed = input.grant_unit !== undefined || input.grant_quantity !== undefined || input.grant_kind !== undefined;
      if (timed && (input.grant_unit === undefined || input.grant_quantity === undefined)) {
        return errorResult("Timed grants need both grant_unit and grant_quantity.", "invalid_grant_duration");
      }
      if (timed && input.cycle !== undefined) {
        return errorResult("Use either cycle or grant_unit/grant_quantity, not both.", "ambiguous_grant_duration");
      }
      if (input.grant_unit === "months" && (input.grant_quantity ?? 0) > 12) {
        return errorResult("Maximum timed gift is 12 months.", "invalid_grant_duration");
      }
      if (input.grant_kind === "trial" && (input.grant_unit !== "days" || (input.grant_quantity ?? 0) > 30)) {
        return errorResult("Free trial duration must be 1–30 days.", "invalid_trial_duration");
      }
    }
    const effectiveNote = input.note ?? input.reason;
    const targetId = `membership:${input.user_id}:${input.action}`;

    const previewPayload: Record<string, unknown> = {
      action: input.action,
      user_id: input.user_id,
      tier: paidTier ?? null,
      cycle: input.action === "grant" && !input.grant_unit ? (input.cycle ?? "monthly") : null,
      grant_kind: input.action === "grant" && input.grant_unit ? (input.grant_kind ?? "gift") : null,
      grant_unit: input.action === "grant" ? (input.grant_unit ?? null) : null,
      grant_quantity: input.action === "grant" ? (input.grant_quantity ?? null) : null,
      hard: input.action === "revoke" ? Boolean(input.hard) : null,
      note: effectiveNote,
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
        requires_confirmation: true,
        action: input.action,
        user_id: input.user_id,
        tier: paidTier ?? null,
        reason: input.reason,
        preview: previewPayload,
        confirm_token,
        next_action:
          "Re-call admin_membership_action with the exact same parameters and confirm_token to execute.",
      });
    }

    const sb = supabaseServiceRole();
    const redeemed = await redeemConfirmTokens(sb, {
      actorId: guard.userId,
      tool: TOOL_NAME,
      entries: [{ token: input.confirm_token, target: targetId, fingerprint }],
    });
    if (!redeemed.ok) {
      return errorResult(
        `Membership action refused (${redeemed.code}). Request a fresh preview before confirming.`,
        redeemed.code,
      );
    }

    const traceId = input.trace_id ?? randomUUID();
    let result: unknown;
    try {

      if (input.action === "grant") {
        result = input.grant_unit && input.grant_quantity
          ? await adminGrantTimedMembership({
              data: {
                user_id: input.user_id,
                tier: paidTier!,
                kind: input.grant_kind ?? "gift",
                unit: input.grant_unit,
                quantity: input.grant_quantity,
                request_id: randomUUID(),
                note: effectiveNote,
              },
            })
          : await adminGrantMembership({
              data: {
                user_id: input.user_id,
                tier: paidTier!,
                cycle: input.cycle ?? "monthly",
                note: effectiveNote,
              },
            });
      } else if (input.action === "revoke") {
        result = await adminRevokeMembership({
          data: {
            user_id: input.user_id,
            tier: paidTier!,
            hard: input.hard ?? false,
            note: effectiveNote,
          },
        });
      } else if (input.action === "reset_test") {
        result = await adminResetTestMembership({
          data: {
            user_id: input.user_id,
            note: effectiveNote,
          },
        });
      }

      // The mutation has succeeded from here on; an audit failure must not be reported as failure.
      let auditFailed = false;
      try {
        await logAdminMutation(sb, guard.userId, `membership.${input.action}`, {
          tool: TOOL_NAME,
          table: "memberships",
          traceId,
          rowCount: 1,
          patch: previewPayload,
          extra: {
            reason: input.reason,
            user_id: input.user_id,
            tier: paidTier ?? null,
          },
        });
      } catch {
        auditFailed = true;
      }

      return jsonResult({
        ok: true,
        mode: "confirmed",
        action: input.action,
        user_id: input.user_id,
        tier: paidTier ?? null,
        reason: input.reason,
        trace_id: traceId,
        audit_failed: auditFailed,
        result,
      });
    } catch (err: any) {
      return errorResult(
        err?.message || "Membership action failed.",
        "membership_action_failed",
      );
    }
  },
});
