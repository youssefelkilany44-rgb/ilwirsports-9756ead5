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
import {strictAuthorityDomains,publicHitpayNotExpired,parseAcceptanceDomains} from "@/lib/store/payment-authority";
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

function parseDomainRules(raw:unknown):PaymentDomainRules {return strictAuthorityDomains(raw);}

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
  const verified = row.authority_version === "payment-authority-v2" && typeof row.accepting_new_payments === "boolean";
  let scopeValid=true;
  let acceptingDomains:PaymentDomain[]|undefined;
  try{acceptingDomains=parseAcceptanceDomains(row.accepting_domains);}catch{scopeValid=false;}
  const acceptingNewPayments = verified && scopeValid && row.accepting_new_payments === true &&
    (acceptingDomains===undefined||acceptingDomains.includes(domain));
  const hitpayEnabled = verified && row.hitpay_enabled === true;
  const whatsappEnabled = verified && row.whatsapp_enabled === true;
  const duitnowEnabled = verified && row.duitnow_enabled === true;

  const whatsappNumber = typeof row.whatsapp_number === "string" && row.whatsapp_number.trim() ? row.whatsapp_number.trim() : null;
  const duitnowQrImageUrl =
    typeof row.duitnow_qr_image_url === "string" && row.duitnow_qr_image_url.trim()
      ? row.duitnow_qr_image_url.trim()
      : null;
  const duitnowAccountName =
    typeof row.duitnow_account_name === "string" && row.duitnow_account_name.trim()
      ? row.duitnow_account_name.trim()
      : null;

  const expires = row.hitpay_ready_until;
  const hitpayReady = acceptingNewPayments && hitpayEnabled && row.hitpay_ready === true && publicHitpayNotExpired(expires);
  const whatsappReady = acceptingNewPayments && whatsappEnabled && row.whatsapp_ready === true;
  const duitnowReady = acceptingNewPayments && duitnowEnabled && row.duitnow_ready === true;

  const domainRules = parseDomainRules(row.domain_rules);
  const allowedForDomain = computeAllowedForDomain(
    domain,
    { hitpay: hitpayReady, whatsapp: whatsappReady, duitnow: duitnowReady },
    domainRules,
  );

  return {
    acceptingNewPayments,
    hitpayEnabled,
    whatsappEnabled,
    duitnowEnabled,
    hitpayReady,
    whatsappReady,
    duitnowReady,
    hitpay_ready: hitpayReady,
    hitpayReadyUntil: typeof expires==="string"&&Number.isFinite(Date.parse(expires))?expires:null,
    whatsapp_ready: whatsappReady,
    duitnow_ready: duitnowReady,
    allowed_for_domain: allowedForDomain,
    whatsappNumber: whatsappReady ? whatsappNumber : null,
    duitnowQrImageUrl: duitnowReady ? duitnowQrImageUrl : null,
    duitnowAccountName: duitnowReady ? duitnowAccountName : null,
    duitnowAccountNumber: duitnowReady ? maskPublicAccountNumber(row.duitnow_account_number) : null,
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
    if (error || !rpcData || typeof rpcData !== "object" || Array.isArray(rpcData)) {
      throw new Error("[payment_unavailable] Could not check payment methods. Please try again.");
    }
    const row = rpcData as Record<string, unknown>;
    if (row.authority_version !== "payment-authority-v2" || typeof row.accepting_new_payments !== "boolean") {
      throw new Error("[payment_unavailable] Verified payment authority unavailable.");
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
  sync_payment_mode: z.literal(true).optional(),
}).strict();

/** The saved order's verified quote drives checkout; public product discovery stays separate. */
export const getOrderCheckoutRails = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => OrderCheckoutRailQuerySchema.parse(input))
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "no-store");
    const { resolveOptionalRequestUserId, assertOrderBuyerAccess } =
      await import("@/lib/duitnow-ocr.server");
    const callerUserId = await resolveOptionalRequestUserId();
    if (!callerUserId && !data.guest_token) throw new Error("[order_unavailable] Order unavailable");
    try {
      await assertOrderBuyerAccess({ orderId: data.order_id, callerUserId, guestToken: data.guest_token ?? null });
    } catch {
      throw new Error("[order_unavailable] Order unavailable");
    }
    const { resolveOrderCheckoutRails } = await import("@/lib/payment-rails.server");
    let current=await resolveOrderCheckoutRails(data.order_id);
    if(!data.sync_payment_mode||current.domain!=="store")return current.resolved;
    const {syncCheckoutPaymentBinding}=await import("@/lib/store/checkout-payment-binding.server");
    const binding=await syncCheckoutPaymentBinding(data.order_id,data.guest_token?null:callerUserId,data.guest_token??null);
    if(current.orderPaymentMode!==binding.payment_mode)current=await resolveOrderCheckoutRails(data.order_id);
    if(current.domain!=="store"||current.orderPaymentMode!==binding.payment_mode)throw Error("checkout_payment_binding_changed");
    return {...current.resolved,...binding};
  });
