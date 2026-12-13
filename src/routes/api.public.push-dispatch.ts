import { createFileRoute } from "@tanstack/react-router";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { requireCronAuth } from "@/lib/cron-auth.server";
import {
  resolveAudienceUserIds,
  isTopicAudience,
  AudienceSchema,
  type AudienceInput,
} from "@/lib/campaigns.functions";
import {
  evaluatePushCampaignRecipient,
  isPromotionalPushCategory,
  type PushCampaignPreferences,
} from "@/lib/campaign-delivery-policy";
import { reservePromoDeliverySlots } from "@/lib/promo-reservations.server";
type FcmModule = typeof import("@/lib/fcm.server");
let _fcm: FcmModule | null = null;
async function fcm(): Promise<FcmModule> {
  if (!_fcm) _fcm = await import("@/lib/fcm.server");
  return _fcm;
}

/**
 * Cron-callable endpoint that drains queued/scheduled push_campaigns and
 * dispatches them via Firebase Cloud Messaging.
 *
 * Per-user filtering honors category opt-outs, minimal mode, and quiet hours.
 * Each successful delivery is recorded in `notification_history` for the
 * user's notifications feed.
 */
export const Route = createFileRoute("/api/public/push-dispatch")({
  server: { handlers: { POST: guarded, GET: guarded } },
});

/**
 * Require the dedicated cron secret (Bearer token). The previous
 * implementation accepted the Supabase publishable anon key as `apikey`,
 * but that value is shipped to every browser and provides no real
 * authentication. pg_cron sends `Authorization: Bearer <cron_secret>`.
 */
async function guarded({ request }: { request: Request }) {
  const gate = await requireCronAuth(request);
  if (gate) return gate;
  const campaignId = new URL(request.url).searchParams.get("campaign_id");
  if (campaignId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(campaignId)) {
    return Response.json({ ok: false, error: "invalid_campaign_id" }, { status: 400 });
  }
  return handler(campaignId);
}

// NOTE: The old local resolveAudienceUserIds + AudienceShape have been removed.
// The canonical resolver lives in campaigns.functions.ts and is shared by
// campaign creation, preview, dispatch-now, and this cron dispatcher.
// Unknown/unsupported audience types now FAIL CLOSED (empty recipient list)
// instead of falling through to `return null` which meant "send to everyone".

async function handler(campaignId: string | null = null) {
  // A targeted admin send must not drain unrelated transactional email
  // outboxes. Scheduled cron calls omit campaign_id and continue draining both.
  let deliveryFailure: string | null = null;
  if (!campaignId) {
    // Both transactional lanes drain even when the other one fails. Their
    // email jobs do not depend on FCM credentials or device tokens.
    const { dispatchSupportDeliveries } = await import("@/lib/support-delivery.server");
    const { dispatchStorePaidDeliveries } = await import("@/lib/store-paid-delivery.server");
    const { reportServerError } = await import("@/lib/error-reporter.server");
    const report = (lane: string, e: unknown) => reportServerError({
      source: "push-dispatch",
      message: `${lane}_dispatch_failed: ${e instanceof Error ? e.message : String(e)}`,
      stack: e instanceof Error ? e.stack : null,
      route: "/api/public/push-dispatch",
      context: { lane },
    });
    let supportFailed = false;
    let storeFailed = false;
    try {
      await dispatchSupportDeliveries();
    } catch (e) {
      supportFailed = true;
      await report("support_delivery", e);
    }
    try {
      await dispatchStorePaidDeliveries();
    } catch (e) {
      storeFailed = true;
      await report("store_paid_delivery", e);
    }
    deliveryFailure = supportFailed && storeFailed
      ? "transactional_dispatch_unavailable"
      : supportFailed ? "support_dispatch_unavailable"
        : storeFailed ? "store_paid_dispatch_unavailable" : null;
  }
  const { sendFcmMessage, fcmConfigStatus } = await fcm();
  const status = fcmConfigStatus();
  if (!status.serviceAccount || !status.projectId) {
    return Response.json({ ok: false, reason: deliveryFailure ?? "fcm_not_configured", status },
      { status: deliveryFailure ? 503 : 200 });
  }

  const nowIso = new Date().toISOString();
  let dueQuery = supabaseAdmin
    .from("push_campaigns")
    .select("id,title,body,url,icon_url,image_url,audience,scheduled_at,status,category,deep_link_target")
    .in("status", ["queued", "scheduled"])
    .or(`scheduled_at.is.null,scheduled_at.lte.${nowIso}`);
  if (campaignId) dueQuery = dueQuery.eq("id", campaignId);
  const { data: due, error: dueErr } = await dueQuery
    .order("created_at", { ascending: true })
    .limit(campaignId ? 1 : 5);

  if (dueErr) return Response.json({ ok: false, error: dueErr.message }, { status: 500 });
  if (!due || due.length === 0) return Response.json({ ok: !deliveryFailure, dispatched: 0,
    ...(deliveryFailure ? { reason: deliveryFailure } : {}) }, { status: deliveryFailure ? 503 : 200 });

  const results: Array<{ id: string; sent: number; failed: number; skipped: number }> = [];

  for (const campaign of due) {
    const claim = await supabaseAdmin
      .from("push_campaigns")
      .update({ status: "sending", sent_at: new Date().toISOString() } as never)
      .eq("id", campaign.id)
      .in("status", ["queued", "scheduled"])
      .select("id")
      .maybeSingle();
    if (claim.error || !claim.data) continue;

    const requestedCategory = (campaign as { category?: string | null }).category ?? null;
    const deepLink = (campaign as { deep_link_target?: unknown }).deep_link_target;
    const target = deepLink && typeof deepLink === "object"
      ? deepLink as { type?: unknown; id?: unknown }
      : null;
    const hasStoreDeepLink = target?.type === "store";
    // A store target is promotional even if persisted campaign data labels it
    // general. Use the store category so recipient policy and history agree.
    const category = hasStoreDeepLink && !isPromotionalPushCategory(requestedCategory)
      ? "store"
      : requestedCategory;
    const promoCampaign = hasStoreDeepLink || isPromotionalPushCategory(requestedCategory);
    const rawAudience = campaign.audience as unknown;

    // Canonical runtime parser: the DB JSON is untrusted. A missing, null,
    // malformed, or unknown audience shape MUST send to ZERO users. Only an
    // explicitly persisted + validated { type: "all" } or { type: "members" }
    // produces the all-users sentinel. The previous `audience ?? { type: "all" }`
    // converted a missing audience into a broadcast — the exact fail-open this
    // gate exists to prevent.
    let audience: AudienceInput | null = null;
    if (rawAudience != null) {
      const parsed = AudienceSchema.safeParse(rawAudience);
      audience = parsed.success ? parsed.data : null;
    }

    // === Topic broadcast — one FCM call, no per-user filtering possible ===
    if (audience && isTopicAudience(audience)) {
      if (promoCampaign) {
        await supabaseAdmin
          .from("push_campaigns")
          .update({
            status: "failed",
            sent_count: 0,
            failed_count: 1,
            delivered_count: 0,
            error: "promo_topic_audience_unsupported",
          } as never)
          .eq("id", campaign.id);
        return Response.json(
          {
            ok: false,
            reason: "promo_topic_audience_unsupported",
            campaign_id: campaign.id,
            message: "Promotional delivery requires per-recipient consent and cap checks.",
          },
          { status: 503 },
        );
      }
      const topicAud = audience as { type: "topic"; topic: string };
      const r = await sendFcmMessage({
        topic: topicAud.topic,
        title: campaign.title,
        body: campaign.body,
        url: campaign.url,
        imageUrl: (campaign as { image_url?: string | null }).image_url ?? null,
        iconUrl: campaign.icon_url,
        campaignId: campaign.id,
        category,
      });
      await supabaseAdmin
        .from("push_campaigns")
        .update({
          status: r.ok ? "sent" : "failed",
          sent_count: r.ok ? 1 : 0,
          failed_count: r.ok ? 0 : 1,
          delivered_count: r.ok ? 1 : 0,
          error: r.ok ? null : (r.error?.slice(0, 400) ?? "topic_send_failed"),
        } as never)
        .eq("id", campaign.id);
      results.push({ id: campaign.id, sent: r.ok ? 1 : 0, failed: r.ok ? 0 : 1, skipped: 0 });
      continue;
    }

    // === Token-based audience ===
    // Uses the CANONICAL resolver from campaigns.functions.ts — the same one
    // that campaign creation, audience preview, and dispatch-now use.
    // FAIL CLOSED: a null/malformed/unknown audience sends to ZERO users.
    // Only explicit type=all / type=members produce the null (= all tokens)
    // sentinel inside resolveAudienceUserIds.
    let userIds: string[] | null;
    if (!audience) {
      userIds = [];
    } else {
      try {
        userIds = await resolveAudienceUserIds(audience);
      } catch {
        // FAIL CLOSED: an unresolvable audience sends to nobody, never broadcasts.
        userIds = [];
      }
    }

    // Load per-user prefs and tokens.
    let recipientData: Awaited<ReturnType<typeof loadTokensAndPrefs>>;
    try {
      recipientData = await loadTokensAndPrefs(userIds);
    } catch {
      // No recipient can be sent safely when opt-out/quiet-hour preferences
      // could not be loaded. Requeue without sending anyone, then let the cron
      // retry after a short delay.
      const retryAt = new Date(Date.now() + 5 * 60_000).toISOString();
      const retry = await supabaseAdmin
        .from("push_campaigns")
        .update({
          status: "scheduled",
          scheduled_at: retryAt,
          sent_at: null,
          error: "recipient_preferences_unavailable",
        } as never)
        .eq("id", campaign.id)
        .eq("status", "sending");
      deliveryFailure ??= retry.error
        ? "campaign_recipient_retry_unavailable"
        : "campaign_recipient_preferences_unavailable";
      continue;
    }
    const { tokens, prefsByUser } = recipientData;

    // Filter by category, minimal mode, and each recipient's local quiet hours.
    const policyNow = new Date();
    const policyEligibleTokens = tokens.filter((row) => {
      return evaluatePushCampaignRecipient(
        prefsByUser.get(row.user_id),
        category,
        policyNow,
      ).allowed;
    });

    let eligibleTokens = policyEligibleTokens;
    let promoEventKey: string | null = null;
    if (promoCampaign) {
      promoEventKey = hasStoreDeepLink && typeof target?.id === "string" && target.id.trim().length > 0
        ? `store_launch:${target.id}`
        : `campaign:${campaign.id}`;
      const candidateIds = Array.from(new Set(policyEligibleTokens.map((row) => row.user_id)));
      if (candidateIds.length > 0) {
        try {
          const reservations = await reservePromoDeliverySlots({
            p_user_ids: candidateIds,
            p_event_key: promoEventKey,
            p_source: "campaign_dispatch",
            p_campaign_id: campaign.id,
            p_require_store_drops: hasStoreDeepLink || category === "store" || category === "drops",
          });
          const reservedIds = new Set(
            reservations
              .filter((row) => row.allowed === true && row.reason === "reserved")
              .map((row) => row.user_id)
              .filter((id): id is string => typeof id === "string"),
          );
          eligibleTokens = policyEligibleTokens.filter((row) => reservedIds.has(row.user_id));
        } catch {
          const update = await supabaseAdmin
            .from("push_campaigns")
            .update({
              status: "failed",
              sent_count: 0,
              failed_count: 1,
              delivered_count: 0,
              error: "promo_reservation_unavailable",
            } as never)
            .eq("id", campaign.id);
          return Response.json(
            {
              ok: false,
              reason: update.error ? "promo_reservation_and_status_update_unavailable" : "promo_reservation_unavailable",
              campaign_id: campaign.id,
              message: "No promotional messages were sent. Reconcile the campaign status before retrying.",
            },
            { status: 503 },
          );
        }
      }
    }

    const skipped = tokens.length - eligibleTokens.length;
    let sent = 0;
    let failed = 0;
    const dropTokens: string[] = [];
    const historyRows: Array<Record<string, unknown>> = [];

    // Insert exactly one click-tracking/history row per recipient, regardless
    // of device-token count. Complete every insert batch before sending any
    // device payload so an insert error can never be followed by an FCM send.
    const eligibleUserIds = Array.from(new Set(eligibleTokens.map((row) => row.user_id)));
    const idByUser = new Map<string, string>();
    const historyBatchSize = 200;
    for (let i = 0; i < eligibleUserIds.length; i += historyBatchSize) {
      const userSlice = eligibleUserIds.slice(i, i + historyBatchSize);
      const inserts = userSlice.map((user_id) => ({
        user_id,
        campaign_id: campaign.id,
        title: campaign.title,
        body: campaign.body,
        url: campaign.url,
        image_url: (campaign as { image_url?: string | null }).image_url ?? null,
        icon_url: campaign.icon_url,
        category,
        status: "delivered",
        ...(promoEventKey ? { dedupe_key: promoEventKey } : {}),
      }));
      const { data: inserted, error: historyError } = await supabaseAdmin
        .from("notification_history")
        .insert(inserts as never)
        .select("id,user_id");
      const rows = (inserted ?? []) as Array<{ id: string; user_id: string }>;
      if (historyError || rows.length !== userSlice.length || rows.some((row) => !row.id || !userSlice.includes(row.user_id))) {
        if (idByUser.size > 0) {
          await supabaseAdmin
            .from("notification_history")
            .update({ status: "failed" } as never)
            .in("id", Array.from(idByUser.values()));
        }
        const campaignStatusUpdate = await supabaseAdmin
          .from("push_campaigns")
          .update({
            status: "failed",
            sent_count: 0,
            failed_count: userSlice.length,
            delivered_count: 0,
            error: "notification_history_insert_failed",
          } as never)
          .eq("id", campaign.id);
        return Response.json(
          {
            ok: false,
            reason: "notification_history_insert_failed",
            campaign_id: campaign.id,
            campaign_status: campaignStatusUpdate.error ? "unknown_sending" : "failed",
            retry_suppressed: true,
            message: campaignStatusUpdate.error
              ? "No FCM sends were started. Campaign status could not be updated; reconcile it before any retry."
              : "No FCM sends were started. Reconcile the failed campaign before any retry.",
          },
          { status: 503 },
        );
      }
      for (const row of rows) idByUser.set(row.user_id, row.id);
    }

    const batchSize = 20;
    for (let i = 0; i < eligibleTokens.length; i += batchSize) {
      const slice = eligibleTokens.slice(i, i + batchSize);

      const batchResults = await Promise.all(
        slice.map((row) =>
          sendFcmMessage({
            token: row.token,
            title: campaign.title,
            body: campaign.body,
            url: campaign.url,
            imageUrl: (campaign as { image_url?: string | null }).image_url ?? null,
            iconUrl: campaign.icon_url,
            campaignId: campaign.id,
            notificationId: idByUser.get(row.user_id) ?? null,
            category,
          })
            .then((r) => ({ row, r }))
            .catch(() => ({
              row,
              r: {
                ok: false,
                status: 0,
                error: "provider_outcome_unknown",
                invalidToken: false,
              } as const,
            })),
        ),
      );
      for (const { row, r } of batchResults) {
        if (r.ok) sent++;
        else {
          failed++;
          if (r.invalidToken) dropTokens.push(row.token);
          historyRows.push({ id: idByUser.get(row.user_id), status: "failed" });
        }
      }
    }

    if (historyRows.length > 0) {
      // Mark failed deliveries
      const failedIds = historyRows
        .map((h) => h.id as string | undefined)
        .filter((x): x is string => !!x);
      if (failedIds.length > 0) {
        await supabaseAdmin
          .from("notification_history")
          .update({ status: "failed" } as never)
          .in("id", failedIds);
      }
    }

    if (dropTokens.length > 0) {
      await supabaseAdmin.from("fcm_tokens").delete().in("token", dropTokens);
      await supabaseAdmin.from("fcm_topic_subscriptions").delete().in("token", dropTokens);
    }

    const campaignUpdate = await supabaseAdmin
      .from("push_campaigns")
      .update({
        status: failed > 0 && sent === 0 ? "failed" : "sent",
        sent_count: sent,
        failed_count: failed,
        // delivered_count is NOT set here. FCM accepting a message is not delivery;
        // push-track increments this per device that reports the notification shown,
        // which is the only evidence of delivery we have. Setting it to `sent` here
        // made the column the sum of two different things.
        error: failed > 0 && sent === 0 ? "push_delivery_failed" : null,
      } as never)
      .eq("id", campaign.id);

    if (campaignUpdate.error) {
      deliveryFailure ??= "campaign_status_update_unavailable";
    }

    results.push({ id: campaign.id, sent, failed, skipped });
  }

  return Response.json({ ok: !deliveryFailure, dispatched: results.length, results,
    ...(deliveryFailure ? { reason: deliveryFailure } : {}) }, { status: deliveryFailure ? 503 : 200 });
}

async function loadTokensAndPrefs(userIds: string[] | null): Promise<{
  tokens: Array<{ token: string; user_id: string }>;
  prefsByUser: Map<string, PushCampaignPreferences>;
}> {
  let q = supabaseAdmin.from("fcm_tokens").select("token,user_id");
  if (userIds !== null) {
    if (userIds.length === 0) return { tokens: [], prefsByUser: new Map() };
    q = q.in("user_id", userIds);
  }
  const { data: tokens, error: tokenError } = await q.limit(20000);
  if (tokenError) throw new Error("campaign_tokens_unavailable");
  const rows = (tokens ?? []) as Array<{ token: string; user_id: string }>;
  if (rows.length === 0) return { tokens: [], prefsByUser: new Map() };

  const uniqueUsers = Array.from(new Set(rows.map((r) => r.user_id)));
  const { data: prefs, error: prefsError } = await supabaseAdmin
    .from("profiles_private")
    .select(
      "id,notif_minimal_mode,notif_sessions,notif_clubs,notif_messages,notif_mentions,notif_nearby,notif_drops,notif_achievements,notif_promos,notif_orders,notif_deen,notif_host_updates,notif_referrals,notif_quiet_start,notif_quiet_end,reminder_timezone",
    )
    .in("id", uniqueUsers);
  if (prefsError) throw new Error("campaign_preferences_unavailable");

  const prefsByUser = new Map<string, PushCampaignPreferences>();
  for (const p of (prefs ?? []) as Array<PushCampaignPreferences & { id: string }>) {
    prefsByUser.set(p.id, p);
  }
  return { tokens: rows, prefsByUser };
}
