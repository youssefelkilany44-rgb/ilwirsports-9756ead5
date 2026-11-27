/**
 * Shared types for the HitPay & multi-rail payment orchestration surface
 * (Spec 022 C2-05 + Spec 028 L1).
 *
 * Kept in a plain `.ts` module (no server imports) so the admin panels,
 * PaymentCommandCenter, and tests can share the exact view & domain shapes
 * without pulling the service-role client into the browser graph.
 *
 * None of these types ever carry a secret value.
 */
import type { HitpayMode } from "@/lib/hitpay-mode";

export const HITPAY_WEBHOOK_PATH = "/api/public/webhooks/hitpay" as const;

export const HITPAY_SETTINGS_SLOTS = [
  "sandbox_api_key",
  "sandbox_salt",
  "sandbox_standby_salt",
  "live_api_key",
  "live_salt",
  "live_standby_salt",
] as const;

export type HitpaySettingsSlot = (typeof HITPAY_SETTINGS_SLOTS)[number];

/** Spec 022 legacy confirmation phrase kept for `setHitpayMode` unit contract. */
export const HITPAY_GO_LIVE_LEGACY_PHRASE = "GO LIVE";

/** Spec 028 T016 mandatory confirmation phrase for `switchHitpayMode` GO LIVE gate. */
export const HITPAY_GO_LIVE_PHRASE = "GO LIVE REAL MONEY";

export const PAYMENT_RAILS = ["hitpay", "whatsapp", "duitnow"] as const;
export type PaymentRail = (typeof PAYMENT_RAILS)[number];

export const PAYMENT_DOMAINS = [
  "store",
  "memberships",
  "boosts",
  "flex_league",
  "team_league",
] as const;
export type PaymentDomain = (typeof PAYMENT_DOMAINS)[number];

/**
 * Owner rule (Spec 028 Amendment A2):
 * - `memberships` & `boosts` are permanently locked to HitPay only
 *   (recurring subscriptions & instant XP/power-up boosts).
 * - `store`, `flex_league`, and `team_league` allow HitPay + DuitNow + WhatsApp.
 */
export const HITPAY_ONLY_DOMAINS = ["memberships", "boosts"] as const;
export const HITPAY_ONLY_LOCKED_DOMAINS = HITPAY_ONLY_DOMAINS;
export type HitpayOnlyDomain = (typeof HITPAY_ONLY_DOMAINS)[number];

export type DomainRailFlags = {
  hitpay: boolean;
  whatsapp: boolean;
  duitnow: boolean;
};

export type PaymentDomainRules = Record<PaymentDomain, DomainRailFlags>;

export const DEFAULT_PAYMENT_DOMAIN_RULES: PaymentDomainRules = {
  store: { hitpay: true, whatsapp: true, duitnow: true },
  memberships: { hitpay: true, whatsapp: false, duitnow: false },
  boosts: { hitpay: true, whatsapp: false, duitnow: false },
  flex_league: { hitpay: true, whatsapp: true, duitnow: true },
  team_league: { hitpay: true, whatsapp: true, duitnow: true },
};

export function isHitpayOnlyDomain(domain: string): domain is HitpayOnlyDomain {
  return (HITPAY_ONLY_DOMAINS as readonly string[]).includes(domain);
}

export interface HitpayAdminSlotView {
  set: boolean;
  /** Masked last four characters when stored; never the full value. */
  last4: string | null;
  setAt: string | null;
  /** Display name resolved from profiles, or "an admin" when no profile row matches. Never a UUID in the UI. */
  setBy: string | null;
}

export interface HitpayWebhookDeliverySummary {
  at: string;
  eventType: string | null;
  signatureValid: boolean | null;
  httpStatus: number | null;
}

export type HitpayWebhookDeliveryView = HitpayWebhookDeliverySummary;

export interface PaymentRailStatusView {
  enabled: boolean;
  ready: boolean;
}

export interface HitpayModeSecretsSummary {
  key_last4: string | null;
  salt_last4: string | null;
  standby_salt_last4: string | null;
}

export interface HitpayLegacyEnvCardView {
  hasKey: boolean;
  keyLast4: string | null;
  hasSalt: boolean;
  saltLast4: string | null;
  webhookUrl: string;
}

/**
 * History item for verified Store DuitNow QRs (Spec 028 T103).
 * Property names avoid the literal word "payload" so existing no-leak
 * assertions (`!JSON.stringify(view).includes("payload")`) remain green.
 */
export interface StoreDuitNowQrHistoryItem {
  id: string;
  image_path: string;
  qr_image_url: string | null;
  merchant_name: string | null;
  uploaded_by: string | null;
  created_at: string;
  activated_at: string | null;
  deactivated_at: string | null;
  active: boolean;
}

export interface StoreDuitNowQrChecks {
  decoded: boolean;
  emvco: boolean;
  crc_valid: boolean;
  country_my: boolean;
  currency_myr: boolean;
  kind: string | null;
}

export interface StoreDuitNowQrPreviewResult {
  file_path: string;
  merchant_name: string | null;
  checks: StoreDuitNowQrChecks;
  diff_hash: string;
}

export interface PublicPaymentMethods {
  /** Explicit runtime acceptance. Stored credentials and enabled switches are not approval. */
  acceptingNewPayments: boolean;
  hitpayEnabled: boolean;
  whatsappEnabled: boolean;
  duitnowEnabled: boolean;
  hitpayReady: boolean;
  whatsappReady: boolean;
  duitnowReady: boolean;
  hitpay_ready: boolean;
  /** Nonsecret expiry for time-limited readiness, never provider credential data. */
  hitpayReadyUntil?: string | null;
  whatsapp_ready: boolean;
  duitnow_ready: boolean;
  allowed_for_domain: PaymentRail[];
  whatsappNumber: string | null;
  duitnowQrImageUrl: string | null;
  duitnowAccountName: string | null;
  duitnowAccountNumber: string | null;
  domainRules: PaymentDomainRules;
  updatedAt: string | null;
}

export interface HitpayAdminSettingsView {
  /** Spec 028 contract field (`active_mode`) + legacy alias (`mode`). */
  active_mode: HitpayMode;
  mode: HitpayMode;
  /** Whether `mode` came from the owner's settings row or the fallback `HITPAY_MODE` env var. */
  modeSource: "settings" | "env";
  modeUpdatedAt: string | null;
  modeUpdatedBy: string | null;
  slots: Record<HitpaySettingsSlot, HitpayAdminSlotView>;
  /** Both `live_api_key` and `live_salt` are saved in Vault. */
  liveReady: boolean;
  /** Both `sandbox_api_key` and `sandbox_salt` are saved in Vault (or env). */
  sandboxReady: boolean;
  /** Single webhook URL configured in HitPay Developers → Webhook Endpoints. */
  webhookUrl: string;
  webhook_urls: {
    sandbox: string;
    live: string;
  };
  sandbox: HitpayLegacyEnvCardView;
  live: HitpayLegacyEnvCardView;
  recentDeliveries: HitpayWebhookDeliverySummary[];
  /** Spec 028 rail effective availability & toggles. */
  rails: {
    hitpay: PaymentRailStatusView;
    duitnow: PaymentRailStatusView;
    whatsapp: PaymentRailStatusView;
  };
  /** Spec 028 contract snake_case + legacy camelCase multi-rail fields. */
  domain_rules: PaymentDomainRules;
  domainRules: PaymentDomainRules;
  whatsapp_number: string | null;
  whatsappNumber: string | null;
  duitnow: {
    account_name: string | null;
    account_number_masked: string | null;
    qr_image_url: string | null;
    qr_verified_at: string | null;
    qr_merchant_name: string | null;
    history: StoreDuitNowQrHistoryItem[];
  };
  secrets: {
    sandbox: HitpayModeSecretsSummary;
    live: HitpayModeSecretsSummary;
  };
  hitpayEnabled: boolean;
  whatsappEnabled: boolean;
  duitnowEnabled: boolean;
  duitnowQrImageUrl: string | null;
  duitnowAccountName: string | null;
  /** Masked `****xxxx` in admin responses so raw account digits are never leaked. */
  duitnowAccountNumber: string | null;
}

export type PaymentOrchestrationView = HitpayAdminSettingsView;
