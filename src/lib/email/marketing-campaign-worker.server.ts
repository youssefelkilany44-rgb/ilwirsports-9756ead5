import { promotionRpc, emailSettleReceiptSchema } from "./forward-promotion-db.server";
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { marketingTransport } from "@/lib/email/marketing-transport.server";
import {
  marketingFooter,
  marketingLabel,
  MARKETING_PURPOSE,
  type MarketingTransport,
} from "@/lib/email/marketing-send";
import {
  marketingMailHeaders,
  signUnsubscribeToken,
  unsubscribeUrlFor,
} from "@/lib/email/marketing-consent";
import { normalizeMarketingLink, escapeCampaignHtml } from "@/lib/email/campaign-link-policy";
import { DOMAIN_DICTIONARIES } from "@/lib/i18n-domain-resources";
import { checkNoPii } from "@/lib/notification-matrix";

const payloadSchema = z
  .object({
    title: z
      .string()
      .min(1)
      .max(120)
      .refine((x) => !/[\r\n]/.test(x)),
    body: z.string().min(1).max(1000),
    link: z.string().nullable(),
    locale: z.enum(["en", "ms", "ar", "id", "tr", "ur", "fr"]),
  })
  .passthrough();
const leaseSchema = z.object({
  state: z.literal("ready"),
  campaign_id: z.string().uuid(),
  user_id: z.string().uuid(),
  lease_token: z.string().uuid(),
  payload: payloadSchema,
});
type Outcome = "accepted" | "suppressed" | "skipped" | "failed" | "ambiguous";
export type CampaignWorkerDeps = {
  claim(id: string): Promise<unknown>;
  verifiedEmail(userId: string): Promise<string | null>;
  begin(id: string, token: string, userId: string, email: string): Promise<boolean>;
  settle(
    id: string,
    token: string,
    userId: string,
    outcome: Outcome,
    providerId: string | null,
  ): Promise<void>;
  transport: MarketingTransport;
  secret: string | undefined;
};
export function buildCampaignMessage(
  payload: z.infer<typeof payloadSchema>,
  unsubscribeUrl: string,
) {
  const link = normalizeMarketingLink(payload.link);
  if (!checkNoPii({ title: payload.title, body: payload.body, url: link }).ok)
    throw new Error("campaign_pii_rejected");
  const d = DOMAIN_DICTIONARIES[payload.locale] as Record<string, string>;
  const en = DOMAIN_DICTIONARIES.en as Record<string, string>;
  const footer = marketingFooter({
    labels: {
      why: d["marketing.footer.why"] ?? en["marketing.footer.why"],
      unsubscribe: d["marketing.footer.unsubscribe"] ?? en["marketing.footer.unsubscribe"],
    },
    unsubscribeUrl,
  });
  return {
    subject: payload.title,
    html: `<div style="font-family:system-ui,sans-serif;max-width:560px;margin:auto;padding:24px"><h1>${escapeCampaignHtml(payload.title)}</h1><p style="white-space:pre-wrap">${escapeCampaignHtml(payload.body)}</p>${link ? `<p><a href="${escapeCampaignHtml(link)}">View details</a></p>` : ""}${footer.html}</div>`,
    text: `${payload.title}\n\n${payload.body}${link ? "\n\n" + link : ""}\n\n${footer.text}`,
  };
}
// Exactly one claimed recipient per invocation. No automatic retry of an
// ambiguous network result, no recipient addresses in returned receipts.
export async function processMarketingCampaignRecipient(id: string, deps: CampaignWorkerDeps) {
  const raw = await deps.claim(id);
  const lease = leaseSchema.safeParse(raw);
  if (!lease.success) {
    const state = z
      .object({
        state: z.enum([
          "idle",
          "busy",
          "disabled",
          "quiet_hours",
          "unapproved",
          "changed",
          "done",
          "skipped",
          "cancelled",
          "approver_revoked",
        ]),
      })
      .safeParse(raw);
    if (!state.success) throw new Error("invalid_campaign_claim");
    return { state: state.data.state };
  }
  const r = lease.data;
  if (r.campaign_id !== id) throw new Error("campaign_claim_mismatch");
  let outcome: Outcome = "failed",
    providerId: string | null = null,
    started = false;
  try {
    const email = await deps.verifiedEmail(r.user_id);
    if (!email) outcome = "skipped";
    else {
      const token = await signUnsubscribeToken({
        userId: r.user_id,
        secret: deps.secret,
        nowMs: Date.now(),
      });
      const unsubscribeUrl = unsubscribeUrlFor("https://ilwirsports.app", token);
      const message = buildCampaignMessage(r.payload, unsubscribeUrl);
      const headers = marketingMailHeaders(unsubscribeUrl);
      // No provider call before the single-use fresh consent/address fence.
      if (!(await deps.begin(id, r.lease_token, r.user_id, email))) outcome = "skipped";
      else {
        started = true;
        const sent = await deps.transport.send({
          ...message,
          to: email,
          purpose: MARKETING_PURPOSE,
          label: marketingLabel(id),
          unsubscribeToken: token,
          headers,
          idempotencyKey: `marketing:${id}:${r.user_id}`,
        });
        if (
          sent.sent &&
          typeof sent.messageId === "string" &&
          sent.messageId.length > 0 &&
          sent.messageId.length <= 240
        ) {
          outcome = "accepted";
          providerId = sent.messageId;
        } else outcome = sent.sent ? "ambiguous" : "suppressed";
      }
    }
  } catch {
    outcome = started ? "ambiguous" : "failed";
  }
  // Receipt failure is an unresolved lease, never a reported delivery or retry.
  await deps.settle(id, r.lease_token, r.user_id, outcome, providerId);
  return { state: outcome, provider_accepted: outcome === "accepted", inbox_delivered: null };
}
export async function dispatchMarketingCampaign(id: string) {
  if (process.env.ILWIR_OMNI_EMAIL_CAMPAIGNS_ENABLED !== "1") return { state: "disabled" };
  // Missing credentials do not consume recipients or budget.
  if (
    !process.env.LOVABLE_API_KEY ||
    !process.env.SIGNED_ACTION_SECRET ||
    process.env.SIGNED_ACTION_SECRET.length < 32
  )
    return { state: "provider_unavailable" };
  return processMarketingCampaignRecipient(id, {
    secret: process.env.SIGNED_ACTION_SECRET,
    transport: marketingTransport,
    async claim(campaignId) {
      const r = await promotionRpc("omni_marketing_email_claim_next", { p_id: campaignId });
      if (r.error || !r.data) throw new Error("marketing_claim_unavailable");
      return r.data;
    },
    async verifiedEmail(userId) {
      const r = await supabaseAdmin.auth.admin.getUserById(userId);
      if (r.error) throw new Error("marketing_address_unavailable");
      return r.data.user?.email_confirmed_at ? (r.data.user.email ?? null) : null;
    },
    async begin(campaignId, token, userId, email) {
      const r = await promotionRpc("omni_marketing_email_validate_lease", {
        p_id: campaignId,
        p_token: token,
        p_user: userId,
        p_email: email,
      });
      if (r.error) throw new Error("marketing_start_unavailable");
      return r.data === true;
    },
    async settle(campaignId, token, userId, outcome, providerId) {
      const r = await promotionRpc("omni_marketing_email_settle", {
        p_id: campaignId,
        p_token: token,
        p_user: userId,
        p_outcome: outcome,
        p_provider_id: providerId,
      });
      if (r.error) throw new Error("marketing_receipt_unavailable");
      const receipt = emailSettleReceiptSchema.parse(r.data);
      if (receipt.provider_accepted !== (outcome === "accepted"))
        throw new Error("marketing_receipt_mismatch");
    },
  });
}
