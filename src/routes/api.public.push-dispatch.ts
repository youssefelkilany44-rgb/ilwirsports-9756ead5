import { createFileRoute } from "@tanstack/react-router";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { requireCronAuth } from "@/lib/cron-auth.server";
import { AudienceSchema } from "@/lib/campaigns.functions";
import { z } from "zod";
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
 * Provider submissions and device receipts are separate durable evidence.
 * Each recipient has one inbox history row regardless of device count.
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
  if (
    campaignId &&
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(campaignId)
  ) {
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
    const report = (lane: string, e: unknown) =>
      reportServerError({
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
    deliveryFailure =
      supportFailed && storeFailed
        ? "transactional_dispatch_unavailable"
        : supportFailed
          ? "support_dispatch_unavailable"
          : storeFailed
            ? "store_paid_dispatch_unavailable"
            : null;
  }
  // Recovery is independent of provider credentials and includes cancelled or
  // failed campaigns. It never submits a message or releases an ambiguous slot.
  let recovery:
    | { campaigns: number; uncertain: number; skipped: number; complete: boolean }
    | undefined;
  if (process.env.ILWIR_PUSH_RECEIPTS_V2_ENABLED === "1") {
    const receipt = await supabaseAdmin.rpc(
      "reconcile_expired_push_deliveries" as never,
      { p_limit: 20, p_campaign_id: campaignId } as never,
    );
    const parsed = z
      .object({
        campaigns: z.number().int().nonnegative(),
        uncertain: z.number().int().nonnegative(),
        skipped: z.number().int().nonnegative(),
        complete: z.boolean(),
      })
      .safeParse(receipt.data);
    if (receipt.error || !parsed.success)
      return Response.json(
        { ok: false, reason: "push_recovery_unavailable", dispatched: 0 },
        { status: 503 },
      );
    recovery = parsed.data;
  }
  const { fcmConfigStatus } = await fcm();
  const status = fcmConfigStatus();
  if (!status.serviceAccount || !status.projectId) {
    return Response.json(
      { ok: false, reason: deliveryFailure ?? "fcm_not_configured", status, recovery },
      { status: deliveryFailure ? 503 : 200 },
    );
  }

  if (process.env.ILWIR_PUSH_RECEIPTS_V2_ENABLED !== "1") {
    return Response.json(
      { ok: false, reason: deliveryFailure ?? "push_receipts_v2_disabled", dispatched: 0 },
      { status: 503 },
    );
  }
  const { dispatchPushCampaign } = await import("@/lib/push-campaign-delivery.server");
  const nowIso = new Date().toISOString();
  let dueQuery = supabaseAdmin
    .from("push_campaigns")
    .select("id,audience")
    .in("status", ["queued", "scheduled", "sending"])
    .or(`scheduled_at.is.null,scheduled_at.lte.${nowIso}`);
  if (campaignId) dueQuery = dueQuery.eq("id", campaignId);
  const { data: due, error: dueError } = await dueQuery
    .order("created_at", { ascending: true })
    .limit(campaignId ? 1 : 5);
  if (dueError)
    return Response.json({ ok: false, reason: "push_campaigns_unavailable" }, { status: 503 });
  const results: unknown[] = [];
  const startedAt = Date.now();
  for (const campaign of due ?? []) {
    if (Date.now() - startedAt > 40_000) break;
    try {
      if (!AudienceSchema.safeParse(campaign.audience).success)
        throw new Error("push_audience_invalid");
      results.push(await dispatchPushCampaign(campaign.id));
    } catch (error) {
      const reason =
        error instanceof Error && /^[a-z0-9_]{1,100}$/.test(error.message)
          ? error.message
          : "push_dispatch_unavailable";
      deliveryFailure ??= reason;
      // A failed/ambiguous operation is held for reconciliation, never reset to
      // queued. Durable provider-start records prevent accidental resubmission.
      const update = await supabaseAdmin
        .from("push_campaigns")
        .update({ status: "failed", error: reason } as never)
        .eq("id", campaign.id)
        .in("status", ["queued", "scheduled", "sending"]);
      results.push({
        id: campaign.id,
        state: update.error ? "unverified" : "failed",
        reason,
        retry_suppressed: true,
      });
    }
  }
  return Response.json(
    {
      ok: !deliveryFailure,
      dispatched: results.length,
      results,
      recovery,
      ...(deliveryFailure ? { reason: deliveryFailure } : {}),
    },
    { status: deliveryFailure ? 503 : 200 },
  );
}
