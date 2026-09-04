/**
 * The single place that decides whether a payment is real money.
 *
 * Four checkout surfaces each read HITPAY_MODE themselves, and they did not
 * agree. Three normalised the value; flex-league entry compared it raw:
 *
 *     mode: process.env.HITPAY_MODE === "live" ? "live" : "sandbox"
 *
 * With HITPAY_MODE=LIVE that surface still POSTed to api.hit-pay.com — a real
 * charge — while telling the client the payment was a sandbox one. Nobody
 * writes "LIVE" on purpose, but this is the one setting in the app where
 * being wrong costs a customer money, and it gets typed by hand exactly once,
 * under pressure, on launch day.
 *
 * Default is sandbox: an unset, empty or unrecognised value must never be
 * read as live.
 */
export type HitpayMode = "live" | "sandbox";

export function resolveHitpayMode(raw: string | undefined = process.env.HITPAY_MODE): HitpayMode {
  return (raw ?? "").trim().toLowerCase() === "live" ? "live" : "sandbox";
}

export function hitpayApiBase(mode: HitpayMode = resolveHitpayMode()): string {
  return mode === "live" ? "https://api.hit-pay.com" : "https://api.sandbox.hit-pay.com";
}

export function hitpayPaymentRequestsUrl(mode: HitpayMode = resolveHitpayMode()): string {
  return `${hitpayApiBase(mode)}/v1/payment-requests`;
}

export interface HitpayCredentialCheck {
  ok: boolean;
  mode: HitpayMode;
  hasApiKey: boolean;
  hasSalt: boolean;
  reason?: string;
}

/**
 * Verify HitPay sandbox credentials in the runtime environment.
 * Reports presence and mode only — NEVER prints or returns secret values.
 * Fails closed when credentials are missing or mode is not sandbox.
 */
export function checkHitpaySandboxCredentials(
  env: { HITPAY_MODE?: string; HITPAY_API_KEY?: string; HITPAY_SALT?: string } = process.env as never,
): HitpayCredentialCheck {
  const mode = resolveHitpayMode(env.HITPAY_MODE);
  const hasApiKey = Boolean(env.HITPAY_API_KEY && env.HITPAY_API_KEY.trim().length > 0);
  const hasSalt = Boolean(env.HITPAY_SALT && env.HITPAY_SALT.trim().length > 0);

  if (mode !== "sandbox") {
    return {
      ok: false,
      mode,
      hasApiKey,
      hasSalt,
      reason: `HitPay is configured for mode "${mode}", but sandbox mode is required for this operation.`,
    };
  }

  if (!hasApiKey && !hasSalt) {
    return {
      ok: false,
      mode,
      hasApiKey,
      hasSalt,
      reason: "Missing both HITPAY_API_KEY and HITPAY_SALT in environment.",
    };
  }

  if (!hasApiKey) {
    return {
      ok: false,
      mode,
      hasApiKey,
      hasSalt,
      reason: "Missing HITPAY_API_KEY in environment.",
    };
  }

  if (!hasSalt) {
    return {
      ok: false,
      mode,
      hasApiKey,
      hasSalt,
      reason: "Missing HITPAY_SALT in environment.",
    };
  }

  return {
    ok: true,
    mode: "sandbox",
    hasApiKey: true,
    hasSalt: true,
  };
}

/**
 * Quick boolean check whether HITPAY_SALT is present in the environment.
 * NEVER prints or returns the secret value.
 */
export function hasHitpaySalt(
  env: { HITPAY_SALT?: string } = process.env as never,
): boolean {
  return Boolean(env.HITPAY_SALT && env.HITPAY_SALT.trim().length > 0);
}

export interface HitpayBootStatus {
  mode: HitpayMode;
  hasApiKey: boolean;
  hasSalt: boolean;
  ready: boolean;
}

/**
 * Boot check for HitPay credentials.
 * Exposes presence/absence and mode only — NEVER prints secret keys or salts.
 */
export function checkHitpayBootStatus(
  env: { HITPAY_MODE?: string; HITPAY_API_KEY?: string; HITPAY_SALT?: string } = process.env as never,
): HitpayBootStatus {
  const mode = resolveHitpayMode(env.HITPAY_MODE);
  const hasApiKey = Boolean(env.HITPAY_API_KEY && env.HITPAY_API_KEY.trim().length > 0);
  const hasSalt = Boolean(env.HITPAY_SALT && env.HITPAY_SALT.trim().length > 0);
  return {
    mode,
    hasApiKey,
    hasSalt,
    ready: hasApiKey && hasSalt,
  };
}

