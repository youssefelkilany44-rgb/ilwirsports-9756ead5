/**
 * C2-05 · types and constants shared by the admin HitPay panel (client) and the server core.
 *
 * Pure module: no server imports, so the browser can use it. The core (hitpay-settings.server.ts) re-exports these
 * names, so server callers keep one import path.
 */
import type { HitpayMode } from "@/lib/hitpay-mode";

export const HITPAY_SETTINGS_SLOTS = ["sandbox_api_key", "sandbox_salt", "live_api_key", "live_salt"] as const;
export type HitpaySettingsSlot = (typeof HITPAY_SETTINGS_SLOTS)[number];

export const HITPAY_GO_LIVE_PHRASE = "GO LIVE";
export const HITPAY_WEBHOOK_PATH = "/api/public/webhooks/hitpay";

export interface HitpayAdminSlotView {
  set: boolean;
  /** Last four characters of an API key. Always null for a salt (a salt is a signing secret). */
  last4: string | null;
  setAt: string | null;
  setBy: string | null;
}

export interface HitpayWebhookDeliveryView {
  at: string;
  eventType: string | null;
  signatureValid: boolean | null;
  httpStatus: number | null;
}

export const PAYMENT_DOMAINS = ["store", "memberships", "flex_league"] as const;
export type PaymentDomain = (typeof PAYMENT_DOMAINS)[number];

export const PAYMENT_RAILS = ["hitpay", "whatsapp", "duitnow"] as const;
export type PaymentRail = (typeof PAYMENT_RAILS)[number];

export type PaymentDomainRules = Record<PaymentDomain, Record<PaymentRail, boolean>>;

export const DEFAULT_PAYMENT_DOMAIN_RULES: PaymentDomainRules = {
  store: { hitpay: true, whatsapp: true, duitnow: true },
  memberships: { hitpay: true, whatsapp: false, duitnow: true },
  flex_league: { hitpay: true, whatsapp: true, duitnow: true },
};

export interface PublicPaymentMethods {
  hitpayEnabled: boolean;
  whatsappEnabled: boolean;
  duitnowEnabled: boolean;
  whatsappNumber: string | null;
  duitnowQrImageUrl: string | null;
  duitnowAccountName: string | null;
  duitnowAccountNumber: string | null;
  domainRules: PaymentDomainRules;
  updatedAt: string | null;
}

export interface PaymentOrchestrationView {
  mode: HitpayMode;
  modeSource: "settings" | "env";
  modeUpdatedAt: string | null;
  modeUpdatedBy: string | null;
  hitpayEnabled: boolean;
  whatsappEnabled: boolean;
  duitnowEnabled: boolean;
  whatsappNumber: string | null;
  duitnowQrImageUrl: string | null;
  duitnowAccountName: string | null;
  duitnowAccountNumber: string | null;
  domainRules: PaymentDomainRules;
  sandbox: {
    hasKey: boolean;
    keyLast4: string | null;
    hasSalt: boolean;
    saltLast4: string | null;
    webhookUrl: string;
  };
  live: {
    hasKey: boolean;
    keyLast4: string | null;
    hasSalt: boolean;
    saltLast4: string | null;
    webhookUrl: string;
  };
  liveReady: boolean;
  webhookUrl: string;
  recentDeliveries: HitpayWebhookDeliveryView[];
}

export interface HitpayAdminSettingsView extends PaymentOrchestrationView {
  slots: Record<HitpaySettingsSlot, HitpayAdminSlotView>;
}
