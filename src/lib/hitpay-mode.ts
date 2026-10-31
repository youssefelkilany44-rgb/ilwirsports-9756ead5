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
 * and the existing HITPAY_API_KEY / HITPAY_SALT remain the fallback for
 * SANDBOX ONLY. Live never falls back to the shared pair: the shared values
 * have only ever held sandbox credentials, so honouring them for live would
 * make a missing live key look "ready" and send a sandbox key to the live
 * host (or, worse, a live key nobody meant to use). Live requires
 * HITPAY_LIVE_API_KEY + HITPAY_LIVE_SALT, explicitly.
 *
 * The webhook resolves its verification salt through resolveWebhookSalts()
 * below, which follows the same precedence. It used to read
 * `process.env.HITPAY_SALT` directly — see that function for why that made the
 * cutover a fulfilment outage waiting to happen.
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

export type HitpayEnv = Record<string, string | undefined>;

function firstNonEmpty(env: HitpayEnv, names: string[]): { value: string; name: string } | null {
  for (const name of names) {
    const value = (env[name] ?? "").trim();
    if (value.length > 0) return { value, name };
  }
  return null;
}

function credentialNames(mode: HitpayMode): { apiKey: string[]; salt: string[] } {
  // Live: mode-specific names only (no shared fallback — see above).
  return mode === "live"
    ? {
        apiKey: ["HITPAY_LIVE_API_KEY"],
        salt: ["HITPAY_LIVE_SALT"],
      }
    : {
        apiKey: ["HITPAY_SANDBOX_API_KEY", "HITPAY_API_KEY"],
        salt: ["HITPAY_SANDBOX_SALT", "HITPAY_SALT"],
      };
}

export function resolveHitpayCredentials(
  mode: HitpayMode = resolveHitpayMode(),
  env: HitpayEnv = process.env as HitpayEnv,
): HitpayResolvedCredentials {
  const { apiKey: keyNames, salt: saltNames } = credentialNames(mode);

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

export interface HitpaySaltCandidate {
  /** The environment variable this salt came from. Safe to log. */
  name: string;
  /** The secret. Never log, never return to a client, never put in an error. */
  value: string;
}

/**
 * Every salt a webhook signature may legitimately have been signed with, in
 * the order they should be tried.
 *
 * The current mode's salt comes first, because that is what almost every
 * delivery will be signed with. The other mode's salt follows, because a
 * webhook for an order created before a cutover can arrive after it, and both
 * salts belong to the same merchant — a signature valid under either is
 * authentic. Verification decides only whether HitPay really sent the message;
 * whether the ORDER may transition is enforced separately, and an order's
 * payment_mode cannot be switched.
 *
 * WHY THIS EXISTS: checkout resolves credentials through
 * resolveHitpayCredentials, which prefers HITPAY_LIVE_SALT / HITPAY_SANDBOX_SALT
 * over the shared HITPAY_SALT. The webhook handler read process.env.HITPAY_SALT
 * directly. So on the day the owner adds mode-specific variables and flips to
 * live, either HITPAY_SALT still holds the sandbox value and every live
 * signature fails, or it is gone and every delivery answers 500. HitPay records
 * a delivery attempt, the customer's money is taken, and every order stays
 * pending. That is the exact outage this app has already had once.
 */
export function resolveWebhookSalts(
  mode: HitpayMode = resolveHitpayMode(),
  env: HitpayEnv = process.env as HitpayEnv,
): HitpaySaltCandidate[] {
  const order =
    mode === "live"
      ? [
          "HITPAY_LIVE_SALT",
          "HITPAY_LIVE_STANDBY_SALT",
          "HITPAY_SALT",
          "HITPAY_SANDBOX_SALT",
          "HITPAY_SANDBOX_STANDBY_SALT",
        ]
      : [
          "HITPAY_SANDBOX_SALT",
          "HITPAY_SANDBOX_STANDBY_SALT",
          "HITPAY_SALT",
          "HITPAY_LIVE_SALT",
          "HITPAY_LIVE_STANDBY_SALT",
        ];
  return collectSalts(order, env);
}

/**
 * Spec 016 FR-016-07 — salts for DASHBOARD EVENT webhooks.
 *
 * HitPay signs event webhooks registered under Developers → Webhooks with a
 * salt that belongs to THAT ENDPOINT (shown on the endpoint's detail view),
 * not the API-key salt. Source: docs.hitpayapp.com/apis/guide/events
 * "Per-webhook salt". Verifying header-signed JSON deliveries only against
 * the API-key salt is why 340/340 event deliveries answered 401 in sandbox.
 *
 * Header (raw-body) deliveries try the per-endpoint salts first, then fall
 * back to the API-key salts (older integrations sign some header deliveries
 * with the API-key salt). Form `hmac` deliveries keep using
 * resolveWebhookSalts only — the per-endpoint salt never signs those.
 */
export function resolveEventWebhookSalts(
  mode: HitpayMode = resolveHitpayMode(),
  env: HitpayEnv = process.env as HitpayEnv,
): HitpaySaltCandidate[] {
  const order =
    mode === "live"
      ? ["HITPAY_LIVE_WEBHOOK_SALT", "HITPAY_WEBHOOK_SALT", "HITPAY_SANDBOX_WEBHOOK_SALT"]
      : ["HITPAY_SANDBOX_WEBHOOK_SALT", "HITPAY_WEBHOOK_SALT", "HITPAY_LIVE_WEBHOOK_SALT"];
  const merged = collectSalts(order, env);
  for (const c of resolveWebhookSalts(mode, env)) addCandidate(merged, c.name, c.value);
  return merged;
}

/** Shared (mode-agnostic) salt variable names. */
const SHARED_SALT_NAME = /^HITPAY_(WEBHOOK_)?SALT(#\d+)?$/;

/**
 * Two variables holding the same secret are one candidate, not two. But when
 * one of them is mode-specific (HITPAY_SANDBOX_SALT / HITPAY_LIVE_SALT) and
 * the other is the shared HITPAY_SALT, the candidate must carry the
 * mode-specific name: webhookDeliveryMode() credits a shared name to the
 * CURRENT mode, so keeping "HITPAY_SALT" would record a sandbox delivery as
 * live (or the reverse) after a cutover.
 */
function addCandidate(candidates: HitpaySaltCandidate[], name: string, value: string): void {
  const existing = candidates.find((c) => c.value === value);
  if (!existing) {
    candidates.push({ name, value });
    return;
  }
  if (SHARED_SALT_NAME.test(existing.name) && !SHARED_SALT_NAME.test(name)) {
    existing.name = name;
  }
}

function collectSalts(order: string[], env: HitpayEnv): HitpaySaltCandidate[] {
  const candidates: HitpaySaltCandidate[] = [];
  for (const name of order) {
    // Phase D v3 D-054: one HitPay account can have SEVERAL webhook endpoints
    // pointing at this URL (owner has two in sandbox), and HitPay signs each
    // delivery with THAT endpoint's own salt. *_WEBHOOK_SALT may therefore
    // hold several salts separated by commas / whitespace. HitPay salts are
    // base64-ish and never contain those characters.
    const raw = env[name] ?? "";
    const values = /WEBHOOK_SALT$/.test(name) ? raw.split(/[\s,;]+/) : [raw];
    values.forEach((v, i) => {
      const value = v.trim();
      if (!value) return;
      addCandidate(candidates, values.length > 1 ? `${name}#${i + 1}` : name, value);
    });
  }
  return candidates;
}

/**
 * Non-reversible 6-hex fingerprint of a salt (sha256 prefix) so the owner can
 * match "which salt did we try" against the dashboard without logging secrets.
 */
export async function saltFingerprint(value: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(buf).slice(0, 3), (b) => b.toString(16).padStart(2, "0")).join("");
}

export interface SaltCandidateReport {
  /** The environment variable that supplied this salt (with `#n` when one var held several). */
  name: string;
  /** 6-hex SHA-256 prefix. Identifies a salt without being one. */
  fingerprint: string;
  /** Character count — surfaces a truncated paste without revealing content. */
  length: number;
}

export type SaltPurpose = "api" | "event";

/**
 * T250 S-Z22 — "`HITPAY_SALT` must equal that endpoint's salt … verify presence
 * and match, never print the value."
 *
 * Presence was already reported by `checkHitpayBootStatus`. *Match* was not:
 * the owner had no way to tell whether the salt in the environment is the one
 * printed on the HitPay endpoint without copying a secret off the server. The
 * fingerprint closes that gap — compute `sha256(dashboard salt)` locally, take
 * the first six hex characters, and compare.
 *
 * Returns names, fingerprints and lengths. Never a value, never a fragment of
 * one. A 6-hex prefix of a high-entropy salt is not invertible; it is shown
 * only on admin-gated surfaces.
 */
export async function saltCandidateReport(
  purpose: SaltPurpose,
  mode?: HitpayMode,
  env: HitpayEnv = process.env as HitpayEnv,
): Promise<SaltCandidateReport[]> {
  // Mode defaults from the SAME env object the salts come from, so a caller
  // that injects a test environment cannot get sandbox salts labelled live.
  const resolved = mode ?? resolveHitpayMode(env.HITPAY_MODE);
  const candidates =
    purpose === "event" ? resolveEventWebhookSalts(resolved, env) : resolveWebhookSalts(resolved, env);
  return Promise.all(
    candidates.map(async (c) => ({
      name: c.name,
      fingerprint: await saltFingerprint(c.value),
      length: c.value.length,
    })),
  );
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
  env: HitpayEnv = process.env as HitpayEnv,
): HitpayCredentialCheck {
  const mode = resolveHitpayMode(env.HITPAY_MODE);
  const { apiKey: keyNames, salt: saltNames } = credentialNames(mode);
  const hasApiKey = firstNonEmpty(env, keyNames) !== null;
  const hasSalt = firstNonEmpty(env, saltNames) !== null;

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

export interface HitpayEnvPresence {
  /**
   * The environment's API key name is set. Never the value. For live this is
   * HITPAY_LIVE_API_KEY only; sandbox also accepts the legacy shared name.
   */
  apiKey: boolean;
  /** The mode's API-key salt name is set. Never the value. */
  salt: boolean;
  /** The mode's dashboard event webhook salt name is set. Never the value. */
  webhookSalt: boolean;
}

export interface HitpayBootStatus {
  mode: HitpayMode;
  hasApiKey: boolean;
  hasSalt: boolean;
  ready: boolean;
  /** Per-environment credential presence. Names/booleans only — never values. */
  environments: { sandbox: HitpayEnvPresence; live: HitpayEnvPresence };
  /**
   * True when any of the shared, mode-agnostic vars (HITPAY_API_KEY /
   * HITPAY_SALT / HITPAY_WEBHOOK_SALT) is set. These are the values that mask
   * a missing live key: a sandbox key in HITPAY_API_KEY makes the live
   * environment look provisioned when it is not.
   */
  sharedVarsPresent: boolean;
}

function envPresence(mode: HitpayMode, env: HitpayEnv): HitpayEnvPresence {
  // Live readiness counts ONLY the HITPAY_LIVE_* names. The shared vars are a
  // sandbox-only legacy fallback; counting them here is exactly how a missing
  // live key used to read as "ready".
  const { apiKey, salt } = credentialNames(mode);
  const webhookSaltNames = mode === "live"
    ? ["HITPAY_LIVE_WEBHOOK_SALT"]
    : ["HITPAY_SANDBOX_WEBHOOK_SALT", "HITPAY_WEBHOOK_SALT"];
  return {
    apiKey: firstNonEmpty(env, apiKey) !== null,
    salt: firstNonEmpty(env, salt) !== null,
    webhookSalt: firstNonEmpty(env, webhookSaltNames) !== null,
  };
}

/**
 * Boot check for HitPay credentials.
 * Exposes presence/absence and mode only — NEVER prints secret keys or salts.
 *
 * FR-019-15: reports BOTH environments so the health board can tell a real
 * live cutover from one where the shared HITPAY_API_KEY is standing in for a
 * missing live key.
 */
export function checkHitpayBootStatus(
  env: HitpayEnv = process.env as HitpayEnv,
): HitpayBootStatus {
  const mode = resolveHitpayMode(env.HITPAY_MODE);
  const { apiKey: keyNames, salt: saltNames } = credentialNames(mode);
  const hasApiKey = firstNonEmpty(env, keyNames) !== null;
  const hasSalt = firstNonEmpty(env, saltNames) !== null;
  const sharedVarsPresent =
    firstNonEmpty(env, ["HITPAY_API_KEY"]) !== null ||
    firstNonEmpty(env, ["HITPAY_SALT"]) !== null ||
    firstNonEmpty(env, ["HITPAY_WEBHOOK_SALT"]) !== null;
  return {
    mode,
    hasApiKey,
    hasSalt,
    ready: hasApiKey && hasSalt,
    environments: {
      sandbox: envPresence("sandbox", env),
      live: envPresence("live", env),
    },
    sharedVarsPresent,
  };
}


/**
 * Which environment did a verified webhook come from?
 *
 * A signature verified against HITPAY_LIVE_SALT / HITPAY_SANDBOX_SALT is
 * unambiguous. The shared HITPAY_SALT used to answer "unknown", and unknown
 * disabled the mode check entirely — a live-signed delivery could then settle
 * a sandbox-stamped order (or the reverse) with no human ever seeing it.
 *
 * The shared salt belongs to whichever environment the runtime is configured
 * for: the runbook requires mode and credentials to be set together, so the
 * only salt present is the one for the current mode. Binding it that way makes
 * the mode check fail closed (reconciliation, never auto-fulfilment) instead of
 * silently switching itself off. "unknown" now means only "no salt at all".
 */
export function webhookDeliveryMode(
  saltName: string | null,
  mode: HitpayMode = resolveHitpayMode(),
): HitpayMode | "unknown" {
  saltName = saltName ? saltName.replace(/#\d+$/, "") : saltName;
  if (
    saltName === "HITPAY_LIVE_SALT" ||
    saltName === "HITPAY_LIVE_STANDBY_SALT" ||
    saltName === "HITPAY_LIVE_WEBHOOK_SALT"
  ) {
    return "live";
  }
  if (
    saltName === "HITPAY_SANDBOX_SALT" ||
    saltName === "HITPAY_SANDBOX_STANDBY_SALT" ||
    saltName === "HITPAY_SANDBOX_WEBHOOK_SALT"
  ) {
    return "sandbox";
  }
  if (saltName === "HITPAY_SALT" || saltName === "HITPAY_WEBHOOK_SALT") return mode;
  return "unknown";
}

/**
 * FR-019-14: HitPay `expiry_date` is "YYYY-MM-DD HH:mm:ss" in SGT (UTC+8, no
 * DST). A payment page that never expires keeps a stale price and a stale
 * stock reservation alive; cap it at 60 minutes from now.
 */
export function hitpayExpiryDateFromNow(minutesFromNow = 60, now: Date = new Date()): string {
  const capped = Math.min(Math.max(Math.floor(minutesFromNow), 1), 60);
  const sgt = new Date(Math.floor((now.getTime() + capped * 60_000) / 1000) * 1000 + 8 * 3600_000);
  return sgt.toISOString().slice(0, 19).replace("T", " ");
}

/**
 * FR-019-13 / Phase B correction 6: the mode recorded on a row is the ONLY
 * mode its HitPay calls may use. A NULL (a row written before the column, or a
 * stamp that failed) is `mode_unknown`, never the ambient HITPAY_MODE — the
 * ambient value is how a live key ends up cancelling a sandbox subscription.
 */
export function requireStoredHitpayMode(raw: string | null | undefined): HitpayMode {
  const mode = (raw ?? "").trim().toLowerCase();
  if (mode === "live" || mode === "sandbox") return mode;
  throw new Error(
    "mode_unknown: this record has no recorded payment environment, so no HitPay call can be made safely. A human must confirm which environment it was created in.",
  );
}
