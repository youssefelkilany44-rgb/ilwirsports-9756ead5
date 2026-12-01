/**
 * Unified HitPay hosted checkout URL allowlist used by BOTH server and client.
 *
 * Prevents server/client split-brain rejections (e.g., server allowing
 * `billing.hit-pay.com` while client rejected it, or either rejecting
 * `checkout.hit-pay.com`).
 */
export const HITPAY_LIVE_CHECKOUT_HOSTS = [
  "hit-pay.com",
  "pay.hit-pay.com",
  "billing.hit-pay.com",
  "checkout.hit-pay.com",
] as const;

export const HITPAY_SANDBOX_CHECKOUT_HOSTS = [
  "sandbox.hit-pay.com",
  "hitpay-billing-sandbox.fly.dev",
  "billing.sandbox.hit-pay.com",
  "checkout.sandbox.hit-pay.com",
] as const;

export function allowedHitpayCheckoutHosts(mode: "sandbox" | "live"): readonly string[] {
  return mode === "sandbox" ? HITPAY_SANDBOX_CHECKOUT_HOSTS : HITPAY_LIVE_CHECKOUT_HOSTS;
}

export function isAllowedHitpayCheckoutUrl(raw: unknown, mode: unknown): string | null {
  if (
    typeof raw !== "string" ||
    raw !== raw.trim() ||
    /[\s\\\u0000-\u001f\u007f]/.test(raw) ||
    (mode !== "sandbox" && mode !== "live")
  ) {
    return null;
  }
  const authority = /^https:\/\/([^/?#]+)(?:[/?#]|$)/.exec(raw)?.[1]?.toLowerCase();
  const allowed = allowedHitpayCheckoutHosts(mode);
  if (!authority || !allowed.includes(authority)) return null;
  try {
    const u = new URL(raw);
    if (
      u.protocol !== "https:" ||
      u.username ||
      u.password ||
      u.port ||
      u.hash ||
      !allowed.includes(u.hostname.toLowerCase())
    ) {
      return null;
    }
    return u.href;
  } catch {
    return null;
  }
}
