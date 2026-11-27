import { z } from "zod";
import {
  promotionRpc,
  readEmailPolicy,
  readEmailApprovalRows,
  emailCancelReceiptSchema,
} from "./forward-promotion-db.server";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  fingerprintConfirmState,
  issueConfirmToken,
  redeemConfirmTokens,
} from "@/lib/mcp/tools/_confirm-token";

const safeCount = z.number().int().nonnegative().safe().nullable();
export const emailCampaignListSchema = z.object({
  activation: z.enum(["enabled", "disabled"]),
  basis: z.literal("provider_acceptance_not_inbox_delivery"),
  campaigns: z
    .array(
      z.object({
        id: z.string().uuid(),
        title: z.string(),
        status: z.string(),
        scheduled_for: z.string().nullable(),
        created_at: z.string(),
        approved_recipients: safeCount,
        processed: safeCount,
        provider_accepted: safeCount,
        skipped: safeCount,
        failed: safeCount,
        ambiguous: safeCount,
        lease_pending: z.boolean(),
        inbox_delivered: z.null(),
        receipt_state: z.enum(["recorded", "unapproved"]),
      }),
    )
    .max(50),
});
export async function listMarketingCampaignReceipts(limit = 20) {
  const bound = Math.min(50, Math.max(1, limit));
  const c = await supabaseAdmin
    .from("notification_campaigns")
    .select("id,title,status,scheduled_for,created_at")
    .eq("campaign_type", "marketing_email")
    .order("created_at", { ascending: false })
    .limit(bound);
  if (
    c.error ||
    !c.data ||
    c.data.length > bound ||
    new Set(c.data.map((x) => x.id)).size !== c.data.length
  )
    throw new Error("marketing_campaign_read_unavailable");
  const p = await readEmailPolicy();
  const rows = await readEmailApprovalRows(c.data.map((x) => x.id));
  return emailCampaignListSchema.parse({
    activation:
      process.env.ILWIR_OMNI_EMAIL_CAMPAIGNS_ENABLED === "1" && p
        ? ("enabled" as const)
        : ("disabled" as const),
    basis: "provider_acceptance_not_inbox_delivery" as const,
    campaigns: c.data.map((x) => {
      const r = rows.find((y) => y.campaign_id === x.id);
      return {
        id: x.id,
        title: x.title,
        status: x.status,
        scheduled_for: x.scheduled_for,
        created_at: x.created_at,
        approved_recipients: r?.approved_count ?? null,
        processed: r?.cursor_pos ?? null,
        provider_accepted: r?.accepted ?? null,
        skipped: r?.skipped ?? null,
        failed: r?.failed ?? null,
        ambiguous: r?.ambiguous ?? null,
        lease_pending: Boolean(r?.lease_until),
        inbox_delivered: null,
        receipt_state: r ? ("recorded" as const) : ("unapproved" as const),
      };
    }),
  });
}
export async function cancelMarketingCampaign(
  actorId: string,
  id: string,
  confirmToken?: string | null,
) {
  await (await import("@/lib/staff-guard.server")).assertAdmin(actorId);
  const r = await supabaseAdmin
    .from("notification_campaigns")
    .select("id,title,status,updated_at")
    .eq("id", id)
    .eq("campaign_type", "marketing_email")
    .maybeSingle();
  if (r.error || !r.data) throw new Error("marketing_campaign_not_found");
  if (!["queued", "sending"].includes(r.data.status))
    throw new Error("marketing_campaign_not_cancellable");
  // A changed approval, status or progress invalidates the token.
  const tool = "marketing_email_cancel",
    fingerprint = fingerprintConfirmState(r.data);
  if (!confirmToken)
    return {
      mode: "preview" as const,
      id,
      status: r.data.status,
      title: r.data.title,
      confirm_token: issueConfirmToken({ actorId, tool, target: id, fingerprint }),
    };
  const redeemed = await redeemConfirmTokens(supabaseAdmin as never, {
    actorId,
    tool,
    entries: [{ token: confirmToken, target: id, fingerprint }],
  });
  if (!redeemed.ok) throw new Error("campaign_confirmation_" + redeemed.code);
  const result = await promotionRpc("omni_cancel_marketing_email_campaign", {
    p_id: id,
    p_actor: actorId,
    p_version: r.data.updated_at,
  });
  if (result.error || !result.data) throw new Error("marketing_cancel_unavailable");
  const receipt = emailCancelReceiptSchema.parse(result.data);
  if (receipt.state !== "cancelled") throw new Error("marketing_cancel_not_committed");
  return { mode: "confirmed" as const, receipt };
}
