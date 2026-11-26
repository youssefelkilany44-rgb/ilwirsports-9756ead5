/**
 * C2-05 + Spec 028 T011 · the ONE HitPay runtime resolver.
 *
 * Every payment call site (store checkout, guest checkout, flex entry, club fees, membership billing, refunds,
 * webhook salts, webhook replay) resolves its mode and credentials here, not through scattered env reads.
 *
 * Order, per call:
 *   1. Mode:        the owner's settings row (hitpay_settings), else the HITPAY_MODE env var.
 *   2. Credentials: the Vault key AND salt (+ optional standby_salt) for that mode, else the env pair for that mode.
 *                   Never a mix: a half-entered Vault pair is ignored and the env pair is used whole.
 *
 * Fail closed. Live is never served by the shared HITPAY_API_KEY / HITPAY_SALT names or sandbox fallback.
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  isHitpayOnlyDomain,
  PAYMENT_DOMAINS,
  PAYMENT_RAILS,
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

export type HitpayModeSource = "settings" | "env" | "record";
export type HitpayCredentialSource = "vault" | "env";

export interface HitpayRuntime {
  mode: HitpayMode;
  /** Base URL for the resolved mode (`https://api.sandbox.hit-pay.com` or `https://api.hit-pay.com`). */
  apiBase: string;
  /** The live or sandbox API key. Server-only. Never log, return to a client, or put in an error. */
  apiKey: string;
  /** Active webhook verification salt for the same mode. Server-only. */
  salt: string;
  /** Active salt followed by optional standby salt for zero-downtime rotation (Spec 028 T011/T012). */
  salts: [string, ...string[]];
  modeSource: HitpayModeSource;
  credentialSource: HitpayCredentialSource;
}

export interface HitpayRuntimeDbError {
  message: string;
  code?: string;
}

export interface HitpayRuntimeDb {
  rpc(name: string, args?: Record<string, unknown>): Promise<{ data: unknown; error: HitpayRuntimeDbError | null }>;
}

export interface ResolveHitpayRuntimeOptions {
  env?: HitpayEnv;
  db?: HitpayRuntimeDb;
  mode?: HitpayMode;
}

export class HitpayNotReadyError extends Error {
  readonly code = "hitpay_not_configured";
  constructor(message: string) {
    super(message.startsWith("[hitpay_not_configured]") ? message : `[hitpay_not_configured] ${message}`);
    this.name = "HitpayNotReadyError";
  }
}

const NOT_DEPLOYED_CODES = new Set(["PGRST202", "42883"]);

function isNotDeployedError(error: HitpayRuntimeDbError): boolean {
  if (error.code && NOT_DEPLOYED_CODES.has(error.code)) return true;
  return /could not find the function|function .* does not exist/i.test(error.message);
}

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

async function readVaultPair(
  db: HitpayRuntimeDb,
  mode: HitpayMode,
): Promise<{ apiKey: string; salt: string; standbySalt: string | null } | null> {
  const { data, error } = await db.rpc("hitpay_runtime_credentials", { p_mode: mode });
  if (error) {
    if (isNotDeployedError(error)) return null;
    throw new HitpayNotReadyError(
      "HitPay credentials could not be read from the secure store, so checkout stopped before any payment was created.",
    );
  }
  if (!data || typeof data !== "object") return null;
  const row = data as { api_key?: unknown; salt?: unknown; standby_salt?: unknown };
  if (typeof row.api_key !== "string" || typeof row.salt !== "string") return null;
  const apiKey = row.api_key.trim();
  const salt = row.salt.trim();
  if (!apiKey || !salt) return null;
  const standbyRaw = typeof row.standby_salt === "string" ? row.standby_salt.trim() : "";
  const standbySalt = standbyRaw && standbyRaw !== salt ? standbyRaw : null;
  return { apiKey, salt, standbySalt };
}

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

  const apiBase = hitpayApiBase(mode);
  const vault = await readVaultPair(db, mode);
  if (vault) {
    const salts: [string, ...string[]] = vault.standbySalt ? [vault.salt, vault.standbySalt] : [vault.salt];
    return {
      mode,
      apiBase,
      apiKey: vault.apiKey,
      salt: vault.salt,
      salts,
      modeSource,
      credentialSource: "vault",
    };
  }

  const fromEnv = resolveHitpayCredentials(mode, env);
  if (!fromEnv.ok) {
    throw new HitpayNotReadyError(
      `HitPay is in ${mode} mode but has no ${fromEnv.missing.join(" and no ")} configured. ` +
        `Checkout stopped before creating a payment request. Add the ${mode} key and salt in admin payments.`,
    );
  }
  const standbyEnvName = mode === "live" ? "HITPAY_LIVE_STANDBY_SALT" : "HITPAY_SANDBOX_STANDBY_SALT";
  const standbyEnv = (env[standbyEnvName] ?? "").trim();
  const salts: [string, ...string[]] =
    standbyEnv && standbyEnv !== fromEnv.salt ? [fromEnv.salt, standbyEnv] : [fromEnv.salt];

  return {
    mode,
    apiBase,
    apiKey: fromEnv.apiKey,
    salt: fromEnv.salt,
    salts,
    modeSource,
    credentialSource: "env",
  };
}

async function readVaultSaltCandidates(db: HitpayRuntimeDb, mode: HitpayMode): Promise<HitpaySaltCandidate[]> {
  const pair = await readVaultPair(db, mode);
  if (!pair) return [];
  const activeName = mode === "live" ? "HITPAY_LIVE_SALT" : "HITPAY_SANDBOX_SALT";
  const standbyName = mode === "live" ? "HITPAY_LIVE_STANDBY_SALT" : "HITPAY_SANDBOX_STANDBY_SALT";
  const out: HitpaySaltCandidate[] = [{ name: activeName, value: pair.salt }];
  if (pair.standbySalt) {
    out.push({ name: standbyName, value: pair.standbySalt });
  }
  return out;
}

function dedupeSaltCandidates(list: HitpaySaltCandidate[]): HitpaySaltCandidate[] {
  const byValue = new Map<string, HitpaySaltCandidate>();
  for (const candidate of list) {
    if (!byValue.has(candidate.value)) byValue.set(candidate.value, candidate);
  }
  return [...byValue.values()];
}

async function apiKeySaltCandidates(
  env: HitpayEnv,
  db: HitpayRuntimeDb,
  mode: HitpayMode,
): Promise<HitpaySaltCandidate[]> {
  const other: HitpayMode = mode === "live" ? "sandbox" : "live";
  const vaultCurrent = await readVaultSaltCandidates(db, mode);
  const vaultOther = await readVaultSaltCandidates(db, other);
  return dedupeSaltCandidates([
    ...vaultCurrent,
    ...resolveWebhookSalts(mode, env),
    ...vaultOther,
  ]);
}

export async function resolveWebhookSaltCandidates(
  options: Pick<ResolveHitpayRuntimeOptions, "env" | "db"> = {},
): Promise<HitpaySaltCandidate[]> {
  const env = options.env ?? (process.env as HitpayEnv);
  const db = options.db ?? supabaseRuntimeDb();
  const { mode } = await resolveHitpayCurrentMode({ env, db });
  return apiKeySaltCandidates(env, db, mode);
}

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

/** Membership event signatures require a unique, explicit environment.
 * Keep un-deduplicated candidates so a cross-mode or shared-salt collision
 * cannot become authorization through the general Store resolver's dedupe.
 */
export async function membershipWebhookSaltEvidence(options: Pick<ResolveHitpayRuntimeOptions,"env"|"db"> = {}) {
  const env=options.env??(process.env as HitpayEnv);
  const db=options.db??supabaseRuntimeDb();
  const out:{mode:HitpayMode|"unknown";value:string;endpoint:boolean}[]=[];
  for(const mode of ["sandbox","live"] as const){
    const prefix=mode==="sandbox"?"HITPAY_SANDBOX_":"HITPAY_LIVE_";
    const values=env[prefix+"WEBHOOK_SALT" as keyof HitpayEnv];
    for(const value of String(values??"").split(/[\s,;]+/).map(x=>x.trim()).filter(Boolean))
      out.push({mode,value,endpoint:true});
    for(const key of [prefix+"SALT",prefix+"STANDBY_SALT"]){
      const value=String(env[key as keyof HitpayEnv]??"").trim();
      if(value)out.push({mode,value,endpoint:false});
    }
    for(const candidate of await readVaultSaltCandidates(db,mode))out.push({mode,value:candidate.value,endpoint:false});
  }
  // A shared alias is not proof of environment, even if ambient mode is known.
  for(const key of ["HITPAY_SALT","HITPAY_WEBHOOK_SALT"])
    for(const value of String(env[key as keyof HitpayEnv]??"").split(/[\s,;]+/).map(x=>x.trim()).filter(Boolean))
      out.push({mode:"unknown",value,endpoint:false});
  return out;
}

export type HitpayLiveProbeResult = { ok: true } | { ok: false; reason: string };

const HITPAY_PROBE_TIMEOUT_MS = 8_000;

export interface PaymentRailRuntime {
  hitpayEnabled: boolean;
  whatsappEnabled: boolean;
  duitnowEnabled: boolean;
  hitpayReady: boolean;
  whatsappReady: boolean;
  duitnowReady: boolean;
  /** Configuration presence is independent of the owner master switch. Not proof of provider settlement. */
  hitpayConfigured: boolean;
  whatsappConfigured: boolean;
  duitnowConfigured: boolean;
  domainRules: PaymentDomainRules;
}

function parseDomainRules(raw: unknown): PaymentDomainRules {
  const source = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const out = {} as PaymentDomainRules;
  for (const domain of PAYMENT_DOMAINS) {
    if (isHitpayOnlyDomain(domain)) {
      out[domain] = { hitpay: true, whatsapp: false, duitnow: false };
      continue;
    }
    const row = source[domain];
    const rails = row && typeof row === "object" ? (row as Record<string, unknown>) : {};
    out[domain] = {
      // Stored, explicit true is required. Missing/malformed policy cannot
      // silently reactivate a disabled product or payment domain.
      hitpay: rails.hitpay === true,
      whatsapp: rails.whatsapp === true,
      duitnow: rails.duitnow === true,
    };
  }
  return out;
}

function computeWhatsAppReady(enabled: boolean, rawNumber: unknown): boolean {
  if (!enabled || typeof rawNumber !== "string") return false;
  const digits = rawNumber.replace(/\D/g, "");
  return digits.length >= 10 && digits.length <= 15;
}

function computeDuitNowReady(
  enabled: boolean,
  qrImageUrl: unknown,
  qrVerifiedAt: unknown,
  accountName: unknown,
): boolean {
  if (!enabled) return false;
  if (typeof qrImageUrl !== "string" || qrImageUrl.trim().length === 0) return false;
  if (typeof accountName !== "string" || accountName.trim().length === 0) return false;
  return typeof qrVerifiedAt === "string" && Number.isFinite(Date.parse(qrVerifiedAt));
}

export async function resolvePaymentRailSettings(
  options: Pick<ResolveHitpayRuntimeOptions, "db" | "env"> = {},
): Promise<PaymentRailRuntime> {
  const db = options.db ?? supabaseRuntimeDb();
  const env = options.env ?? (process.env as HitpayEnv);
  const { data, error } = await db.rpc("hitpay_admin_settings_view");
  // Credential fallback and payment permission are different contracts.
  // A missing settings migration/row is not authorization to open a payment.
  if (error || !data || typeof data !== "object" || Array.isArray(data)) {
    throw new HitpayNotReadyError(
      "Payment rail settings could not be read, so checkout stopped before creating a payment.",
    );
  }
  const row = data as Record<string, unknown>;
  if (row.mode !== "live" && row.mode !== "sandbox") {
    throw new HitpayNotReadyError("Payment rail settings have no verified environment.");
  }
  const hitpayEnabled = row.hitpay_enabled === true;
  const whatsappEnabled = row.whatsapp_enabled === true;
  const duitnowEnabled = row.duitnow_enabled === true;
  const mode: HitpayMode = row.mode;
  const slots = row.slots && typeof row.slots === "object" ? (row.slots as Record<string, unknown>) : {};
  const hasLiveVault = Boolean(slots.live_api_key && slots.live_salt);
  const hasSandboxVault = Boolean(slots.sandbox_api_key && slots.sandbox_salt);
  const envCreds = resolveHitpayCredentials(mode, env);
  const hitpayConfigured = mode === "live" ? hasLiveVault || envCreds.ok : hasSandboxVault || envCreds.ok;
  const hitpayReady = hitpayEnabled && hitpayConfigured;

  const duitnowConfigured = computeDuitNowReady(
    true,
    row.duitnow_qr_image_url,
    row.duitnow_qr_verified_at,
    row.duitnow_account_name,
  );
  const whatsappConfigured = computeWhatsAppReady(true, row.whatsapp_number);
  const whatsappReady = whatsappEnabled && whatsappConfigured;
  const duitnowReady = duitnowEnabled && duitnowConfigured;

  return {
    hitpayEnabled,
    whatsappEnabled,
    duitnowEnabled,
    hitpayReady,
    whatsappReady,
    duitnowReady,
    hitpayConfigured,whatsappConfigured,duitnowConfigured,
    domainRules: parseDomainRules(row.domain_rules),
  };
}

export function railEnabled(
  settings: PaymentRailRuntime,
  domain: PaymentDomain,
  rail: PaymentRail,
): boolean {
  if (isHitpayOnlyDomain(domain) && rail !== "hitpay") return false;
  const enabled=rail==="hitpay"?settings.hitpayEnabled:rail==="whatsapp"?settings.whatsappEnabled:settings.duitnowEnabled;
  if (enabled !== true) return false;
  const ready =
    rail === "hitpay"
      ? settings.hitpayReady
      : rail === "whatsapp"
        ? settings.whatsappReady
        : settings.duitnowReady;
  if (isHitpayOnlyDomain(domain)) return ready === true;
  return ready === true && settings.domainRules[domain]?.[rail] === true;
}

export interface HitpayCredentialPresence {
  mode: HitpayMode;
  hasApiKey: boolean;
  hasSalt: boolean;
  ready: boolean;
  sharedVarsPresent: boolean;
  /** A half-entered Vault pair is ignored at runtime; say so instead of implying readiness. */
  vaultPartial: boolean;
  source: "vault" | "env" | "none";
  environments: {
    sandbox: { apiKey: boolean; salt: boolean; webhookSalt: boolean; source: "vault" | "env" | "none" };
    live: { apiKey: boolean; salt: boolean; webhookSalt: boolean; source: "vault" | "env" | "none" };
  };
}

function envHas(env: HitpayEnv, names: string[]): boolean {
  const record = env as Record<string, string | undefined>;
  return names.some((name) => Boolean(record[name] && String(record[name]).trim()));
}

function slotSet(slots: Record<string, unknown>, name: string): boolean {
  const value = slots[name];
  if (value === null || value === undefined || value === false) return false;
  // The admin RPC returns { last4, set_at, set_by } for a set slot.
  if (typeof value === "object") return true;
  return Boolean(value);
}

/**
 * Merge the Vault slot metadata with the environment names for the health view.
 *
 * The runtime resolves a credential PAIR whole: a half-entered Vault pair is
 * ignored and the environment pair is used instead. The ready flag follows that
 * rule; hasApiKey / hasSalt remain individual presence facts so the owner can
 * see exactly which half is missing.
 */
export function mergeHitpayCredentialPresence(
  mode: HitpayMode,
  slots: Record<string, unknown>,
  env: HitpayEnv = process.env as HitpayEnv,
): HitpayCredentialPresence {
  const sandboxVault = {
    apiKey: slotSet(slots, "sandbox_api_key"),
    salt: slotSet(slots, "sandbox_salt"),
    webhookSalt: envHas(env, ["HITPAY_SANDBOX_WEBHOOK_SALT", "HITPAY_WEBHOOK_SALT"]),
  };
  const liveVault = {
    apiKey: slotSet(slots, "live_api_key"),
    salt: slotSet(slots, "live_salt"),
    webhookSalt: envHas(env, ["HITPAY_LIVE_WEBHOOK_SALT"]),
  };
  const sandboxEnvKey = envHas(env, ["HITPAY_SANDBOX_API_KEY", "HITPAY_API_KEY"]);
  const sandboxEnvSalt = envHas(env, ["HITPAY_SANDBOX_SALT", "HITPAY_SALT"]);
  const liveEnvKey = envHas(env, ["HITPAY_LIVE_API_KEY"]);
  const liveEnvSalt = envHas(env, ["HITPAY_LIVE_SALT"]);

  const sandboxSource: "vault" | "env" | "none" =
    sandboxVault.apiKey && sandboxVault.salt
      ? "vault"
      : sandboxEnvKey && sandboxEnvSalt
        ? "env"
        : "none";
  const liveSource: "vault" | "env" | "none" =
    liveVault.apiKey && liveVault.salt ? "vault" : liveEnvKey && liveEnvSalt ? "env" : "none";

  const active = mode === "live" ? liveVault : sandboxVault;
  const activeEnvKey = mode === "live" ? liveEnvKey : sandboxEnvKey;
  const activeEnvSalt = mode === "live" ? liveEnvSalt : sandboxEnvSalt;
  const activeVaultPair = active.apiKey && active.salt;
  const activeEnvPair = activeEnvKey && activeEnvSalt;

  return {
    mode,
    hasApiKey: active.apiKey || activeEnvKey,
    hasSalt: active.salt || activeEnvSalt,
    ready: activeVaultPair || activeEnvPair,
    sharedVarsPresent: envHas(env, ["HITPAY_API_KEY", "HITPAY_SALT", "HITPAY_WEBHOOK_SALT"]),
    vaultPartial: (active.apiKey || active.salt) && !activeVaultPair,
    source: activeVaultPair ? "vault" : activeEnvPair ? "env" : "none",
    environments: {
      sandbox: {
        apiKey: sandboxVault.apiKey || sandboxEnvKey,
        salt: sandboxVault.salt || sandboxEnvSalt,
        webhookSalt: sandboxVault.webhookSalt,
        source: sandboxSource,
      },
      live: {
        apiKey: liveVault.apiKey || liveEnvKey,
        salt: liveVault.salt || liveEnvSalt,
        webhookSalt: liveVault.webhookSalt,
        source: liveSource,
      },
    },
  };
}

export async function resolveHitpayCredentialPresence(
  options: Pick<ResolveHitpayRuntimeOptions, "db" | "env"> = {},
): Promise<HitpayCredentialPresence> {
  const db = options.db ?? supabaseRuntimeDb();
  const env = options.env ?? (process.env as HitpayEnv);
  const envMode = resolveHitpayMode(env.HITPAY_MODE);
  try {
    const { data, error } = await db.rpc("hitpay_admin_settings_view");
    if (error) return mergeHitpayCredentialPresence(envMode, {}, env);
    const row = (data ?? {}) as Record<string, unknown>;
    const slots =
      row.slots && typeof row.slots === "object" ? (row.slots as Record<string, unknown>) : {};
    const mode: HitpayMode =
      row.mode === "live" ? "live" : row.mode === "sandbox" ? "sandbox" : envMode;
    return mergeHitpayCredentialPresence(mode, slots, env);
  } catch {
    return mergeHitpayCredentialPresence(envMode, {}, env);
  }
}

/**
 * Resolve the effective ready payment rails for a domain from the projection/settings row (Spec 028 T011).
 */
export async function resolveDomainRails(
  domain: PaymentDomain,
  options: Pick<ResolveHitpayRuntimeOptions, "db" | "env"> = {},
): Promise<PaymentRail[]> {
  const settings = await resolvePaymentRailSettings(options);
  return PAYMENT_RAILS.filter((rail) => railEnabled(settings, domain, rail));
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
