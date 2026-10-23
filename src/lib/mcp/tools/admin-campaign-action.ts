import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import {
  AudienceSchema,
  cancelCampaign,
  createCampaign,
  listMonitoring,
  scheduleCampaign,
  updateCampaign,
} from "@/lib/campaigns.functions";
import {
  cancelBroadcast,
  createBroadcast,
  listBroadcasts,
  type BroadcastAudience,
} from "@/lib/broadcasts.functions";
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

const BroadcastAudienceInput = z.object({
  everyone: z.boolean().optional(),
  onboardedOnly: z.boolean().optional(),
  roles: z.array(z.string().min(1).max(40)).max(20).optional(),
  sportIds: z.array(z.string().uuid()).max(50).optional(),
});

export default defineTool({
  name: "admin_campaign_action",
  title: "ILWIR Admin: campaign and announcement actions (preview & confirm)",
  description:
    "Admin-only campaign and announcement management wrapping campaigns.functions.ts (list, create, update, cancel, schedule) and broadcasts.functions.ts (create_announcement, update_announcement). Mutating actions require a two-step preview -> confirm_token handshake and write an audit log entry.",
  inputSchema: {
    action: z
      .enum([
        "list",
        "create",
        "update",
        "cancel",
        "schedule",
        "create_announcement",
        "update_announcement",
      ])
      .describe("Campaign or announcement action to run."),
    reason: z
      .string()
      .trim()
      .min(8)
      .max(500)
      .describe("Audit reason (8-500 chars) recorded in MCP telemetry and store_audit_log."),
    campaign_id: z
      .string()
      .uuid()
      .optional()
      .describe("Target push_campaigns UUID for update, cancel, or schedule."),
    announcement_id: z
      .string()
      .uuid()
      .optional()
      .describe("Target notification_campaigns UUID for update_announcement."),
    title: z.string().trim().min(1).max(160).optional(),
    body: z.string().trim().max(2000).optional(),
    url: z.string().trim().max(500).optional(),
    category: z.string().trim().max(64).optional(),
    audience: AudienceSchema.optional(),
    broadcast_audience: BroadcastAudienceInput.optional(),
    priority: z.number().int().min(1).max(10).optional(),
    scheduled_at: z.string().optional(),
    is_test: z.boolean().optional(),
    send_now: z.boolean().optional(),
    confirm_mass_send: z.boolean().optional(),
    status: z
      .enum(["draft", "queued", "sending", "sent", "failed", "cancelled"])
      .optional(),
    limit: z.number().int().min(1).max(100).optional(),
    confirm_token: z
      .string()
      .max(512)
      .optional()
      .describe("Confirmation token returned by a prior preview call for the exact same parameters."),
    trace_id: z.string().max(120).optional(),
  },
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: false,
  },
  handler: async (input, ctx) => {
    const guard = await requireAdmin(ctx);
    if (!guard.ok) return guardError(guard);

    if (input.action === "list") {
      try {
        const [monitoring, broadcasts] = await Promise.all([
          listMonitoring({
            data: {
              limit: input.limit ?? 50,
              status: input.status,
            },
          }),
          listBroadcasts(),
        ]);
        return jsonResult({
          ok: true,
          action: "list",
          monitoring,
          broadcasts,
        });
      } catch (err: any) {
        return errorResult(
          err?.message || "Could not load campaigns and announcements.",
          "campaign_list_failed",
        );
      }
    }

    if (input.action === "create") {
      if (!input.title || !input.body) {
        return errorResult(
          "create requires both title and body.",
          "invalid_input",
        );
      }
    } else if (input.action === "update" || input.action === "cancel") {
      if (!input.campaign_id) {
        return errorResult(
          `${input.action} requires campaign_id.`,
          "invalid_input",
        );
      }
    } else if (input.action === "schedule") {
      if (!input.campaign_id || !input.scheduled_at) {
        return errorResult(
          "schedule requires campaign_id and scheduled_at.",
          "invalid_input",
        );
      }
    } else if (input.action === "create_announcement") {
      if (!input.title) {
        return errorResult(
          "create_announcement requires title.",
          "invalid_input",
        );
      }
    } else if (input.action === "update_announcement") {
      if (!input.announcement_id) {
        return errorResult(
          "update_announcement requires announcement_id.",
          "invalid_input",
        );
      }
    }

    const targetId =
      input.campaign_id ??
      input.announcement_id ??
      `campaign:${input.action}:${input.title ?? "new"}`;

    const previewPayload: Record<string, unknown> = {
      action: input.action,
      campaign_id: input.campaign_id ?? null,
      announcement_id: input.announcement_id ?? null,
      title: input.title ?? null,
      body: input.body ?? null,
      url: input.url ?? null,
      category: input.category ?? null,
      audience: input.audience ?? null,
      broadcast_audience: input.broadcast_audience ?? null,
      priority: input.priority ?? null,
      scheduled_at: input.scheduled_at ?? null,
      is_test: input.is_test ?? null,
      send_now: input.send_now ?? null,
      confirm_mass_send: input.confirm_mass_send ?? null,
      status: input.status ?? null,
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
        target_id: targetId,
        reason: input.reason,
        preview: previewPayload,
        confirm_token,
        next_action:
          "Re-call admin_campaign_action with the exact same parameters and confirm_token to execute.",
      });
    }

    const verified = verifyPublishConfirmToken({
      token: input.confirm_token,
      productId: targetId,
      fingerprint,
    });
    if (!verified.ok) {
      return errorResult(
        `Campaign action refused (${verified.code}). Request a fresh preview before confirming.`,
        verified.code,
      );
    }

    try {
      let result: unknown;
      const isAnnouncement =
        input.action === "create_announcement" ||
        input.action === "update_announcement";

      if (input.action === "create") {
        result = await createCampaign({
          data: {
            title: input.title!,
            body: input.body!,
            url: input.url ?? null,
            category: input.category ?? "general",
            audience: input.audience ?? { type: "all" },
            scheduled_at: input.scheduled_at ?? null,
            is_test: input.is_test ?? false,
          },
        });
      } else if (input.action === "update") {
        result = await updateCampaign({
          data: {
            id: input.campaign_id!,
            title: input.title,
            body: input.body,
            url: input.url,
            category: input.category,
            audience: input.audience,
            scheduled_at: input.scheduled_at,
            is_test: input.is_test,
          },
        });
      } else if (input.action === "cancel") {
        result = await cancelCampaign({
          data: { id: input.campaign_id! },
        });
      } else if (input.action === "schedule") {
        result = await scheduleCampaign({
          data: {
            id: input.campaign_id!,
            scheduled_at: input.scheduled_at!,
          },
        });
      } else if (input.action === "create_announcement") {
        const audience: BroadcastAudience = input.broadcast_audience ?? {
          onboardedOnly: true,
        };
        result = await createBroadcast({
          data: {
            title: input.title!,
            body: input.body ?? null,
            link: input.url ?? null,
            audience,
            priority: input.priority ?? 5,
            scheduledFor: input.scheduled_at ?? null,
            sendNow: input.send_now ?? false,
            confirmMassSend: input.confirm_mass_send ?? false,
          },
        });
      } else if (input.action === "update_announcement") {
        if (input.status === "cancelled") {
          result = await cancelBroadcast({
            data: { id: input.announcement_id! },
          });
        } else {
          const sb = supabaseServiceRole();
          const patch: Record<string, unknown> = {};
          if (input.title !== undefined) patch.title = input.title;
          if (input.body !== undefined) patch.body = input.body;
          if (input.url !== undefined) patch.link = input.url;
          if (input.priority !== undefined) patch.priority = input.priority;
          if (input.scheduled_at !== undefined) patch.scheduled_for = input.scheduled_at;
          if (input.broadcast_audience !== undefined) {
            patch.audience = input.broadcast_audience;
          }
          const { data: updated, error: updateErr } = await sb
            .from("notification_campaigns")
            .update(patch)
            .eq("id", input.announcement_id!)
            .select()
            .maybeSingle();
          if (updateErr) throw new Error(updateErr.message);
          result = updated;
        }
      }

      const sb = supabaseServiceRole();
      await logAdminMutation(sb, guard.userId, `campaign.${input.action}`, {
        tool: "admin_campaign_action",
        table: isAnnouncement ? "notification_campaigns" : "push_campaigns",
        traceId: input.trace_id ?? null,
        rowCount: 1,
        patch: previewPayload,
        extra: {
          reason: input.reason,
          target_id: targetId,
        },
      });

      return jsonResult({
        ok: true,
        mode: "confirmed",
        action: input.action,
        target_id: targetId,
        reason: input.reason,
        result,
      });
    } catch (err: any) {
      return errorResult(
        err?.message || "Campaign action failed.",
        "campaign_action_failed",
      );
    }
  },
});
