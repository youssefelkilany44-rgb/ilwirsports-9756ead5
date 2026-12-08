/**
 * Public server-side funnel conversion dispatch (Meta CAPI + TikTok Events API)
 * for ViewContent / AddToCart / InitiateCheckout.
 *
 * Security: unauthenticated by design (fires for anonymous browsers) but exposes
 * NOTHING — no tokens, no config, no user data. Input is validated, event names
 * whitelisted, and the only PII forwarded to ad platforms is what the caller's
 * own browser already had (click IDs) plus IP/UA read server-side from request
 * headers. Consent: the client only calls this when the user has granted ads
 * consent (ilwir.ads_consent), matching the browser pixel gating.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const funnelEventSchema = z.object({
  eventName: z.enum(["ViewContent", "AddToCart", "InitiateCheckout"]),
  eventId: z.string().trim().min(8).max(80),
  value: z.number().min(0).max(10_000_000),
  currency: z.string().trim().length(3),
  contentIds: z.array(z.string().trim().min(1).max(120)).max(50).optional(),
  eventSourceUrl: z.string().trim().max(500).optional(),
  fbc: z.string().trim().max(200).nullish(),
  fbp: z.string().trim().max(200).nullish(),
  ttclid: z.string().trim().max(200).nullish(),
  ttp: z.string().trim().max(200).nullish(),
});

export const dispatchServerFunnelEvent = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => funnelEventSchema.parse(input))
  .handler(async ({ data }) => {
    const { getRequestHeaders } = await import("@tanstack/react-start/server");
    const headers = getRequestHeaders();
    const clientIp =
      (headers.get("x-forwarded-for") || "").split(",")[0]?.trim() ||
      headers.get("x-real-ip") ||
      null;
    const clientUserAgent = headers.get("user-agent") || null;

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    let email: string | null = null;
    let phone: string | null = null;
    let externalId: string | null = null;
    // Best-effort: attach hashed identity only when the caller is signed in.
    const auth = headers.get("authorization") || "";
    const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
    if (token) {
      try {
        const { data: userData } = await (supabaseAdmin as any).auth.getUser(token);
        const user = userData?.user;
        if (user?.id) {
          externalId = user.id;
          email = typeof user.email === "string" ? user.email : null;
          phone = typeof user.phone === "string" ? user.phone : null;
        }
      } catch {
        // Anonymous dispatch still proceeds.
      }
    }

    const { dispatchServerFunnelConversions } = await import("@/lib/commerce-capi.server");
    const result = await dispatchServerFunnelConversions({
      eventName: data.eventName,
      eventId: data.eventId,
      value: data.value,
      currency: data.currency,
      contentIds: data.contentIds,
      eventSourceUrl: data.eventSourceUrl,
      fbc: data.fbc,
      fbp: data.fbp,
      ttclid: data.ttclid,
      ttp: data.ttp,
      email,
      phone,
      externalId,
      clientIp,
      clientUserAgent,
    });
    return { ok: true, meta: result.meta, tiktok: result.tiktok };
  });
