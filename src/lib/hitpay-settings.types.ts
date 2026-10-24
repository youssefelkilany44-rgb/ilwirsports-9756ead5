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

export interface HitpayAdminSettingsView {
  mode: HitpayMode;
  /** "settings" once the owner has switched at least once; "env" while HITPAY_MODE still decides. */
  modeSource: "settings" | "env";
  modeUpdatedAt: string | null;
  modeUpdatedBy: string | null;
  slots: Record<HitpaySettingsSlot, HitpayAdminSlotView>;
  liveReady: boolean;
  webhookUrl: string;
  recentDeliveries: HitpayWebhookDeliveryView[];
}
