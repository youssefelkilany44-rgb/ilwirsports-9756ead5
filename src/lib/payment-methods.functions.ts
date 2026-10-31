/**
 * Anonymous & authenticated checkout rail state (Spec 028 T010 / T116).
 *
 * Reads the safe public projection (`public_payment_methods` via `get_public_payment_methods`).
 * Sets `Cache-Control: no-store` so SSR / edge layers never serve stale rail availability (FR-028-111).
 * Never returns mode, keys, salts, actors, raw bank digits, or receipt data.
 */
import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import {
  DEFAULT_PAYMENT_DOMAIN_RULES,
  isHitpayOnlyDomain,
  PAYMENT_DOMAINS,
  PAYMENT_RAILS,
  type PaymentDomain,
  type PaymentDomainRules,
  type PaymentRail,
  type PublicPaymentMethods,
} from "@/lib/hitpay-settings.types";

function computeAllowedForDomain(
  domain: PaymentDomain,
  ready: { hitpay: boolean; whatsapp: boolean; duitnow: boolean },
  domainRules: PaymentDomainRules,
): PaymentRail[] {
  if (isHitpayOnlyDomain(domain)) {
    return ready.hitpay ? ["hitpay"] : [];
  }
  const rules = domainRules[domain] ?? DEFAULT_PAYMENT_DOMAIN_RULES[domain];
  return PAYMENT_RAILS.filter((rail) => ready[rail] && rules[rail] === true);
}

const FALLBACK: PublicPaymentMethods = {
  hitpayEnabled: true,
  whatsappEnabled: false,
  duitnowEnabled: false,
  hitpayReady: true,
  whatsappReady: false,
  duitnowReady: false,
  hitpay_ready: true,
  whatsapp_ready: false,
  duitnow_ready: false,
  allowed_for_domain: ["hitpay"],
  whatsappNumber: null,
  duitnowQrImageUrl: null,
  duitnowAccountName: null,
  duitnowAccountNumber: null,
  domainRules: DEFAULT_PAYMENT_DOMAIN_RULES,
  updatedAt: null,
};

function parseDomainRules(raw: unknown): PaymentDomainRules {
  const source = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const out = {} as PaymentDomainRules;
  for (const domain of PAYMENT_DOMAINS) {
    if (isHitpayOnlyDomain(domain)) {
      out[domain] = { hitpay: true, whatsapp: false, duitnow: false };
      continue;
    }
    const row = source[domain];
    const defaults = DEFAULT_PAYMENT_DOMAIN_RULES[domain];
    const rails = row && typeof row === "object" ? (row as Record<string, unknown>) : {};
    out[domain] = {
      hitpay: typeof rails.hitpay === "boolean" ? rails.hitpay : defaults.hitpay,
      whatsapp: typeof rails.whatsapp === "boolean" ? rails.whatsapp : defaults.whatsapp,
      duitnow: typeof rails.duitnow === "boolean" ? rails.duitnow : defaults.duitnow,
    };
  }
  return out;
}

function maskPublicAccountNumber(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.trim().length === 0) return null;
  const trimmed = raw.trim();
  if (trimmed.startsWith("****")) return trimmed;
  const compact = trimmed.replace(/\s+/g, "");
  return compact.length <= 4 ? `****${compact}` : `****${compact.slice(-4)}`;
}

export function normalizePublicPaymentMethods(
  raw: unknown,
  domain: PaymentDomain = "store",
): PublicPaymentMethods {
  const row = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const hitpayEnabled = row.hitpay_enabled !== false;
  const whatsappEnabled = row.whatsapp_enabled === true;
  const duitnowEnabled = row.duitnow_enabled !== false;

  const whatsappNumber = typeof row.whatsapp_number === "string" && row.whatsapp_number.trim() ? row.whatsapp_number.trim() : null;
  const duitnowQrImageUrl =
    typeof row.duitnow_qr_image_url === "string" && row.duitnow_qr_image_url.trim()
      ? row.duitnow_qr_image_url.trim()
      : null;
  const duitnowAccountName =
    typeof row.duitnow_account_name === "string" && row.duitnow_account_name.trim()
      ? row.duitnow_account_name.trim()
      : null;

  const hitpayReady =
    typeof row.hitpay_ready === "boolean" ? row.hitpay_ready : hitpayEnabled;
  const whatsappDigits = (whatsappNumber ?? "").replace(/\D/g, "");
  const whatsappReady =
    typeof row.whatsapp_ready === "boolean"
      ? row.whatsapp_ready
      : whatsappEnabled && whatsappDigits.length >= 10 && whatsappDigits.length <= 15;
  const duitnowReady =
    typeof row.duitnow_ready === "boolean"
      ? row.duitnow_ready
      : duitnowEnabled && Boolean(duitnowQrImageUrl) && Boolean(duitnowAccountName);

  const domainRules = parseDomainRules(row.domain_rules);
  const allowedForDomain = computeAllowedForDomain(
    domain,
    { hitpay: hitpayReady, whatsapp: whatsappReady, duitnow: duitnowReady },
    domainRules,
  );

  return {
    hitpayEnabled,
    whatsappEnabled,
    duitnowEnabled,
    hitpayReady,
    whatsappReady,
    duitnowReady,
    hitpay_ready: hitpayReady,
    whatsapp_ready: whatsappReady,
    duitnow_ready: duitnowReady,
    allowed_for_domain: allowedForDomain,
    whatsappNumber,
    duitnowQrImageUrl,
    duitnowAccountName,
    duitnowAccountNumber: maskPublicAccountNumber(row.duitnow_account_number),
    domainRules,
    updatedAt: typeof row.updated_at === "string" ? row.updated_at : null,
  };
}

const PublicPaymentMethodsInputSchema = z
  .object({
    domain: z.enum(PAYMENT_DOMAINS).optional(),
  })
  .strict();

export const getPublicPaymentMethods = createServerFn({ method: "GET" })
  .inputValidator((input: unknown) => {
    if (input === undefined || input === null) return { domain: "store" as PaymentDomain };
    const parsed = PublicPaymentMethodsInputSchema.safeParse(input);
    if (!parsed.success) {
      throw new Error("[invalid_input] Invalid payment methods query — pass a known domain.");
    }
    return { domain: (parsed.data.domain ?? "store") as PaymentDomain };
  })
  .handler(async ({ data }) => {
    try {
      setResponseHeader("Cache-Control", "no-store");
    } catch (headerErr) {
      if (process.env.NODE_ENV === "development") {
        console.debug("[payment-methods] Cache-Control skipped outside HTTP context", headerErr);
      }
    }
    const domain = data?.domain ?? "store";
    const { data: rpcData, error } = await supabase.rpc("get_public_payment_methods" as never);
    if (error || !rpcData) {
      return normalizePublicPaymentMethods(
        {
          hitpay_enabled: FALLBACK.hitpayEnabled,
          whatsapp_enabled: FALLBACK.whatsappEnabled,
          duitnow_enabled: FALLBACK.duitnowEnabled,
          hitpay_ready: FALLBACK.hitpayReady,
          whatsapp_ready: FALLBACK.whatsappReady,
          duitnow_ready: FALLBACK.duitnowReady,
          domain_rules: DEFAULT_PAYMENT_DOMAIN_RULES,
        },
        domain,
      );
    }
    return normalizePublicPaymentMethods(rpcData, domain);
  });

const CheckoutRailQueryItemSchema = z
  .object({
    product_id: z.string().uuid().optional(),
    variant_id: z.string().uuid().optional(),
    quantity: z.number().int().min(1).max(100).default(1),
  })
  .strict();

const CheckoutRailQuerySchema = z
  .object({
    domain: z.enum(["store", "memberships", "boosts", "flex_league", "team_league"]),
    items: z.array(CheckoutRailQueryItemSchema).max(50).optional().default([]),
  })
  .strict();

export const getResolvedCheckoutRails = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => {
    const parsed = CheckoutRailQuerySchema.safeParse(input ?? {});
    if (!parsed.success) {
      throw new Error(
        `[invalid_input] ${parsed.error.issues[0]?.message ?? "Invalid checkout rail query"} — pass { domain, items }`,
      );
    }
    return parsed.data;
  })
  .handler(async ({ data }) => {
    try {
      setResponseHeader("Cache-Control", "no-store");
    } catch (headerErr) {
      if (process.env.NODE_ENV === "development") {
        console.debug("[payment-methods] Cache-Control skipped outside HTTP context", headerErr);
      }
    }
    const { resolveCheckoutRails } = await import("@/lib/payment-rails.server");
    return resolveCheckoutRails(data);
  });

const OrderCheckoutRailQuerySchema = z.object({
  order_id: z.string().uuid(),
  guest_token: z.string().uuid().optional(),
}).strict();

/** The saved order's verified quote drives checkout; public product discovery stays separate. */
export const getOrderCheckoutRails = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => OrderCheckoutRailQuerySchema.parse(input))
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "no-store");
    const { resolveOptionalRequestUserId, assertOrderBuyerAccess } = await import("@/lib/duitnow-ocr.functions");
    const callerUserId = await resolveOptionalRequestUserId();
    if (!callerUserId && !data.guest_token) throw new Error("[order_unavailable] Order unavailable");
    try {
      await assertOrderBuyerAccess({ orderId: data.order_id, callerUserId, guestToken: data.guest_token ?? null });
    } catch {
      throw new Error("[order_unavailable] Order unavailable");
    }
    const { resolveOrderCheckoutRails } = await import("@/lib/payment-rails.server");
    return (await resolveOrderCheckoutRails(data.order_id)).resolved;
  });
