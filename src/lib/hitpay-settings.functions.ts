/**
 * C2-05 · server functions for /admin/payments HitPay settings.
 *
 * Each handler runs the existing admin guard (assertAdmin, which admits admin and super_admin) inside the core,
 * before any database call. Responses carry presence and last-four only: no key and no salt in any response.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { assertAdmin } from "@/lib/require-admin.server";
import { probeHitpayLiveKey, supabaseRuntimeDb } from "@/lib/hitpay-runtime.server";
import type { HitpayEnv } from "@/lib/hitpay-mode";
import {
  getHitpayAdminView,
  HITPAY_GO_LIVE_PHRASE,
  HITPAY_SETTINGS_SLOTS,
  HitpayAdminError,
  setHitpayMode,
  setHitpaySecret,
  updateDomainRule,
  updatePaymentRail,
  updateWhatsAppDuitNowSettings,
  type HitpaySettingsDeps,
  type HitpayWebhookDeliveryRow,
} from "@/lib/hitpay-settings.server";
import {
  PAYMENT_DOMAINS,
  PAYMENT_RAILS,
  type PaymentDomain,
  type PaymentRail,
} from "@/lib/hitpay-settings.types";

function serverDeps(): HitpaySettingsDeps {
  return {
    env: process.env as HitpayEnv,
    assertAdmin,
    db: supabaseRuntimeDb(),
    async selectRecentWebhookDeliveries(limit) {
      const { data, error } = await supabaseAdmin
        .from("webhook_events")
        .select("created_at, event_type, signature_valid, http_status")
        .eq("provider", "hitpay")
        .order("created_at", { ascending: false })
        .limit(limit);
      if (error) {
        throw new HitpayAdminError(
          "DELIVERIES_UNAVAILABLE",
          "Recent webhook deliveries could not be loaded. Try again in a minute.",
        );
      }
      return (data ?? []) as HitpayWebhookDeliveryRow[];
    },
    async resolveDisplayNames(ids) {
      const { data, error } = await supabaseAdmin.from("profiles").select("id, display_name").in("id", ids);
      if (error) return {};
      return Object.fromEntries(
        (data ?? []).map((row) => [row.id, row.display_name?.trim() || "an admin"] as const),
      );
    },
    probeLiveKey: (apiKey) => probeHitpayLiveKey(apiKey),
  };
}

export const getHitpayAdminSettings = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => getHitpayAdminView(serverDeps(), context.userId));

export const saveHitpayKeyOrSalt = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({
        slot: z.enum(HITPAY_SETTINGS_SLOTS),
        value: z.string().min(1).max(600),
      })
      .parse(input),
  )
  .handler(async ({ context, data }) =>
    setHitpaySecret(serverDeps(), { actorId: context.userId, slot: data.slot, value: data.value }),
  );

export const switchHitpayMode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({
        mode: z.enum(["sandbox", "live"]),
        confirmation: z.string().max(40).default(""),
      })
      .parse(input),
  )
  .handler(async ({ context, data }) =>
    setHitpayMode(serverDeps(), { actorId: context.userId, mode: data.mode, confirmation: data.confirmation }),
  );

export const updatePaymentRailFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({
        rail: z.enum(PAYMENT_RAILS),
        enabled: z.boolean(),
      })
      .parse(input),
  )
  .handler(async ({ context, data }) =>
    updatePaymentRail(serverDeps(), {
      actorId: context.userId,
      rail: data.rail as PaymentRail,
      enabled: data.enabled,
    }),
  );

export const updateDomainRuleFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({
        domain: z.enum(PAYMENT_DOMAINS),
        rail: z.enum(PAYMENT_RAILS),
        enabled: z.boolean(),
      })
      .parse(input),
  )
  .handler(async ({ context, data }) =>
    updateDomainRule(serverDeps(), {
      actorId: context.userId,
      domain: data.domain as PaymentDomain,
      rail: data.rail as PaymentRail,
      enabled: data.enabled,
    }),
  );

export const updateWhatsAppDuitNowFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({
        whatsappNumber: z.string().max(24).nullable(),
        duitnowAccountName: z.string().max(120).nullable(),
        duitnowAccountNumber: z.string().max(80).nullable(),
        duitnowQrImageUrl: z.string().max(1000).nullable(),
      })
      .parse(input),
  )
  .handler(async ({ context, data }) =>
    updateWhatsAppDuitNowSettings(serverDeps(), {
      actorId: context.userId,
      ...data,
    }),
  );

/** Exported so the admin panel can show the exact phrase the owner must type. */
export const HITPAY_GO_LIVE_CONFIRMATION = HITPAY_GO_LIVE_PHRASE;
