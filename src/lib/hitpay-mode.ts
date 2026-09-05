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

/**
 * Credentials follow the mode, or a toggle is a footgun.
 *
 * The owner asked for a sandbox/live switch he can flip at will. The reason
 * that is not simply `HITPAY_MODE=live` is that mode and credentials are two
 * separate settings today, and they are not interchangeable:
 *
 *   - live mode + sandbox key  -> api.hit-pay.com rejects the key, checkout 4xx
 *   - sandbox mode + live key  -> api.sandbox.hit-pay.com rejects it, same
 *
 * So the switch can only ever be safe if both credential pairs are present at
 * once and the mode selects between them. This resolver makes that possible
 * without breaking the current single-pair setup: mode-specific variables win,
 * and the existing HITPAY_API_KEY / HITPAY_SALT remain the fallback for both.
 * Until the owner adds the mode-specific pairs, behaviour is byte-identical to
 * today.
 *
 * NOTE: the webhook still verifies with HITPAY_SALT. Once mode-specific salts
 * exist, signature verification has to choose the same way this does, and that
 * change should be made against a real delivery rather than reasoned about.
 */
export interface HitpayResolvedCredentials {
  ok: boolean;
  mode: HitpayMode;
  apiKey: string;
  salt: string;
  /** Names of the missing variables. Never their values. */
  missing: string[];
  reason?: string;
}

type HitpayEnv = Record<string, string | undefined>;

function firstNonEmpty(env: HitpayEnv, names: string[]): { value: string; name: string } | null {
  for (const name of names) {
    const value = (env[name] ?? "").trim();
    if (value.length > 0) return { value, name };
  }
  return null;
}

export function resolveHitpayCredentials(
  mode: HitpayMode = resolveHitpayMode(),
  env: HitpayEnv = process.env as HitpayEnv,
): HitpayResolvedCredentials {
  const keyNames =
    mode === "live"
      ? ["HITPAY_LIVE_API_KEY", "HITPAY_API_KEY"]
      : ["HITPAY_SANDBOX_API_KEY", "HITPAY_API_KEY"];
  const saltNames =
    mode === "live"
      ? ["HITPAY_LIVE_SALT", "HITPAY_SALT"]
      : ["HITPAY_SANDBOX_SALT", "HITPAY_SALT"];

  const key = firstNonEmpty(env, keyNames);
  const salt = firstNonEmpty(env, saltNames);

  const missing: string[] = [];
  if (!key) missing.push(keyNames.join(" or "));
  if (!salt) missing.push(saltNames.join(" or "));

  if (missing.length > 0) {
    return {
      ok: false,
      mode,
      apiKey: "",
      salt: "",
      missing,
      reason: `HitPay is in ${mode} mode but has no ${missing.join(" and no ")} configured.`,
    };
  }

  return { ok: true, mode, apiKey: key!.value, salt: salt!.value, missing: [] };
}

/**
 * Fail closed before a customer is sent to a payment page that cannot work.
 * Returns a message safe to log; it names variables, never values.
 */
export function assertHitpayReady(
  mode: HitpayMode = resolveHitpayMode(),
  env: HitpayEnv = process.env as HitpayEnv,
): HitpayResolvedCredentials {
  const resolved = resolveHitpayCredentials(mode, env);
  if (!resolved.ok) {
    throw new Error(
      `${resolved.reason} Checkout stopped before creating a payment request so no customer is sent to a page that cannot take their money.`,
    );
  }
  return resolved;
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

