/**
 * Anonymous checkout rail state.
 *
 * The admin settings row is admin-only. This server function reads the safe
 * public projection added by 20261031000000_multirail_payment_orchestration.sql.
 * It never returns mode, keys, salts, actors or receipt data.
 */
import { createServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import {
  DEFAULT_PAYMENT_DOMAIN_RULES,
  type PaymentDomainRules,
  type PublicPaymentMethods,
} from "@/lib/hitpay-settings.types";

const FALLBACK: PublicPaymentMethods = {
  hitpayEnabled: true,
  whatsappEnabled: false,
  duitnowEnabled: false,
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
  for (const domain of ["store", "memberships", "flex_league"] as const) {
    const row = source[domain];
    const rails = row && typeof row === "object" ? (row as Record<string, unknown>) : {};
    out[domain] = {
      hitpay: rails.hitpay !== false,
      whatsapp: rails.whatsapp === true,
      duitnow: rails.duitnow !== false,
    };
  }
  return out;
}

export function normalizePublicPaymentMethods(raw: unknown): PublicPaymentMethods {
  const row = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    hitpayEnabled: row.hitpay_enabled !== false,
    whatsappEnabled: row.whatsapp_enabled === true,
    duitnowEnabled: row.duitnow_enabled !== false,
    whatsappNumber: typeof row.whatsapp_number === "string" ? row.whatsapp_number : null,
    duitnowQrImageUrl: typeof row.duitnow_qr_image_url === "string" ? row.duitnow_qr_image_url : null,
    duitnowAccountName: typeof row.duitnow_account_name === "string" ? row.duitnow_account_name : null,
    duitnowAccountNumber: typeof row.duitnow_account_number === "string" ? row.duitnow_account_number : null,
    domainRules: parseDomainRules(row.domain_rules),
    updatedAt: typeof row.updated_at === "string" ? row.updated_at : null,
  };
}

export const getPublicPaymentMethods = createServerFn({ method: "GET" }).handler(async () => {
  const { data, error } = await supabase.rpc("get_public_payment_methods" as never);
  if (error || !data) return FALLBACK;
  return normalizePublicPaymentMethods(data);
});
