/**
 * Capability flags — the single evaluation point for risky capabilities.
 *
 * Do not scatter `process.env.X` / `import.meta.env.X` checks across
 * components. Every money / ads / autopublish decision goes through here,
 * so a future audit reads one file instead of thirty.
 *
 * Safe defaults are OFF for money, ads, and autopublish. A capability turns
 * on only through its documented owner action — never by absence of config.
 */
import { adsEnabled } from "@/lib/ads-config";
import {
  resolveHitpayMode,
  resolveHitpayCredentials,
  type HitpayMode,
} from "@/lib/hitpay-mode";

/** Raw env read with the same falsey set as ads-config. */
function envOn(serverKey: string, clientKey: string): boolean {
  const FALSEY = new Set(["", "false", "0", "no", "off", "null", "undefined"]);
  const serverVal =
    typeof process !== "undefined" && typeof process.env !== "undefined"
      ? process.env[serverKey]
      : undefined;
  if (serverVal !== undefined && serverVal !== "") {
    return !FALSEY.has(String(serverVal).trim().toLowerCase());
  }
  const clientVal =
    typeof import.meta !== "undefined" &&
    typeof (import.meta as { env?: Record<string, unknown> }).env !== "undefined"
      ? ((import.meta as { env: Record<string, unknown> }).env[clientKey] as string | undefined)
      : undefined;
  if (clientVal === undefined) return false;
  return !FALSEY.has(String(clientVal).trim().toLowerCase());
}

export function adsCapability(): boolean {
  return adsEnabled();
}

export function hitpayMode(): HitpayMode {
  return resolveHitpayMode();
}

/**
 * Real-money state (read-only evaluation, never a second switch). True only
 * when the mode is live AND live credentials resolve — i.e. money could
 * actually move. This does not change the cutover contract (HITPAY_MODE +
 * keys); it just lets any surface ask "is live money effectively on?" without
 * reimplementing the check. Default OFF (mode defaults to sandbox).
 */
export function hitpayLiveEnabled(): boolean {
  if (resolveHitpayMode() !== "live") return false;
  return resolveHitpayCredentials("live").ok;
}

/** DuitNow rails at checkout. Default OFF (see store-payment-settings for the DB-backed flag). */
export function duitnowEnabled(): boolean {
  return envOn("DUITNOW_ENABLED", "VITE_DUITNOW_ENABLED");
}

/** Automatic content publication. Default OFF. No autopublisher exists yet — when one is built, it must consult this flag and refuse to publish while false. */
export function autoContentEnabled(): boolean {
  return envOn("AUTO_CONTENT_ENABLED", "VITE_AUTO_CONTENT_ENABLED");
}

/** Automatic publishing without human approval. Default OFF, independent of autoContentEnabled. */
export function autoContentAutopublish(): boolean {
  return autoContentEnabled() && envOn("AUTO_CONTENT_AUTOPUBLISH", "VITE_AUTO_CONTENT_AUTOPUBLISH");
}

/** Merchant/shopping feeds. Default OFF until the owner enables monetization channels. Read-only feed endpoints are unaffected — this gates promotion of feeds to channels. */
export function merchantFeedsEnabled(): boolean {
  return envOn("MERCHANT_FEEDS_ENABLED", "VITE_MERCHANT_FEEDS_ENABLED");
}

/**
 * WhatsApp review links (026 T052). Default OFF and it stays off until the owner
 * links the WhatsApp Business connector (T057) and submits the template. This is
 * the outer gate: the sender also requires the connector, the player's opt-in
 * and the monthly cap. Off here means no message is even attempted.
 */
export function whatsappReviewLinksEnabled(): boolean {
  return envOn("WHATSAPP_REVIEW_LINKS", "VITE_WHATSAPP_REVIEW_LINKS");
}

/**
 * WhatsApp transactional messages (028 T090). Default OFF (`false`).
 * Honours `WHATSAPP_TRANSACTIONAL_ENABLED` / `VITE_WHATSAPP_TRANSACTIONAL_ENABLED`
 * and remains backwards-compatible with `WHATSAPP_REVIEW_LINKS` when enabled.
 */
export function whatsappTransactionalEnabled(): boolean {
  return (
    envOn("WHATSAPP_TRANSACTIONAL_ENABLED", "VITE_WHATSAPP_TRANSACTIONAL_ENABLED") ||
    whatsappReviewLinksEnabled()
  );
}
