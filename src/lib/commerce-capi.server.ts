/**
 * R165b — Server-side Conversion APIs (Meta CAPI + TikTok Events API).
 *
 * Fires idempotent `Purchase` / `CompletePayment` events on live paid store orders
 * using `event_id = orderId` so browser + server events deduplicate cleanly in
 * Meta Events Manager and TikTok Events Manager even under iOS ITP / ad blockers.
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
}

export async function dispatchServerPurchaseConversions(ev: ServerPurchaseEvent): Promise<{
  meta: "sent" | "skipped" | "failed";
  tiktok: "sent" | "skipped" | "failed";
}> {
  const result: { meta: "sent" | "skipped" | "failed"; tiktok: "sent" | "skipped" | "failed" } = {
    meta: "skipped",
    tiktok: "skipped",
  };
  const eventTime = Math.floor(Date.now() / 1000);
  const em = sha256Norm(ev.email);
  const ph = sha256Norm(ev.phone?.replace(/[^\d+]/g, ""));
  const ext = sha256Norm(ev.externalId);

  // 1. Meta Conversions API (Graph v21.0)
  const metaPixelId = (process.env.VITE_META_PIXEL_ID || process.env.META_PIXEL_ID || "").trim();
  const metaToken = (process.env.META_CAPI_ACCESS_TOKEN || "").trim();
  if (metaPixelId && metaToken) {
    try {
      const r = await fetch(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(metaPixelId)}/events?access_token=${encodeURIComponent(metaToken)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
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
  const ttPixelId = (process.env.VITE_TIKTOK_PIXEL_ID || process.env.TIKTOK_PIXEL_ID || "").trim();
  const ttToken = (process.env.TIKTOK_EVENTS_API_TOKEN || "").trim();
  if (ttPixelId && ttToken) {
    try {
      const r = await fetch("https://business-api.tiktok.com/open_api/v1.3/event/track/", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Access-Token": ttToken,
        },
        body: JSON.stringify({
          event_source: "web",
          event_source_id: ttPixelId,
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
                  ? { contents: ev.contentIds.map((id) => ({ content_id: id })) }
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
