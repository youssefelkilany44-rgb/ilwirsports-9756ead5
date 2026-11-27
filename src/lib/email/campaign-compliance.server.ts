import {
  promotionRpc,
  readEmailPolicy,
  emailPreviewSchema,
  emailQueueReceiptSchema,
} from "./forward-promotion-db.server";
/**
 * Spec 028 T092 — Campaign compliance server guardrails:
 *  - Consented-only audience filtering (`marketing_email_consent.opted_in = true`)
 *  - Market quiet hours `22:00–08:00 MYT` deferral to `08:00 MYT`
 *  - Per-user frequency cap (`1/day` in `Asia/Kuala_Lumpur`)
 *  - Preview -> actor-bound 15-min single-use `confirm_token` -> send
 *  - Campaign logging to `notification_campaigns`
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { recordAdminAudit } from "@/lib/admin-audit.server";
import {
  AudienceSchema,
  resolveAudienceUserIds,
  type AudienceInput,
} from "@/lib/campaigns.functions";
import {
  MARKETING_HEADER_UNSUBSCRIBE,
  MARKETING_HEADER_UNSUBSCRIBE_POST,
  MARKETING_UNSUBSCRIBE_POST_VALUE,
} from "@/lib/email/marketing-consent";
import {
  fingerprintConfirmState,
  issueConfirmToken,
  verifyConfirmToken,
} from "@/lib/mcp/tools/_confirm-token";
import { checkNoPii } from "@/lib/notification-matrix";
import { isInQuietHours, QUIET_HOURS_TZ } from "@/lib/quiet-hours";
import type { Locale } from "@/lib/i18n";
import { normalizeMarketingLink } from "@/lib/email/campaign-link-policy";

const MARKET_OFFSET_MS = 8 * 60 * 60 * 1000;
const CONFIRM_TOOL = "marketing_email_campaign";
const CONFIRM_TARGET = "campaign:email_send";

export const CAMPAIGN_QUIET_START = "22:00:00";
export const CAMPAIGN_QUIET_END = "08:00:00";
export const CAMPAIGN_PER_USER_DAILY_CAP = 1;

export function mytDayStartIso(now: Date = new Date()): string {
  const shifted = new Date(now.getTime() + MARKET_OFFSET_MS);
  const startUtc = Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate());
  return new Date(startUtc - MARKET_OFFSET_MS).toISOString();
}

export function next0800MytIso(at: Date = new Date()): string {
  const shifted = new Date(at.getTime() + MARKET_OFFSET_MS);
  const hour = shifted.getUTCHours();
  const addDays = hour >= 22 ? 1 : 0;
  const targetShiftedUtc = Date.UTC(
    shifted.getUTCFullYear(),
    shifted.getUTCMonth(),
    shifted.getUTCDate() + addDays,
    8,
    0,
    0,
    0,
  );
  return new Date(targetShiftedUtc - MARKET_OFFSET_MS).toISOString();
}

export function resolveCampaignQuietHoursSchedule(
  requestedIso: string | null | undefined,
  now: Date = new Date(),
): { deferred: boolean; scheduledAt: string | null } {
  const target = requestedIso ? new Date(requestedIso) : now;
  if (!Number.isFinite(target.getTime())) {
    return { deferred: false, scheduledAt: requestedIso ?? null };
  }
  if (isInQuietHours(CAMPAIGN_QUIET_START, CAMPAIGN_QUIET_END, target, QUIET_HOURS_TZ)) {
    return { deferred: true, scheduledAt: next0800MytIso(target) };
  }
  return { deferred: false, scheduledAt: requestedIso ?? null };
}

export async function loadConsentedMarketingRecipients(audience: AudienceInput): Promise<{
  candidateIds: string[];
  consentedCount: number;
  cappedCount: number;
  otherSuppressed: number;
  eligibleIds: string[];
}> {
  if (!["all", "tokens", "sports", "tiers", "store_buyers"].includes(audience.type))
    throw new Error("email_audience_not_verified");
  const resolved = await resolveAudienceUserIds(audience);
  let candidateIds: string[];
  if (resolved === null) {
    const { data, error, count } = await supabaseAdmin
      .from("marketing_email_consent")
      .select("user_id, opted_in, opted_in_at, unsubscribed_at", { count: "exact" })
      .eq("opted_in", true)
      .is("unsubscribed_at", null)
      .order("user_id")
      .limit(501);
    if (error || count === null || count !== data?.length || count > 500)
      throw new Error("email_audience_incomplete_or_over_500");
    candidateIds = (data ?? []).map((r) => r.user_id);
  } else {
    candidateIds = Array.from(new Set(resolved));
  }

  if (candidateIds.length > 500) throw new Error("email_audience_over_500");
  const result = await promotionRpc("omni_marketing_email_preview", { p_users: candidateIds });
  if (result.error || !result.data) throw new Error("email_eligibility_unavailable");
  const r = emailPreviewSchema.parse(result.data);
  const counts = [r.consented_recipients, r.frequency_cap_suppressed, r.other_suppressed];
  if (
    !counts.every((n) => Number.isSafeInteger(n) && n >= 0) ||
    !Array.isArray(r.eligible_user_ids) ||
    r.eligible_user_ids.some((id) => !candidateIds.includes(id)) ||
    new Set(r.eligible_user_ids).size !== r.eligible_user_ids.length ||
    r.consented_recipients !==
      r.frequency_cap_suppressed + r.other_suppressed + r.eligible_user_ids.length ||
    r.consented_recipients > candidateIds.length
  )
    throw new Error("email_eligibility_invalid");
  return {
    candidateIds,
    consentedCount: r.consented_recipients,
    cappedCount: r.frequency_cap_suppressed,
    otherSuppressed: r.other_suppressed,
    eligibleIds: r.eligible_user_ids,
  };
}

// One signed preview binds the EXACT eligible account IDs, copy, locale and requested
// schedule. No recipient emails or raw IDs are returned to the merchant.
export async function runCompliantEmailCampaign(args: {
  actorId: string;
  title: string;
  body: string;
  url?: string | null;
  audience?: AudienceInput;
  scheduledAt?: string | null;
  confirmToken?: string | null;
  locale: Locale;
  now?: Date;
}) {
  await (await import("@/lib/staff-guard.server")).assertAdmin(args.actorId);
  if (
    !args.title.trim() ||
    args.title.length > 120 ||
    !args.body.trim() ||
    args.body.length > 1000 ||
    /[\r\n]/.test(args.title)
  )
    throw new Error("invalid_campaign_copy");
  const url = normalizeMarketingLink(args.url);
  const pii = checkNoPii({ title: args.title, body: args.body, url });
  if (!pii.ok) throw new Error("campaign_pii_rejected");
  const audience = AudienceSchema.parse(args.audience ?? { type: "all" });
  const now = args.now ?? new Date();
  const requested = args.scheduledAt ? new Date(args.scheduledAt) : null;
  if (
    requested &&
    (!Number.isFinite(requested.getTime()) ||
      requested.getTime() < now.getTime() ||
      requested.getTime() > now.getTime() + 90 * 86400000)
  )
    throw new Error("invalid_campaign_schedule");
  const schedule = resolveCampaignQuietHoursSchedule(args.scheduledAt, now);
  const { candidateIds, consentedCount, cappedCount, otherSuppressed, eligibleIds } =
    await loadConsentedMarketingRecipients(audience);
  const users = [...eligibleIds].sort();
  const fingerprint = fingerprintConfirmState({
    action: CONFIRM_TOOL,
    title: args.title,
    body: args.body,
    url,
    audience,
    locale: args.locale,
    requested: args.scheduledAt ?? null,
    deferred: schedule.deferred,
    scheduled: schedule.scheduledAt,
    candidate_users: [...candidateIds].sort(),
    consented_count: consentedCount,
    capped_count: cappedCount,
    other_suppressed: otherSuppressed,
    approved_users: users,
  });
  const policy = await readEmailPolicy();
  const active = process.env.ILWIR_OMNI_EMAIL_CAMPAIGNS_ENABLED === "1" && policy;
  if (!args.confirmToken) {
    return {
      mode: "preview" as const,
      requires_confirmation: true as const,
      confirm_token: issueConfirmToken({
        actorId: args.actorId,
        tool: CONFIRM_TOOL,
        target: CONFIRM_TARGET,
        fingerprint,
      }),
      preview: {
        title: args.title,
        body: args.body,
        url,
        audience_type: audience.type,
        locale: args.locale,
        consented_recipients: consentedCount,
        daily_cap_suppressed: cappedCount,
        other_suppressed: otherSuppressed,
        eligible_recipients: users.length,
        per_user_daily_cap: 1,
        cap_window: "rolling_24_hours",
        quiet_hours_deferred: schedule.deferred,
        scheduled_for: schedule.scheduledAt,
        activation: active ? "enabled" : "disabled",
        headers: {
          [MARKETING_HEADER_UNSUBSCRIBE]:
            "<https://ilwirsports.app/api/public/marketing-unsubscribe?t=...>",
          [MARKETING_HEADER_UNSUBSCRIBE_POST]: MARKETING_UNSUBSCRIBE_POST_VALUE,
        },
      },
    };
  }
  if (!active) throw new Error("email_campaign_activation_disabled");
  if (!users.length) throw new Error("no_eligible_recipients");
  const redeemed = verifyConfirmToken({
    actorId: args.actorId,
    tool: CONFIRM_TOOL,
    token: args.confirmToken,
    target: CONFIRM_TARGET,
    fingerprint,
  });
  if (!redeemed.ok) throw new Error("campaign_confirmation_" + redeemed.code);
  const due = schedule.scheduledAt ?? now.toISOString();
  const created = await promotionRpc("omni_create_marketing_email_campaign", {
    p_actor: args.actorId,
    p_title: args.title,
    p_body: args.body,
    p_link: url,
    p_audience: audience,
    p_locale: args.locale,
    p_users: users,
    p_due: due,
    p_nonce: redeemed.nonce,
    p_fingerprint: fingerprint,
    p_candidates: [...candidateIds].sort(),
  });
  if (created.error || !created.data) throw new Error("email_campaign_queue_unavailable");
  const receipt = emailQueueReceiptSchema.parse(created.data);
  if (receipt.approved_recipients !== users.length)
    throw new Error("email_campaign_receipt_invalid");
  // Commit receipt is authoritative; audit failure does not pretend queue failed.
  let audit_failed = false;
  try {
    if (!receipt.replayed)
      await recordAdminAudit({
        actorId: args.actorId,
        action: "campaign.email_queued",
        resourceType: "notification_campaign",
        resourceId: receipt.campaign_id,
        metadata: {
          approved_recipients: receipt.approved_recipients,
          scheduled_for: receipt.scheduled_for,
        },
      });
  } catch {
    audit_failed = true;
  }
  return {
    mode: "confirmed" as const,
    ...receipt,
    quiet_hours_deferred: schedule.deferred,
    sent: 0,
    skipped: cappedCount,
    audit_failed,
  };
}
