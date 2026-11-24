import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { runCompliantEmailCampaign } from "@/lib/email/campaign-compliance.server";
import {
  engagementActionInput,
  engagementRewardRead,
  type EngagementActionInput,
} from "@/lib/admin-user-engagement-action-contract";

/**
 * Called only after the engagement server function verifies admin authority.
 * No reward issuance and no notification-table substitute for provider work.
 */
export async function runEngagementAction(actorId: string, raw: EngagementActionInput) {
  const input = engagementActionInput.parse(raw);
  if (!actorId) throw new Error("Forbidden");

  if (input.channel === "push") {
    return {
      state: "review_required" as const,
      channel: "push" as const,
      recipient_id: input.userId,
      audience: { type: "tokens" as const, user_ids: [input.userId] },
      destination: "/admin/notifications/campaigns",
      message: "Review this exact recipient in the campaign center before approving a push campaign.",
    };
  }

  if (input.channel === "discount") {
    // The only grant issuer is the committed free-claim transaction in commerce.
    // No arbitrary percent, synthetic code, free-order conversion or backfill.
    const result = await supabaseAdmin.rpc("commerce_free_reward_quote_v1" as never, {
      p_user: input.userId, p_lines: null, p_currency: null,
    } as never);
    const parsed = engagementRewardRead.safeParse(result.data);
    if (result.error || !parsed.success) {
      return { state: "unavailable" as const, channel: "discount" as const, reason: "reward_authority_unavailable" as const };
    }
    return { state: "reward_receipt" as const, channel: "discount" as const, reward: parsed.data };
  }

  const result = await runCompliantEmailCampaign({
    actorId,
    title: input.title!,
    body: input.body!,
    url: "/store",
    audience: { type: "tokens", user_ids: [input.userId] },
    locale: input.locale ?? "en",
    confirmToken: input.confirmToken ?? null,
  });
  if (result.mode === "preview") {
    return { state: "email_preview" as const, channel: "email" as const, confirm_token: result.confirm_token, preview: result.preview };
  }
  return {
    state: "email_queued" as const,
    channel: "email" as const,
    campaign_id: result.campaign_id,
    status: result.status,
    approved_recipients: result.approved_recipients,
    scheduled_for: result.scheduled_for,
    audit_failed: result.audit_failed,
    provider_accepted: 0,
    inbox_delivered: null,
  };
}
