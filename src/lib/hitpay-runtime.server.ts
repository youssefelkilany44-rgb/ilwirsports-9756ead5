/**
 * C2-05 · the ONE HitPay runtime resolver.
 *
 * Every payment call site (store checkout, guest checkout, flex entry, club fees, membership billing, refunds,
 * webhook salts, webhook replay) resolves its mode and credentials here, not through scattered env reads.
 *
 * Order, per call:
 *   1. Mode:        the owner's settings row (hitpay_settings), else the HITPAY_MODE env var.
 *   2. Credentials: the Vault key AND salt for that mode, else the env pair for that mode (today's names).
 *                   Never a mix: a half-entered Vault pair is ignored and the env pair is used whole.
 *
 * Fail closed. An unreadable settings row or Vault read stops the payment, because falling back to the env
 * mode could charge a customer through the wrong account. The one exception: a function that is not deployed
 * yet (PGRST202 / 42883) falls back to env, so shipping this code before the migration keeps checkout working.
 *
 * Live is never served by the shared HITPAY_API_KEY / HITPAY_SALT names (see hitpay-mode.ts).
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  DEFAULT_PAYMENT_DOMAIN_RULES,
  type PaymentDomain,
  type PaymentDomainRules,
  type PaymentRail,
} from "@/lib/hitpay-settings.types";
import {
  hitpayApiBase,
  resolveEventWebhookSalts,
  resolveHitpayCredentials,
  resolveHitpayMode,
  resolveWebhookSalts,
  type HitpayEnv,
  type HitpayMode,
  type HitpaySaltCandidate,
} from "@/lib/hitpay-mode";

/** "record" = the environment a stored row was created in (verify, cancel, refund), never the ambient one. */
export type HitpayModeSource = "settings" | "env" | "record";
export type HitpayCredentialSource = "vault" | "env";

export interface HitpayRuntime {
  mode: HitpayMode;
  /** The live or sandbox API key. Server-only. Never log, return to a client, or put in an error. */
  apiKey: string;
  /** The webhook verification salt for the same mode. Server-only. */
  salt: string;
  modeSource: HitpayModeSource;
  credentialSource: HitpayCredentialSource;
}

export interface HitpayRuntimeDbError {
  message: string;
  code?: string;
}

/** The only database surface the resolver needs. Tests inject a fake; production uses the service-role client. */
export interface HitpayRuntimeDb {
  rpc(name: string, args?: Record<string, unknown>): Promise<{ data: unknown; error: HitpayRuntimeDbError | null }>;
}

export interface ResolveHitpayRuntimeOptions {
  env?: HitpayEnv;
  db?: HitpayRuntimeDb;
  /**
   * Pin the mode to the environment a stored record was created in (FR-019-13). When set, the settings row and
   * HITPAY_MODE are not read at all, so a verify or refund for a sandbox record can never reach the live host.
   */
  mode?: HitpayMode;
}

/** Thrown before any payment request is created. The message names variables and states, never values. */
export class HitpayNotReadyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "HitpayNotReadyError";
  }
}

const NOT_DEPLOYED_CODES = new Set(["PGRST202", "42883"]);

function isNotDeployedError(error: HitpayRuntimeDbError): boolean {
  if (error.code && NOT_DEPLOYED_CODES.has(error.code)) return true;
  return /could not find the function|function .* does not exist/i.test(error.message);
}

/** The production database surface: the service-role client. Used by every server call site. */
export function supabaseRuntimeDb(): HitpayRuntimeDb {
  return {
    rpc: async (name, args) => {
      const res = (await supabaseAdmin.rpc(name as never, (args ?? {}) as never)) as unknown as {
        data: unknown;
        error: HitpayRuntimeDbError | null;
      };
      return res;
    },
  };
}

async function readSettingsMode(db: HitpayRuntimeDb): Promise<HitpayMode | null> {
  const { data, error } = await db.rpc("hitpay_runtime_mode");
  if (error) {
    if (isNotDeployedError(error)) return null;
    throw new HitpayNotReadyError(
      "HitPay settings could not be read, so checkout stopped before any payment was created. Try again in a minute.",
    );
  }
  if (data === null || data === undefined) return null;
  if (data === "sandbox" || data === "live") return data;
  throw new HitpayNotReadyError(
    "HitPay settings returned an unknown mode, so checkout stopped before any payment was created.",
  );
}

async function readVaultPair(db: HitpayRuntimeDb, mode: HitpayMode): Promise<{ apiKey: string; salt: string } | null> {
  const { data, error } = await db.rpc("hitpay_runtime_credentials", { p_mode: mode });
  if (error) {
    if (isNotDeployedError(error)) return null;
    throw new HitpayNotReadyError(
      "HitPay credentials could not be read from the secure store, so checkout stopped before any payment was created.",
    );
  }
  if (!data || typeof data !== "object") return null;
  const row = data as { api_key?: unknown; salt?: unknown };
  if (typeof row.api_key !== "string" || typeof row.salt !== "string") return null;
  const apiKey = row.api_key.trim();
  const salt = row.salt.trim();
  if (!apiKey || !salt) return null;
  return { apiKey, salt };
}

/**
 * The current mode only: the owner's settings row, else HITPAY_MODE. Used to stamp NEW rows and to compare an
 * existing row against the current environment. It reads no credentials, so a missing key cannot stop a stamp.
 */
export async function resolveHitpayCurrentMode(
  options: Pick<ResolveHitpayRuntimeOptions, "env" | "db"> = {},
): Promise<{ mode: HitpayMode; modeSource: HitpayModeSource }> {
  const env = options.env ?? (process.env as HitpayEnv);
  const db = options.db ?? supabaseRuntimeDb();
  const settingsMode = await readSettingsMode(db);
  return {
    mode: settingsMode ?? resolveHitpayMode(env.HITPAY_MODE),
    modeSource: settingsMode ? "settings" : "env",
  };
}

/**
 * Resolve the mode and credentials for one HitPay call. Reads the database on every call on purpose: a mode
 * switch by the owner must take effect on the next payment, not after a cache expires.
 */
export async function resolveHitpayRuntime(options: ResolveHitpayRuntimeOptions = {}): Promise<HitpayRuntime> {
  const env = options.env ?? (process.env as HitpayEnv);
  const db = options.db ?? supabaseRuntimeDb();

  let mode: HitpayMode;
  let modeSource: HitpayModeSource;
  if (options.mode) {
    mode = options.mode;
    modeSource = "record";
  } else {
    ({ mode, modeSource } = await resolveHitpayCurrentMode({ env, db }));
  }

  const vault = await readVaultPair(db, mode);
  if (vault) {
    return { mode, apiKey: vault.apiKey, salt: vault.salt, modeSource, credentialSource: "vault" };
  }

  const fromEnv = resolveHitpayCredentials(mode, env);
  if (!fromEnv.ok) {
    throw new HitpayNotReadyError(
      `HitPay is in ${mode} mode but has no ${fromEnv.missing.join(" and no ")} configured. ` +
        `Checkout stopped before creating a payment request. Add the ${mode} key and salt in admin payments.`,
    );
  }
  return { mode, apiKey: fromEnv.apiKey, salt: fromEnv.salt, modeSource, credentialSource: "env" };
}

/**
 * Vault salt for one mode, as a candidate named like its env twin (HITPAY_<MODE>_SALT). The name is a logical
 * label used by webhookDeliveryMode(); it never carries the value.
 */
async function readVaultSaltCandidate(db: HitpayRuntimeDb, mode: HitpayMode): Promise<HitpaySaltCandidate | null> {
  const pair = await readVaultPair(db, mode);
  return pair ? { name: mode === "live" ? "HITPAY_LIVE_SALT" : "HITPAY_SANDBOX_SALT", value: pair.salt } : null;
}

/** Two entries holding the same secret are one candidate. The first occurrence keeps its name. */
function dedupeSaltCandidates(list: HitpaySaltCandidate[]): HitpaySaltCandidate[] {
  const byValue = new Map<string, HitpaySaltCandidate>();
  for (const candidate of list) {
    if (!byValue.has(candidate.value)) byValue.set(candidate.value, candidate);
  }
  return [...byValue.values()];
}

/**
 * Salts for a delivery signed with the API-key salt. Order: the current mode's Vault salt, then the env salts in
 * hitpay-mode's order, then the other mode's Vault salt. The other mode is kept on purpose, so a delivery for an
 * order created before a cutover still verifies. Whether the ORDER may move is enforced separately.
 */
async function apiKeySaltCandidates(
  env: HitpayEnv,
  db: HitpayRuntimeDb,
  mode: HitpayMode,
): Promise<HitpaySaltCandidate[]> {
  const other: HitpayMode = mode === "live" ? "sandbox" : "live";
  const vaultCurrent = await readVaultSaltCandidate(db, mode);
  const vaultOther = await readVaultSaltCandidate(db, other);
  return dedupeSaltCandidates([
    ...(vaultCurrent ? [vaultCurrent] : []),
    ...resolveWebhookSalts(mode, env),
    ...(vaultOther ? [vaultOther] : []),
  ]);
}

/** Every salt a dashboard-signed API-key delivery may legitimately carry (C2-05). */
export async function resolveWebhookSaltCandidates(
  options: Pick<ResolveHitpayRuntimeOptions, "env" | "db"> = {},
): Promise<HitpaySaltCandidate[]> {
  const env = options.env ?? (process.env as HitpayEnv);
  const db = options.db ?? supabaseRuntimeDb();
  const { mode } = await resolveHitpayCurrentMode({ env, db });
  return apiKeySaltCandidates(env, db, mode);
}

/**
 * Salts for header-signed event deliveries: the per-endpoint webhook salts first (hitpay-mode's order), then the
 * API-key salts including Vault. Same order and fail-closed behaviour as the API-key list.
 */
export async function resolveEventWebhookSaltCandidates(
  options: Pick<ResolveHitpayRuntimeOptions, "env" | "db"> = {},
): Promise<HitpaySaltCandidate[]> {
  const env = options.env ?? (process.env as HitpayEnv);
  const db = options.db ?? supabaseRuntimeDb();
  const { mode } = await resolveHitpayCurrentMode({ env, db });
  const perEndpoint = resolveEventWebhookSalts(mode, env);
  const apiKeys = await apiKeySaltCandidates(env, db, mode);
  return dedupeSaltCandidates([...perEndpoint, ...apiKeys]);
}

export type HitpayLiveProbeResult = { ok: true } | { ok: false; reason: string };

const HITPAY_PROBE_TIMEOUT_MS = 8_000;

/**
 * Connectivity check for the LIVE host, run by the server before the owner's switch to live is recorded.
 * Key-only: the key travels in a header, never in the URL, and no response body is returned to the caller.
 * The exact probe endpoint is UNVERIFIED against a live key until the owner's first real switch.
 */
export interface PaymentRailRuntime {
  hitpayEnabled: boolean;
  whatsappEnabled: boolean;
  duitnowEnabled: boolean;
  domainRules: PaymentDomainRules;
}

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

/** Read-only rail state for checkout. The settings row is the authority; a missing row falls back to defaults. */
export async function resolvePaymentRailSettings(
  options: Pick<ResolveHitpayRuntimeOptions, "db"> = {},
): Promise<PaymentRailRuntime> {
  const db = options.db ?? supabaseRuntimeDb();
  const { data, error } = await db.rpc("hitpay_admin_settings_view");
  if (error) {
    if (isNotDeployedError(error)) {
      return {
        hitpayEnabled: true,
        whatsappEnabled: false,
        duitnowEnabled: false,
        domainRules: DEFAULT_PAYMENT_DOMAIN_RULES,
      };
    }
    throw new HitpayNotReadyError(
      "Payment rail settings could not be read, so checkout stopped before creating a payment.",
    );
  }
  const row = (data ?? {}) as Record<string, unknown>;
  return {
    hitpayEnabled: row.hitpay_enabled !== false,
    whatsappEnabled: row.whatsapp_enabled === true,
    duitnowEnabled: row.duitnow_enabled !== false,
    domainRules: parseDomainRules(row.domain_rules),
  };
}

export function railEnabled(
  settings: PaymentRailRuntime,
  domain: PaymentDomain,
  rail: PaymentRail,
): boolean {
  const global = rail === "hitpay" ? settings.hitpayEnabled : rail === "whatsapp" ? settings.whatsappEnabled : settings.duitnowEnabled;
  return global && settings.domainRules[domain]?.[rail] === true;
}

export async function probeHitpayLiveKey(
  apiKey: string,
  fetchFn: typeof fetch = fetch,
): Promise<HitpayLiveProbeResult> {
  try {
    const res = await fetchFn(`${hitpayApiBase("live")}/v1/payment-requests?limit=1`, {
      method: "GET",
      headers: { "X-BUSINESS-API-KEY": apiKey, Accept: "application/json" },
      signal: AbortSignal.timeout(HITPAY_PROBE_TIMEOUT_MS),
    });
    if (res.ok) return { ok: true };
    if (res.status === 401 || res.status === 403) {
      return { ok: false, reason: "HitPay rejected this live key. Copy the live API key again from the HitPay dashboard." };
    }
    return { ok: false, reason: `HitPay answered with status ${res.status}. Try again in a minute.` };
  } catch {
    return { ok: false, reason: "HitPay could not be reached from the server. Try again in a minute." };
  }
}
