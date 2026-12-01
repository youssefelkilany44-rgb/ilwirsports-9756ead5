import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { assertAdmin } from "@/lib/require-admin.server";
import { merchantFeedsEnabled } from "@/lib/capability-flags";
import type { ConnectorEvent, ConnectorEvidence } from "@/lib/admin-connector-status";

type QueryRows = { rows: Array<Record<string, unknown>>; available: boolean };

async function safeRows(query: any): Promise<QueryRows> {
  try {
    const { data, error } = await query;
    if (error) return { rows: [], available: false };
    return { rows: (data ?? []) as Array<Record<string, unknown>>, available: true };
  } catch {
    return { rows: [], available: false };
  }
}

function eventsFromRows(
  rows: Array<Record<string, unknown>>,
  outcomeOf: (row: Record<string, unknown>) => ConnectorEvent["outcome"] | null,
  timestampField: string,
): ConnectorEvent[] {
  return rows.flatMap((row) => {
    const occurredAt = row[timestampField];
    const outcome = outcomeOf(row);
    return typeof occurredAt === "string" && outcome
      ? [{ occurredAt, outcome }]
      : [];
  });
}

function evidence(
  configured: boolean | null,
  historyAvailable: boolean,
  tracksFailures: boolean,
  events: ConnectorEvent[],
  configurationIssue = false,
): ConnectorEvidence {
  return { configured, configurationIssue, historyAvailable, tracksFailures, events };
}

/** Admin-only read of connector configuration presence and stored outcomes. No secrets or PII. */
export const getAdminConnectorStatuses = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { userId } = context as any;
    await assertAdmin(userId);

    const [gscRows, hitpayRows, pushRows, emailRows] = await Promise.all([
      safeRows(
        supabaseAdmin
          .from("gsc_snapshots")
          .select("captured_for")
          .order("captured_for", { ascending: false })
          .limit(30),
      ),
      safeRows(
        supabaseAdmin
          .from("webhook_events")
          .select("created_at, signature_valid, http_status")
          .eq("provider", "hitpay")
          .order("created_at", { ascending: false })
          .limit(50),
      ),
      safeRows(
        supabaseAdmin
          .from("push_dispatch_attempts")
          .select("ok, created_at")
          .order("created_at", { ascending: false })
          .limit(50),
      ),
      safeRows(
        supabaseAdmin
          .from("email_send_log")
          .select("status, created_at")
          .order("created_at", { ascending: false })
          .limit(50),
      ),
    ]);

    const [{ fcmConfigStatus }, { checkHitpayBootStatus }, { resolveAdConversionConfig }] = await Promise.all([
      import("@/lib/fcm.server"),
      import("@/lib/hitpay-mode"),
      import("@/lib/commerce-capi.server"),
    ]);
    const fcm = fcmConfigStatus();
    const hitpay = checkHitpayBootStatus();
    const adConfig = await resolveAdConversionConfig();

    const hasLovableKey = Boolean(process.env.LOVABLE_API_KEY);
    const hasGscKey = Boolean(process.env.GOOGLE_SEARCH_CONSOLE_API_KEY);
    const gscConfigured =
      hasLovableKey && hasGscKey ? true : hasLovableKey || hasGscKey ? null : false;
    const emailConfigured = Boolean(process.env.LOVABLE_API_KEY);
    const metaConfigured = Boolean(adConfig.metaPixelId);
    const tiktokConfigured = Boolean(adConfig.tiktokPixelId);

    const evidenceByConnector: Record<string, ConnectorEvidence> = {
      gsc: evidence(
        gscConfigured,
        gscRows.available,
        false,
        eventsFromRows(gscRows.rows, () => "success", "captured_for"),
        gscConfigured === null,
      ),
      ga4: evidence(true, true, false, []),
      metaPixel: evidence(metaConfigured, true, false, [], !metaConfigured && Boolean(adConfig.metaToken)),
      tiktokPixel: evidence(tiktokConfigured, true, false, [], !tiktokConfigured && Boolean(adConfig.tiktokToken)),
      googleMerchant: evidence(true, true, false, []),
      metaFeed: evidence(true, true, false, []),
      tiktokFeed: evidence(true, true, false, []),
      hitpay: evidence(
        hitpay.ready ? true : hitpay.hasApiKey || hitpay.hasSalt ? null : false,
        hitpayRows.available,
        true,
        eventsFromRows(
          hitpayRows.rows,
          (row) => {
            const status = typeof row.http_status === "number" ? row.http_status : null;
            if (row.signature_valid === true && status !== null && status >= 200 && status < 300) {
              return "success";
            }
            if (row.signature_valid === false || (status !== null && status >= 400)) {
              return "failure";
            }
            return null;
          },
          "created_at",
        ),
        !hitpay.ready && (hitpay.hasApiKey || hitpay.hasSalt),
      ),
      email: evidence(
        emailConfigured,
        emailRows.available,
        true,
        eventsFromRows(
          emailRows.rows,
          (row) => {
            if (row.status === "sent") return "success";
            if (row.status === "failed" || row.status === "dlq" || row.status === "bounced") {
              return "failure";
            }
            return null;
          },
          "created_at",
        ),
        fcm.serviceAccountErrorCode !== null && fcm.serviceAccountErrorCode !== "missing_env",
      ),
      resend: evidence(null, true, false, []),
      fcm: evidence(
        fcm.serviceAccount
          ? true
          : fcm.serviceAccountErrorCode === "missing_env"
            ? false
            : null,
        pushRows.available,
        true,
        eventsFromRows(
          pushRows.rows,
          (row) => (row.ok === true ? "success" : row.ok === false ? "failure" : null),
          "created_at",
        ),
      ),
      lovable: evidence(Boolean(process.env.LOVABLE_API_KEY), true, false, []),
    };

    return {
      observedAt: new Date().toISOString(),
      feedPromotionEnabled: merchantFeedsEnabled(),
      hitpayMode: hitpay.mode,
      hitpayReady: hitpay.ready,
      fcmWebConfigPresent: fcm.vapidKey,
      fcmConfigurationIssue:
        fcm.serviceAccountErrorCode !== null && fcm.serviceAccountErrorCode !== "missing_env",
      evidence: evidenceByConnector,
    };
  });
