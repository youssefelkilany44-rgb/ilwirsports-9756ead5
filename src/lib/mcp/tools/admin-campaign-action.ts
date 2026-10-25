import { defineTool } from "@lovable.dev/mcp-js";
import { randomUUID } from "node:crypto";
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
import { validateBroadcastAudience } from "@/lib/broadcast-lifecycle";
import { checkNoPii } from "@/lib/notification-matrix";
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

const TOOL_NAME = "admin_campaign_action";

/** Announcement links: absolute https:// URLs or internal paths starting with a single "/". */
function isSafeAnnouncementLink(url: string): boolean {
  if (/^https:\/\//i.test(url)) return true;
  return url.startsWith("/") && !url.startsWith("//") && !url.includes("\\");
}

const BroadcastAudienceInput = z.object({
  everyone: z.boolean().optional(),
  onboardedOnly: z.boolean().optional(),
  roles: z.array(z.string().min(1).max(40)).max(20).optional(),
  sportIds: z.array(z.string().uuid()).max(50).optional(),
});

export default defineTool({
  name: TOOL_NAME,
  title: "ILWIR Admin: campaign and announcement actions (preview & confirm)",
  description:
    "Admin-only campaign and announcement management wrapping campaigns.functions.ts (list, create, update, cancel, schedule, send_user_message) and broadcasts.functions.ts (create_announcement, update_announcement). send_user_message is push-only to one verified profile, uses the messages category and regular opt-out/quiet-hours dispatch, and requires preview -> confirm_token. update_announcement only edits announcements still in status 'draft', re-applies the broadcast audience rules (a blank audience is refused; everyone needs confirm_mass_send) and accepts only https:// or internal '/' links. Mutating actions require a two-step preview -> confirm_token handshake (tokens bound to the calling admin, 15-minute expiry, single-use) and write an audit log entry.",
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
        "send_user_message",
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
    target_user_id: z
      .string()
      .uuid()
      .optional()
      .describe("One verified target profile UUID for send_user_message."),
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
    if (!requestMatchesStaffContext(ctx)) {
      return errorResult(
        "The authenticated MCP identity does not match the active request.",
        "auth_context_mismatch",
      );
    }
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
      const editsAnything =
        input.title !== undefined ||
        input.body !== undefined ||
        input.url !== undefined ||
        input.priority !== undefined ||
        input.scheduled_at !== undefined ||
        input.broadcast_audience !== undefined ||
        input.status === "cancelled";
      if (!editsAnything) {
        return errorResult("update_announcement requires at least one field to change.", "invalid_input");
      }
      if (input.broadcast_audience !== undefined) {
        const audienceCheck = validateBroadcastAudience(input.broadcast_audience);
        if (!audienceCheck.ok) return errorResult(audienceCheck.reason, "invalid_input");
        if (input.broadcast_audience.everyone === true && input.confirm_mass_send !== true) {
          return errorResult(
            "An everyone audience targets every profile; set confirm_mass_send=true after reviewing the preview.",
            "invalid_input",
          );
        }
      }
    } else if (input.action === "send_user_message") {
      if (!input.target_user_id || !input.title || !input.body?.trim()) {
        return errorResult(
          "send_user_message requires target_user_id, title, and body.",
          "invalid_input",
        );
      }
      if (input.title.length > 80 || input.body.length > 240) {
        return errorResult("User message title/body exceed the push limits.", "invalid_input");
      }
      const pii = checkNoPii({ title: input.title, body: input.body, url: input.url ?? null });
      if (!pii.ok) {
        return errorResult(`User message rejected: ${pii.reason} in ${pii.field}.`, "invalid_input");
      }
      const { data: targetProfile, error: targetError } = await supabaseServiceRole()
        .from("profiles")
        .select("id")
        .eq("id", input.target_user_id)
        .maybeSingle();
      if (targetError) {
        return errorResult("Could not verify the target profile. Retry before sending.", "target_lookup_failed");
      }
      if (!targetProfile) {
        return errorResult("Target profile was not found; no message was created.", "user_not_found");
      }
    }
    if (
      (input.action === "create_announcement" ||
        input.action === "update_announcement" ||
        input.action === "send_user_message") &&
      input.url !== undefined &&
      !isSafeAnnouncementLink(input.url)
    ) {
      return errorResult("Announcement link must be https:// or an internal path starting with '/'.", "invalid_input");
    }

    const targetId =
      input.campaign_id ??
      input.announcement_id ??
      (input.target_user_id ? `user:${input.target_user_id}:message` : null) ??
      `campaign:${input.action}:${input.title ?? "new"}`;

    const previewPayload: Record<string, unknown> = {
      action: input.action,
      campaign_id: input.campaign_id ?? null,
      announcement_id: input.announcement_id ?? null,
      target_user_id: input.target_user_id ?? null,
      title: input.title ?? null,
      body: input.body ?? null,
      url: input.url ?? null,
      category: input.action === "send_user_message" ? "messages" : input.category ?? null,
      audience:
        input.action === "send_user_message" && input.target_user_id
          ? { type: "tokens", user_ids: [input.target_user_id] }
          : input.audience ?? null,
      broadcast_audience: input.broadcast_audience ?? null,
      priority: input.priority ?? null,
      scheduled_at: input.scheduled_at ?? null,
      is_test: input.is_test ?? null,
      send_now: input.action === "send_user_message" ? true : input.send_now ?? null,
      confirm_mass_send: input.confirm_mass_send ?? null,
      status: input.status ?? null,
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
        target_id: targetId,
        reason: input.reason,
        preview: previewPayload,
        confirm_token,
        next_action:
          "Re-call admin_campaign_action with the exact same parameters and confirm_token to execute.",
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
        `Campaign action refused (${redeemed.code}). Request a fresh preview before confirming.`,
        redeemed.code,
      );
    }

    const traceId = input.trace_id ?? randomUUID();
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
          const patch: Record<string, unknown> = {};
          if (input.title !== undefined) patch.title = input.title;
          if (input.body !== undefined) patch.body = input.body;
          if (input.url !== undefined) patch.link = input.url;
          if (input.priority !== undefined) patch.priority = input.priority;
          if (input.scheduled_at !== undefined) patch.scheduled_for = input.scheduled_at;
          if (input.broadcast_audience !== undefined) {
            patch.audience = input.broadcast_audience;
          }
          // Draft-only: a queued, sending or finished announcement must never be rewritten.
          const { data: updated, error: updateErr } = await sb
            .from("notification_campaigns")
            .update(patch)
            .eq("id", input.announcement_id!)
            .eq("status", "draft")
            .select()
            .maybeSingle();
          if (updateErr) throw new Error(updateErr.message);
          if (!updated) {
            throw new Error("Announcement not found or not a draft; only draft announcements can be edited.");
          }
          result = updated;
        }
      } else if (input.action === "send_user_message") {
        const targetUserId = input.target_user_id!;
        const created = (await createCampaign({
          data: {
            campaign: {
              title: input.title!,
              body: input.body!,
              url: input.url ?? "/notifications",
              category: "messages",
              audience: { type: "tokens", user_ids: [targetUserId] },
              deep_link_target: { type: "notifications", id: null },
              scheduled_at: null,
              is_test: false,
            },
            sendNow: true,
          },
        })) as { id?: string; status?: string };
        if (!created.id) throw new Error("Message campaign could not be queued.");
        result = {
          campaign_id: created.id,
          target_user_id: targetUserId,
          status: created.status ?? "queued",
          channel: "push",
        };
      }

      // The change has succeeded from here on; an audit failure must not be reported as failure.
      let auditFailed = false;
      try {
        await logAdminMutation(sb, guard.userId, `campaign.${input.action}`, {
          tool: TOOL_NAME,
          table: isAnnouncement ? "notification_campaigns" : "push_campaigns",
          traceId,
          rowCount: 1,
          patch: previewPayload,
          extra: {
            reason: input.reason,
            target_id: targetId,
          },
        });
      } catch {
        auditFailed = true;
      }

      return jsonResult({
        ok: true,
        mode: "confirmed",
        action: input.action,
        target_id: targetId,
        reason: input.reason,
        trace_id: traceId,
        audit_failed: auditFailed,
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
