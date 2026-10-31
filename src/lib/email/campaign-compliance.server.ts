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
import { AudienceSchema, resolveAudienceUserIds, type AudienceInput } from "@/lib/campaigns.functions";
import {
  MARKETING_HEADER_UNSUBSCRIBE,
  MARKETING_HEADER_UNSUBSCRIBE_POST,
  MARKETING_UNSUBSCRIBE_POST_VALUE,
  selectMarketingAudience,
  signUnsubscribeToken,
  unsubscribeUrlFor,
  type MarketingConsentRow,
} from "@/lib/email/marketing-consent";
import {
  deliverMarketingEmail,
  marketingFooter,
  type MarketingLedger,
  type MarketingTransport,
} from "@/lib/email/marketing-send";
import {
  fingerprintConfirmState,
  issueConfirmToken,
  redeemConfirmTokens,
} from "@/lib/mcp/tools/_confirm-token";
import { checkNoPii } from "@/lib/notification-matrix";
import { isInQuietHours, QUIET_HOURS_TZ } from "@/lib/quiet-hours";
import type { Json } from "@/integrations/supabase/types";

const MARKET_OFFSET_MS = 8 * 60 * 60 * 1000;
const CHUNK_SIZE = 200;
const CONFIRM_TOOL = "marketing_email_campaign";
const CONFIRM_TARGET = "campaign:email_send";

export const CAMPAIGN_QUIET_START = "22:00:00";
export const CAMPAIGN_QUIET_END = "08:00:00";
export const CAMPAIGN_PER_USER_DAILY_CAP = 1;

export function mytDayStartIso(now: Date = new Date()): string {
  const shifted = new Date(now.getTime() + MARKET_OFFSET_MS);
  const startUtc = Date.UTC(
    shifted.getUTCFullYear(),
    shifted.getUTCMonth(),
    shifted.getUTCDate(),
  );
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

export async function loadConsentedMarketingRecipients(
  audience: AudienceInput,
  now: Date = new Date(),
): Promise<{
  consentedMap: Map<string, MarketingConsentRow>;
  consentedIds: string[];
  dailyCapSuppressedIds: string[];
  eligibleIds: string[];
}> {
  const resolved = await resolveAudienceUserIds(audience);
  let candidateIds: string[];
  if (resolved === null) {
    const { data, error } = await supabaseAdmin
      .from("marketing_email_consent")
      .select("user_id, opted_in, opted_in_at, unsubscribed_at")
      .eq("opted_in", true)
      .is("unsubscribed_at", null)
      .limit(50_000);
    if (error) throw new Error("[consent_lookup_failed] Could not read marketing_email_consent.");
    candidateIds = (data ?? []).map((r) => r.user_id);
  } else {
    candidateIds = Array.from(new Set(resolved));
  }

  const consentedMap = new Map<string, MarketingConsentRow>();
  for (let i = 0; i < candidateIds.length; i += CHUNK_SIZE) {
    const slice = candidateIds.slice(i, i + CHUNK_SIZE);
    const { data, error } = await supabaseAdmin
      .from("marketing_email_consent")
      .select("user_id, opted_in, opted_in_at, unsubscribed_at")
      .in("user_id", slice);
    if (error) throw new Error("[consent_lookup_failed] Could not verify recipient opt-in records.");
    for (const row of (data ?? []) as MarketingConsentRow[]) {
      consentedMap.set(row.user_id, row);
    }
  }

  const consentedIds = selectMarketingAudience(candidateIds, consentedMap);
  if (consentedIds.length === 0) {
    return { consentedMap, consentedIds: [], dailyCapSuppressedIds: [], eligibleIds: [] };
  }

  const dayStart = mytDayStartIso(now);
  const cappedToday = new Set<string>();
  for (let i = 0; i < consentedIds.length; i += CHUNK_SIZE) {
    const slice = consentedIds.slice(i, i + CHUNK_SIZE);
    const [emailCapRes, pushCapRes] = await Promise.all([
      supabaseAdmin
        .from("marketing_email_deliveries")
        .select("user_id")
        .in("user_id", slice)
        .in("status", ["sent", "queued"])
        .gte("created_at", dayStart),
      supabaseAdmin
        .from("notification_history")
        .select("user_id")
        .in("user_id", slice)
        .eq("category", "promos")
        .gte("created_at", dayStart),
    ]);
    for (const r of emailCapRes.data ?? []) {
      if (r.user_id) cappedToday.add(r.user_id);
    }
    for (const r of pushCapRes.data ?? []) {
      if (r.user_id) cappedToday.add(r.user_id);
    }
  }

  const dailyCapSuppressedIds: string[] = [];
  const eligibleIds: string[] = [];
  for (const id of consentedIds) {
    if (cappedToday.has(id)) dailyCapSuppressedIds.push(id);
    else eligibleIds.push(id);
  }

  return { consentedMap, consentedIds, dailyCapSuppressedIds, eligibleIds };
}

export async function runCompliantEmailCampaign(args: {
  actorId: string;
  title: string;
  body: string;
  url?: string | null;
  audience?: AudienceInput;
  scheduledAt?: string | null;
  confirmToken?: string | null;
  origin: string;
  whyLabel: string;
  unsubscribeLabel: string;
  ledger: MarketingLedger;
  transport: MarketingTransport;
  now?: Date;
}) {
  const pii = checkNoPii({ title: args.title, body: args.body, url: args.url ?? null });
  if (!pii.ok) {
    throw new Error(`[pii_check_failed] Campaign rejected (${pii.reason} in ${pii.field}) — remove PII before previewing.`);
  }
  if (!/^https:\/\//i.test(args.origin)) {
    throw new Error("[invalid_origin] Marketing campaigns require an https PUBLIC_APP_ORIGIN — configure PUBLIC_APP_ORIGIN.");
  }

  const audience = AudienceSchema.parse(args.audience ?? { type: "all" });
  const now = args.now ?? new Date();

  const fingerprint = fingerprintConfirmState({
    action: "marketing_email_campaign",
    title: args.title,
    body: args.body,
    url: args.url ?? null,
    audience,
    scheduled_at: args.scheduledAt ?? null,
  });

  const { consentedMap, consentedIds, dailyCapSuppressedIds, eligibleIds } =
    await loadConsentedMarketingRecipients(audience, now);
  const schedule = resolveCampaignQuietHoursSchedule(args.scheduledAt ?? null, now);

  if (!args.confirmToken) {
    const confirm_token = issueConfirmToken({
      actorId: args.actorId,
      tool: CONFIRM_TOOL,
      target: CONFIRM_TARGET,
      fingerprint,
    });
    return {
      mode: "preview" as const,
      requires_confirmation: true as const,
      confirm_token,
      preview: {
        title: args.title,
        body: args.body,
        url: args.url ?? null,
        audience,
        consented_recipients: consentedIds.length,
        daily_cap_suppressed: dailyCapSuppressedIds.length,
        eligible_recipients: eligibleIds.length,
        per_user_daily_cap: CAMPAIGN_PER_USER_DAILY_CAP,
        quiet_hours_deferred: schedule.deferred,
        scheduled_for: schedule.scheduledAt,
        headers: {
          [MARKETING_HEADER_UNSUBSCRIBE]: `<${args.origin}/api/public/marketing-unsubscribe?t=...>`,
          [MARKETING_HEADER_UNSUBSCRIBE_POST]: MARKETING_UNSUBSCRIBE_POST_VALUE,
        },
      },
    };
  }

  const redeemed = await redeemConfirmTokens(supabaseAdmin as never, {
    actorId: args.actorId,
    tool: CONFIRM_TOOL,
    entries: [{ token: args.confirmToken, target: CONFIRM_TARGET, fingerprint }],
  });
  if (!redeemed.ok) {
    throw new Error(`[${redeemed.code}] Campaign confirmation invalid or expired — request a fresh preview.`);
  }

  const isDeferred = schedule.deferred || Boolean(args.scheduledAt);
  const { data: campaignRow, error: campErr } = await supabaseAdmin
    .from("notification_campaigns")
    .insert({
      title: args.title,
      body: args.body,
      link: args.url ?? null,
      category: "promos",
      audience: audience as Json,
      status: isDeferred ? "queued" : "sending",
      scheduled_for: schedule.scheduledAt,
      started_at: isDeferred ? null : now.toISOString(),
      recipient_count: eligibleIds.length,
      skipped_count: dailyCapSuppressedIds.length,
      created_by: args.actorId,
    })
    .select("id, status, scheduled_for")
    .single();
  if (campErr || !campaignRow) {
    throw new Error(`[campaign_log_failed] Could not record notification_campaigns row: ${campErr?.message ?? "unknown"}.`);
  }

  if (isDeferred) {
    await recordAdminAudit({
      actorId: args.actorId,
      action: "campaign.email_scheduled",
      resourceType: "notification_campaign",
      resourceId: campaignRow.id,
      metadata: {
        quiet_hours_deferred: schedule.deferred,
        scheduled_for: schedule.scheduledAt,
        eligible_recipients: eligibleIds.length,
      },
    });
    return {
      mode: "confirmed" as const,
      status: "queued" as const,
      quiet_hours_deferred: schedule.deferred,
      scheduled_for: schedule.scheduledAt,
      campaign_id: campaignRow.id,
      sent: 0,
      skipped: dailyCapSuppressedIds.length,
    };
  }

  let sent = 0;
  let skipped = dailyCapSuppressedIds.length;

  for (const userId of eligibleIds) {
    const { data: authData } = await supabaseAdmin.auth.admin.getUserById(userId);
    const email = authData?.user?.email?.trim();
    if (!email) {
      skipped += 1;
      continue;
    }

    const unsubscribeToken = await signUnsubscribeToken({
      userId,
      secret: process.env.SIGNED_ACTION_SECRET,
      nowMs: now.getTime(),
    });
    const unsubscribeUrl = unsubscribeUrlFor(args.origin, unsubscribeToken);
    const footer = marketingFooter({
      labels: { why: args.whyLabel, unsubscribe: args.unsubscribeLabel },
      unsubscribeUrl,
    });
    const ctaHtml = args.url
      ? `<p style="margin:16px 0 0"><a href="${args.url.startsWith("/") ? `${args.origin}${args.url}` : args.url}" style="color:#047857;font-weight:600">View details</a></p>`
      : "";
    const ctaText = args.url
      ? `\n\n${args.url.startsWith("/") ? `${args.origin}${args.url}` : args.url}`
      : "";

    const html = [
      `<div style="font-family:system-ui,-apple-system,sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#18181b">`,
      `<h1 style="font-size:20px;margin:0 0 12px">${args.title.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c)}</h1>`,
      `<p style="font-size:14px;line-height:1.6;margin:0">${args.body.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c)}</p>`,
      ctaHtml,
      footer.html,
      `</div>`,
    ].join("");
    const text = `${args.title}\n\n${args.body}${ctaText}\n\n${footer.text}`;

    const outcome = await deliverMarketingEmail({
      campaignId: campaignRow.id,
      userId,
      recipientEmail: email,
      subject: args.title,
      html,
      text,
      unsubscribeToken,
      unsubscribeUrl,
      consent: consentedMap.get(userId) ?? null,
      ledger: args.ledger,
      transport: args.transport,
    });
    if (outcome.sent) sent += 1;
    else skipped += 1;
  }

  await supabaseAdmin
    .from("notification_campaigns")
    .update({
      status: "sent",
      sent_count: sent,
      skipped_count: skipped,
      finished_at: new Date().toISOString(),
    })
    .eq("id", campaignRow.id);

  await recordAdminAudit({
    actorId: args.actorId,
    action: "campaign.email_sent",
    resourceType: "notification_campaign",
    resourceId: campaignRow.id,
    metadata: { sent, skipped },
  });

  return {
    mode: "confirmed" as const,
    status: "sent" as const,
    quiet_hours_deferred: false,
    scheduled_for: null,
    campaign_id: campaignRow.id,
    sent,
    skipped,
  };
}
