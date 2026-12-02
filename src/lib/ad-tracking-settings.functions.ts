/**
 * R166 — Admin & Public Ad Tracking Settings (Meta Pixel, TikTok Pixel, Vault CAPI tokens).
 *
 * - Public read (`getPublicAdPixels`): returns ONLY public browser Pixel IDs
 *   (`store_settings.meta_pixel_id` / `tiktok_pixel_id` with env fallback).
 * - Admin read (`getAdminAdTrackingSettings`): returns public Pixel IDs + masked
 *   last4 metadata from `ad_secret_meta` (NEVER returns raw Vault tokens).
 * - Admin write (`saveAdminAdTrackingSettings`): validates and saves Pixel IDs to
 *   `store_settings`, and writes non-empty CAPI tokens into Supabase Vault via
 *   `admin_set_ad_conversion_secret_v1`.
 * - Admin test (`sendTestAdConversionEvent`): fires a safe diagnostic `Purchase` /
 *   `CompletePayment` test event with optional `test_event_code`.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const getPublicAdPixels = createServerFn({ method: "GET" }).handler(async () => {
  let dbMeta = "";
  let dbTikTok = "";
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await (supabaseAdmin as any)
      .from("store_settings")
      .select("meta_pixel_id, tiktok_pixel_id")
      .limit(1)
      .maybeSingle();
    if (data) {
      dbMeta = String(data.meta_pixel_id ?? "").trim();
      dbTikTok = String(data.tiktok_pixel_id ?? "").trim();
    }
  } catch {
    // Fallback to env below
  }
  return {
    meta_pixel_id: dbMeta || (process.env.VITE_META_PIXEL_ID || process.env.META_PIXEL_ID || "").trim() || null,
    tiktok_pixel_id: dbTikTok || (process.env.VITE_TIKTOK_PIXEL_ID || process.env.TIKTOK_PIXEL_ID || "").trim() || null,
  };
});

export const getAdminAdTrackingSettings = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { userId } = context as { userId: string };
    const { assertAdmin } = await import("@/lib/staff-guard.server");
    await assertAdmin(userId);
    const { setResponseHeader } = await import("@tanstack/react-start/server");
    setResponseHeader("Cache-Control", "private, no-store");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [settingsRes, metaRes] = await Promise.all([
      (supabaseAdmin as any)
        .from("store_settings")
        .select("meta_pixel_id, tiktok_pixel_id")
        .limit(1)
        .maybeSingle(),
      (supabaseAdmin as any).from("ad_secret_meta").select("slot, last4, set_at"),
    ]);

    const slots = new Map<string, { last4: string | null; set_at: string | null }>();
    for (const row of (metaRes?.data ?? []) as Array<{ slot: string; last4: string | null; set_at: string | null }>) {
      slots.set(row.slot, { last4: row.last4 ?? null, set_at: row.set_at ?? null });
    }

    const metaSlot = slots.get("meta_capi_access_token");
    const ttSlot = slots.get("tiktok_events_api_token");
    const envMetaToken = Boolean((process.env.META_CAPI_ACCESS_TOKEN || "").trim());
    const envTtToken = Boolean((process.env.TIKTOK_EVENTS_API_TOKEN || "").trim());

    return {
      meta_pixel_id: (settingsRes?.data?.meta_pixel_id as string | null) ?? null,
      tiktok_pixel_id: (settingsRes?.data?.tiktok_pixel_id as string | null) ?? null,
      env_meta_pixel_id: (process.env.VITE_META_PIXEL_ID || process.env.META_PIXEL_ID || "").trim() || null,
      env_tiktok_pixel_id: (process.env.VITE_TIKTOK_PIXEL_ID || process.env.TIKTOK_PIXEL_ID || "").trim() || null,
      meta_capi_configured: Boolean(metaSlot) || envMetaToken,
      meta_capi_last4: metaSlot?.last4 ?? null,
      meta_capi_source: metaSlot ? "vault" : envMetaToken ? "env" : "none",
      tiktok_capi_configured: Boolean(ttSlot) || envTtToken,
      tiktok_capi_last4: ttSlot?.last4 ?? null,
      tiktok_capi_source: ttSlot ? "vault" : envTtToken ? "env" : "none",
    };
  });

const SaveAdTrackingSchema = z.object({
  meta_pixel_id: z
    .string()
    .trim()
    .regex(/^[0-9]{5,24}$/, "Meta Pixel ID must be 5–24 digits")
    .nullable()
    .optional(),
  tiktok_pixel_id: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9_-]{6,40}$/, "TikTok Pixel ID must be 6–40 letters/digits")
    .nullable()
    .optional(),
  meta_capi_access_token: z.string().trim().max(1024).optional(),
  tiktok_events_api_token: z.string().trim().max(1024).optional(),
});

export const saveAdminAdTrackingSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: z.infer<typeof SaveAdTrackingSchema>) => SaveAdTrackingSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { userId } = context as { userId: string };
    const { assertAdmin } = await import("@/lib/staff-guard.server");
    await assertAdmin(userId);

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // 1. Update public pixel IDs in store_settings (singleton row)
    if (data.meta_pixel_id !== undefined || data.tiktok_pixel_id !== undefined) {
      const { data: existing } = await (supabaseAdmin as any)
        .from("store_settings")
        .select("id")
        .limit(1)
        .maybeSingle();
      const patch: Record<string, unknown> = {};
      if (data.meta_pixel_id !== undefined) patch.meta_pixel_id = data.meta_pixel_id;
      if (data.tiktok_pixel_id !== undefined) patch.tiktok_pixel_id = data.tiktok_pixel_id;
      if (existing?.id) {
        const { error } = await (supabaseAdmin as any)
          .from("store_settings")
          .update(patch)
          .eq("id", existing.id);
        if (error) throw new Error(error.message);
      }
    }

    // 2. Write non-empty CAPI tokens into Supabase Vault (write-only)
    if (data.meta_capi_access_token && data.meta_capi_access_token.length >= 8) {
      const { error } = await (supabaseAdmin as any).rpc("admin_set_ad_conversion_secret_v1", {
        p_slot: "meta_capi_access_token",
        p_value: data.meta_capi_access_token,
        p_actor: userId,
      });
      if (error) throw new Error(error.message);
    }

    if (data.tiktok_events_api_token && data.tiktok_events_api_token.length >= 8) {
      const { error } = await (supabaseAdmin as any).rpc("admin_set_ad_conversion_secret_v1", {
        p_slot: "tiktok_events_api_token",
        p_value: data.tiktok_events_api_token,
        p_actor: userId,
      });
      if (error) throw new Error(error.message);
    }

    return { ok: true };
  });

export const sendTestAdConversionEvent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { test_event_code?: string | null }) =>
    z
      .object({
        test_event_code: z
          .string()
          .trim()
          .min(2, "Enter a Meta/TikTok Test Event Code before sending a test event.")
          .max(80),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { userId } = context as { userId: string };
    const { assertAdmin } = await import("@/lib/staff-guard.server");
    await assertAdmin(userId);
    const { dispatchServerPurchaseConversions } = await import("@/lib/commerce-capi.server");
    return dispatchServerPurchaseConversions({
      orderId: `test-${Date.now()}`,
      value: 1.0,
      currency: "MYR",
      externalId: userId,
      eventSourceUrl: "https://ilwirsports.app/checkout/success",
      testEventCode: data.test_event_code,
    });
  });
