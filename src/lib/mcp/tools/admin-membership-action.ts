import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import {
  adminGrantMembership,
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
import {
  fingerprintPublishState,
  issuePublishConfirmToken,
  verifyPublishConfirmToken,
} from "./_store-publish-confirm";

const PaidTierEnum = z.enum(["plus", "pro", "elite"]);
const AllTierEnum = z.enum(["free", "plus", "pro", "elite"]);
const StatusEnum = z.enum(["active", "past_due", "cancelled", "expired"]);
const CycleEnum = z.enum(["monthly", "yearly"]);

export default defineTool({
  name: "admin_membership_action",
  title: "ILWIR Admin: membership view, grant, revoke & test reset",
  description:
    "Admin-only membership management tool wrapping membership-admin.functions.ts. Supports view (list memberships, KPIs, and pending manual billing intents) and mutating actions (grant, revoke, reset_test). All calls require reason (>=8 chars); mutations require a preview -> confirm_token handshake and write an audit row.",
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
      "Billing cycle ('monthly' | 'yearly') when action='grant' (default 'monthly').",
    ),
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
    const effectiveNote = input.note ?? input.reason;
    const targetId = `membership:${input.user_id}:${input.action}`;

    const previewPayload: Record<string, unknown> = {
      action: input.action,
      user_id: input.user_id,
      tier: paidTier ?? null,
      cycle: input.action === "grant" ? (input.cycle ?? "monthly") : null,
      hard: input.action === "revoke" ? Boolean(input.hard) : null,
      note: effectiveNote,
      reason: input.reason,
    };

    const fingerprint = fingerprintPublishState(previewPayload);

    if (!input.confirm_token) {
      const confirm_token = issuePublishConfirmToken({
        productId: targetId,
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

    const verified = verifyPublishConfirmToken({
      token: input.confirm_token,
      productId: targetId,
      fingerprint,
    });
    if (!verified.ok) {
      return errorResult(
        `Membership action refused (${verified.code}). Request a fresh preview before confirming.`,
        verified.code,
      );
    }

    try {
      let result: unknown;

      if (input.action === "grant") {
        result = await adminGrantMembership({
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

      const sb = supabaseServiceRole();
      await logAdminMutation(sb, guard.userId, `membership.${input.action}`, {
        tool: "admin_membership_action",
        table: "memberships",
        traceId: input.trace_id ?? null,
        rowCount: 1,
        patch: previewPayload,
        extra: {
          reason: input.reason,
          user_id: input.user_id,
          tier: paidTier ?? null,
        },
      });

      return jsonResult({
        ok: true,
        mode: "confirmed",
        action: input.action,
        user_id: input.user_id,
        tier: paidTier ?? null,
        reason: input.reason,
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
