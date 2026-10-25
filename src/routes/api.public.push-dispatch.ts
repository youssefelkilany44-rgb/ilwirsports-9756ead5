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
  type PushCampaignPreferences,
} from "@/lib/campaign-delivery-policy";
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
    .select("id,title,body,url,icon_url,image_url,audience,scheduled_at,status,category")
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

    const category = (campaign as { category?: string | null }).category ?? null;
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
    const eligibleTokens = tokens.filter((row) => {
      return evaluatePushCampaignRecipient(
        prefsByUser.get(row.user_id),
        category,
        policyNow,
      ).allowed;
    });

    const skipped = tokens.length - eligibleTokens.length;
    let sent = 0;
    let failed = 0;
    const dropTokens: string[] = [];
    const historyRows: Array<Record<string, unknown>> = [];

    const batchSize = 20;
    for (let i = 0; i < eligibleTokens.length; i += batchSize) {
      const slice = eligibleTokens.slice(i, i + batchSize);

      // Pre-create history rows so each FCM payload can carry its
      // notification_history.id for click tracking.
      const inserts = slice.map((row) => ({
        user_id: row.user_id,
        campaign_id: campaign.id,
        title: campaign.title,
        body: campaign.body,
        url: campaign.url,
        image_url: (campaign as { image_url?: string | null }).image_url ?? null,
        icon_url: campaign.icon_url,
        category,
        status: "delivered",
      }));
      const { data: inserted } = await supabaseAdmin
        .from("notification_history")
        .insert(inserts as never)
        .select("id,user_id");
      const idByUser = new Map<string, string>();
      for (const row of (inserted ?? []) as Array<{ id: string; user_id: string }>) {
        idByUser.set(row.user_id, row.id);
      }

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
          }).then((r) => ({ row, r })),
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

    await supabaseAdmin
      .from("push_campaigns")
      .update({
        status: failed > 0 && sent === 0 ? "failed" : "sent",
        sent_count: sent,
        failed_count: failed,
        delivered_count: sent,
        error: failed > 0 && sent === 0 ? "push_delivery_failed" : null,
      } as never)
      .eq("id", campaign.id);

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
