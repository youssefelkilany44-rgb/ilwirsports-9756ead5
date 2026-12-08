/**
 * R165b + R166 — Server-side Conversion APIs (Meta CAPI + TikTok Events API).
 *
 * Fires idempotent `Purchase` / `CompletePayment` events on live paid store orders
 * using `event_id = orderId` so browser + server events deduplicate cleanly in
 * Meta Events Manager and TikTok Events Manager even under iOS ITP / ad blockers.
 *
 * Reads public Pixel IDs from `store_settings` (fallback: env) and private CAPI
 * tokens from Supabase Vault via `ad_runtime_conversion_credentials_v1` (fallback: env).
 * Sends Meta Graph API token via `Authorization: Bearer` header (never query string).
 * Never throws or blocks webhook settlement.
 */
import { createHash } from "node:crypto";

function sha256Norm(val: string | null | undefined): string | undefined {
  const clean = (val ?? "").trim().toLowerCase();
  if (!clean) return undefined;
  return createHash("sha256").update(clean).digest("hex");
}

export interface ServerPurchaseEvent {
  orderId: string;
  value: number;
  currency: string;
  email?: string | null;
  phone?: string | null;
  externalId?: string | null;
  eventSourceUrl?: string | null;
  fbc?: string | null;
  fbp?: string | null;
  ttclid?: string | null;
  ttp?: string | null;
  clientIp?: string | null;
  clientUserAgent?: string | null;
  contentIds?: string[];
  testEventCode?: string | null;
}

export interface ResolvedAdConversionConfig {
  metaPixelId: string;
  metaToken: string;
  tiktokPixelId: string;
  tiktokToken: string;
}

export async function resolveAdConversionConfig(): Promise<ResolvedAdConversionConfig> {
  let dbMetaPixel = "";
  let dbTikTokPixel = "";
  let vaultMetaToken = "";
  let vaultTikTokToken = "";

  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [settingsRes, credsRes] = await Promise.all([
      (supabaseAdmin as any)
        .from("store_settings")
        .select("meta_pixel_id, tiktok_pixel_id")
        .limit(1)
        .maybeSingle(),
      (supabaseAdmin as any).rpc("ad_runtime_conversion_credentials_v1"),
    ]);
    if (settingsRes?.data) {
      dbMetaPixel = String(settingsRes.data.meta_pixel_id ?? "").trim();
      dbTikTokPixel = String(settingsRes.data.tiktok_pixel_id ?? "").trim();
    }
    if (credsRes?.data && typeof credsRes.data === "object") {
      vaultMetaToken = String(credsRes.data.meta_capi_access_token ?? "").trim();
      vaultTikTokToken = String(credsRes.data.tiktok_events_api_token ?? "").trim();
    }
  } catch {
    // Fall back cleanly to process.env if DB/Vault is unavailable
  }

  return {
    metaPixelId: dbMetaPixel || (process.env.VITE_META_PIXEL_ID || process.env.META_PIXEL_ID || "").trim(),
    metaToken: vaultMetaToken || (process.env.META_CAPI_ACCESS_TOKEN || "").trim(),
    tiktokPixelId: dbTikTokPixel || (process.env.VITE_TIKTOK_PIXEL_ID || process.env.TIKTOK_PIXEL_ID || "").trim(),
    tiktokToken: vaultTikTokToken || (process.env.TIKTOK_EVENTS_API_TOKEN || "").trim(),
  };
}

export async function dispatchServerPurchaseConversions(ev: ServerPurchaseEvent): Promise<{
  meta: "sent" | "skipped" | "failed";
  tiktok: "sent" | "skipped" | "failed";
}> {
  const result: { meta: "sent" | "skipped" | "failed"; tiktok: "sent" | "skipped" | "failed" } = {
    meta: "skipped",
    tiktok: "skipped",
  };
  const cfg = await resolveAdConversionConfig();
  const eventTime = Math.floor(Date.now() / 1000);
  const em = sha256Norm(ev.email);
  const ph = sha256Norm(ev.phone?.replace(/[^\d+]/g, ""));
  const ext = sha256Norm(ev.externalId);
  const testCode = (ev.testEventCode ?? "").trim();

  // 1. Meta Conversions API (Graph v21.0) — Authorization: Bearer header (never query string)
  if (cfg.metaPixelId && cfg.metaToken) {
    try {
      const r = await fetch(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(cfg.metaPixelId)}/events`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${cfg.metaToken}`,
          },
          body: JSON.stringify({
            ...(testCode ? { test_event_code: testCode } : {}),
            data: [
              {
                event_name: "Purchase",
                event_time: eventTime,
                event_id: ev.orderId,
                action_source: "website",
                event_source_url: ev.eventSourceUrl || "https://ilwirsports.app/checkout/success",
                user_data: {
                  ...(em ? { em: [em] } : {}),
                  ...(ph ? { ph: [ph] } : {}),
                  ...(ext ? { external_id: [ext] } : {}),
                  ...(ev.fbc ? { fbc: ev.fbc } : {}),
                  ...(ev.fbp ? { fbp: ev.fbp } : {}),
                  ...(ev.clientIp ? { client_ip_address: ev.clientIp } : {}),
                  ...(ev.clientUserAgent ? { client_user_agent: ev.clientUserAgent } : {}),
                },
                custom_data: {
                  currency: ev.currency.toUpperCase(),
                  value: ev.value,
                  content_type: "product",
                  ...(ev.contentIds?.length ? { content_ids: ev.contentIds } : {}),
                },
              },
            ],
          }),
        },
      );
      result.meta = r.ok ? "sent" : "failed";
    } catch {
      result.meta = "failed";
    }
  }

  // 2. TikTok Events API (v1.3)
  if (cfg.tiktokPixelId && cfg.tiktokToken) {
    try {
      const r = await fetch("https://business-api.tiktok.com/open_api/v1.3/event/track/", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Access-Token": cfg.tiktokToken,
        },
        body: JSON.stringify({
          event_source: "web",
          event_source_id: cfg.tiktokPixelId,
          ...(testCode ? { test_event_code: testCode } : {}),
          data: [
            {
              event: "CompletePayment",
              event_time: eventTime,
              event_id: ev.orderId,
              user: {
                ...(em ? { email: em } : {}),
                ...(ph ? { phone: ph } : {}),
                ...(ext ? { external_id: ext } : {}),
                ...(ev.ttclid ? { ttclid: ev.ttclid } : {}),
                ...(ev.ttp ? { ttp: ev.ttp } : {}),
                ...(ev.clientIp ? { ip: ev.clientIp } : {}),
                ...(ev.clientUserAgent ? { user_agent: ev.clientUserAgent } : {}),
              },
              page: {
                url: ev.eventSourceUrl || "https://ilwirsports.app/checkout/success",
              },
              properties: {
                currency: ev.currency.toUpperCase(),
                value: ev.value,
                content_type: "product",
                ...(ev.contentIds?.length
                  ? { contents: ev.contentIds.map((id) => ({ content_id: id, content_type: "product" })) }
                  : {}),
              },
            },
          ],
        }),
      });
      result.tiktok = r.ok ? "sent" : "failed";
    } catch {
      result.tiktok = "failed";
    }
  }

  return result;
}

export interface ServerFunnelEvent {
  eventName: "ViewContent" | "AddToCart" | "InitiateCheckout";
  eventId: string;
  value: number;
  currency: string;
  email?: string | null;
  phone?: string | null;
  externalId?: string | null;
  eventSourceUrl?: string | null;
  fbc?: string | null;
  fbp?: string | null;
  ttclid?: string | null;
  ttp?: string | null;
  clientIp?: string | null;
  clientUserAgent?: string | null;
  contentIds?: string[];
  testEventCode?: string | null;
}

const TIKTOK_FUNNEL_EVENT: Record<ServerFunnelEvent["eventName"], string> = {
  ViewContent: "ViewContent",
  AddToCart: "AddToCart",
  InitiateCheckout: "InitiateCheckout",
};

/**
 * Server-side mid-funnel conversions (ViewContent / AddToCart / InitiateCheckout)
 * for Meta CAPI + TikTok Events API. Mirrors dispatchServerPurchaseConversions:
 * same config resolution, same hashed user data, event_id dedup against the
 * browser pixel event. Never throws.
 */
export async function dispatchServerFunnelConversions(ev: ServerFunnelEvent): Promise<{
  meta: "sent" | "skipped" | "failed";
  tiktok: "sent" | "skipped" | "failed";
}> {
  const result: { meta: "sent" | "skipped" | "failed"; tiktok: "sent" | "skipped" | "failed" } = {
    meta: "skipped",
    tiktok: "skipped",
  };
  const cfg = await resolveAdConversionConfig();
  const eventTime = Math.floor(Date.now() / 1000);
  const em = sha256Norm(ev.email);
  const ph = sha256Norm(ev.phone);
  const ext = sha256Norm(ev.externalId);

  if (cfg.metaPixelId && cfg.metaToken) {
    try {
      const r = await fetch(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(cfg.metaPixelId)}/events`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${cfg.metaToken}`,
          },
          body: JSON.stringify({
            ...(ev.testEventCode ? { test_event_code: ev.testEventCode } : {}),
            data: [
              {
                event_name: ev.eventName,
                event_time: eventTime,
                event_id: ev.eventId,
                action_source: "website",
                event_source_url: ev.eventSourceUrl || "https://ilwirsports.app/store",
                user_data: {
                  ...(em ? { em: [em] } : {}),
                  ...(ph ? { ph: [ph] } : {}),
                  ...(ext ? { external_id: [ext] } : {}),
                  ...(ev.fbc ? { fbc: ev.fbc } : {}),
                  ...(ev.fbp ? { fbp: ev.fbp } : {}),
                  ...(ev.clientIp ? { client_ip_address: ev.clientIp } : {}),
                  ...(ev.clientUserAgent ? { client_user_agent: ev.clientUserAgent } : {}),
                },
                custom_data: {
                  currency: ev.currency.toUpperCase(),
                  value: ev.value,
                  content_type: "product",
                  ...(ev.contentIds?.length ? { content_ids: ev.contentIds } : {}),
                },
              },
            ],
          }),
        },
      );
      result.meta = r.ok ? "sent" : "failed";
    } catch {
      result.meta = "failed";
    }
  }

  if (cfg.tiktokPixelId && cfg.tiktokToken) {
    try {
      const r = await fetch("https://business-api.tiktok.com/open_api/v1.3/event/track/", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Access-Token": cfg.tiktokToken,
        },
        body: JSON.stringify({
          event_source: "web",
          event_source_id: cfg.tiktokPixelId,
          ...(ev.testEventCode ? { test_event_code: ev.testEventCode } : {}),
          data: [
            {
              event: TIKTOK_FUNNEL_EVENT[ev.eventName],
              event_time: eventTime,
              event_id: ev.eventId,
              user: {
                ...(em ? { email: em } : {}),
                ...(ph ? { phone: ph } : {}),
                ...(ext ? { external_id: ext } : {}),
                ...(ev.ttclid ? { ttclid: ev.ttclid } : {}),
                ...(ev.ttp ? { ttp: ev.ttp } : {}),
                ...(ev.clientIp ? { ip: ev.clientIp } : {}),
                ...(ev.clientUserAgent ? { user_agent: ev.clientUserAgent } : {}),
              },
              page: {
                url: ev.eventSourceUrl || "https://ilwirsports.app/store",
              },
              properties: {
                currency: ev.currency.toUpperCase(),
                value: ev.value,
                content_type: "product",
                ...(ev.contentIds?.length
                  ? { contents: ev.contentIds.map((id) => ({ content_id: id, content_type: "product" })) }
                  : {}),
              },
            },
          ],
        }),
      });
      result.tiktok = r.ok ? "sent" : "failed";
    } catch {
      result.tiktok = "failed";
    }
  }

  return result;
}
