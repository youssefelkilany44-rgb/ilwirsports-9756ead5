import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireAdmin, guardError, errorResult, jsonResult } from "./_admin";
import { runCompliantEmailCampaign } from "@/lib/email/campaign-compliance.server";
import { cancelMarketingCampaign } from "@/lib/email/marketing-campaign-control.server";
import { AudienceSchema } from "@/lib/campaigns.functions";
import {
  emailQueueReceiptSchema,
  emailCancelReceiptSchema,
} from "@/lib/email/forward-promotion-db.server";
const count = z.number().int().nonnegative().safe();
export const emailCampaignOperationSchema = z.union([
  z.object({
    mode: z.literal("preview"),
    requires_confirmation: z.literal(true),
    confirm_token: z.string(),
    preview: z.object({
      title: z.string(),
      body: z.string(),
      url: z.string().nullable(),
      audience_type: z.string(),
      locale: z.string(),
      consented_recipients: count,
      daily_cap_suppressed: count,
      other_suppressed: count,
      eligible_recipients: count,
      per_user_daily_cap: z.literal(1),
      cap_window: z.literal("rolling_24_hours"),
      quiet_hours_deferred: z.boolean(),
      scheduled_for: z.string().nullable(),
      activation: z.enum(["enabled", "disabled"]),
      headers: z.record(z.string(), z.string()),
    }),
  }),
  emailQueueReceiptSchema.extend({
    mode: z.literal("confirmed"),
    quiet_hours_deferred: z.boolean(),
    sent: z.literal(0),
    skipped: count,
    audit_failed: z.boolean(),
  }),
  z.object({
    mode: z.literal("preview"),
    id: z.string().uuid(),
    status: z.string(),
    title: z.string(),
    confirm_token: z.string(),
  }),
  z.object({ mode: z.literal("confirmed"), receipt: emailCancelReceiptSchema }),
]);
const command = z.discriminatedUnion("op", [
  z
    .object({
      op: z.literal("queue"),
      title: z.string().trim().min(1).max(120),
      body: z.string().trim().min(1).max(1000),
      url: z.string().max(500).nullable().optional(),
      audience: AudienceSchema,
      locale: z.enum(["en", "ms", "ar", "id", "tr", "ur", "fr"]).default("en"),
      scheduled_at: z.string().datetime({ offset: true }).nullable().optional(),
    })
    .strict(),
  z.object({ op: z.literal("cancel"), id: z.string().uuid() }).strict(),
]);
export default defineTool({
  name: "store_manage_email_campaign",
  title: "Marketing: preview, approve or cancel email campaign",
  description:
    "Admin only. Preview exact consented audience and approved copy; repeat only after explicit merchant approval using the one-use confirmation token. Queued is not sent. Current worker checks opt-out, verified address, quiet hours and shared promo reservation before email. No FCM fallback. Cancel stops future attempts, not a message already handed to provider. Activation requires approved deployment. Use store_list_email_campaigns to read receipts after a timeout.",
  inputSchema: { command, confirm_token: z.string().max(512).optional() },
  outputSchema: { email_campaign: emailCampaignOperationSchema },
  annotations: {
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint: false,
    openWorldHint: false,
  },
  handler: async ({ command, confirm_token }, ctx) => {
    const g = await requireAdmin(ctx);
    if (!g.ok) return guardError(g);
    try {
      const r =
        command.op === "cancel"
          ? await cancelMarketingCampaign(g.userId, command.id, confirm_token)
          : await runCompliantEmailCampaign({
              actorId: g.userId,
              title: command.title,
              body: command.body,
              url: command.url,
              audience: command.audience,
              locale: command.locale,
              scheduledAt: command.scheduled_at,
              confirmToken: confirm_token,
            });
      return jsonResult(emailCampaignOperationSchema.parse(r), "email_campaign");
    } catch (e) {
      const code = e instanceof Error ? e.message : "";
      const safe =
        /^(email_|campaign_confirmation_|invalid_campaign_|marketing_campaign_|marketing_cancel_|consent_lookup_failed|no_eligible_recipients|campaign_pii_rejected)[a-z_]*$/.test(
          code,
        )
          ? code
          : "email_campaign_unavailable";
      return errorResult(
        "Campaign operation not established; inspect receipts before retry.",
        safe,
      );
    }
  },
});
