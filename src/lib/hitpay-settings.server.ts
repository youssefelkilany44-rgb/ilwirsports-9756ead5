/**
 * C2-05 + Spec 028 T010/T016 · admin HitPay & multi-rail payment settings core
 * (dependency-injected, no network, no client import).
 *
 * Rules enforced:
 *  - Every action runs the admin guard first. A refused guard makes no database call.
 *  - Keys and salts are WRITE-ONLY. No function returns a stored secret value.
 *  - LIVE needs the exact confirmation phrase, saved live key + salt, and a passing live probe.
 *  - Memberships and Boost XP are permanently locked to HitPay only (Amendment A2).
 */
import { brandedUrl } from "@/lib/routes";
import {
  resolveHitpayCredentials,
  resolveHitpayMode,
  type HitpayEnv,
  type HitpayMode,
} from "@/lib/hitpay-mode";
import type {
  HitpayLiveProbeResult,
  HitpayRuntimeDb,
  HitpayRuntimeDbError,
} from "@/lib/hitpay-runtime.server";
import {
  DEFAULT_PAYMENT_DOMAIN_RULES,
  HITPAY_GO_LIVE_LEGACY_PHRASE,
  HITPAY_GO_LIVE_PHRASE,
  HITPAY_SETTINGS_SLOTS,
  HITPAY_WEBHOOK_PATH,
  isHitpayOnlyDomain,
  PAYMENT_DOMAINS,
  PAYMENT_RAILS,
  type HitpayAdminSettingsView,
  type HitpayAdminSlotView,
  type HitpaySettingsSlot,
  type HitpayWebhookDeliveryView,
  type PaymentDomain,
  type PaymentDomainRules,
  type PaymentRail,
  type StoreDuitNowQrHistoryItem,
} from "@/lib/hitpay-settings.types";

export {
  HITPAY_GO_LIVE_LEGACY_PHRASE,
  HITPAY_GO_LIVE_PHRASE,
  HITPAY_SETTINGS_SLOTS,
  HITPAY_WEBHOOK_PATH,
};
export type {
  HitpayAdminSettingsView,
  HitpayAdminSlotView,
  HitpaySettingsSlot,
  HitpayWebhookDeliveryView,
};

const RECENT_DELIVERY_LIMIT = 5;

export interface HitpayWebhookDeliveryRow {
  created_at: string;
  event_type: string | null;
  signature_valid: boolean | null;
  http_status: number | null;
}

export interface HitpaySettingsDeps {
  env: HitpayEnv;
  assertAdmin(userId: string): Promise<void>;
  db: HitpayRuntimeDb;
  selectRecentWebhookDeliveries(limit: number): Promise<HitpayWebhookDeliveryRow[]>;
  resolveDisplayNames(userIds: string[]): Promise<Record<string, string>>;
  probeLiveKey(apiKey: string): Promise<HitpayLiveProbeResult>;
  selectDuitNowQrHistory?(): Promise<StoreDuitNowQrHistoryItem[]>;
}

export class HitpayAdminError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
    this.name = "HitpayAdminError";
  }
}

const DB_REFUSALS: Record<string, { code: string; message: string }> = {
  HITPAY_SLOT_INVALID: {
    code: "SLOT_INVALID",
    message: "Choose one of the six HitPay credential slots.",
  },
  HITPAY_SECRET_INVALID: {
    code: "SECRET_INVALID",
    message:
      "That does not look like a HitPay key or salt. Copy it again from the HitPay dashboard, with no spaces.",
  },
  HITPAY_ACTOR_REQUIRED: { code: "ACTOR_REQUIRED", message: "Sign in again, then retry." },
  HITPAY_MODE_INVALID: { code: "MODE_INVALID", message: "Choose sandbox or live." },
  HITPAY_LIVE_CHECK_REQUIRED: {
    code: "LIVE_CHECK_REQUIRED",
    message: "Run the live connectivity check before switching to live.",
  },
  HITPAY_LIVE_KEYS_MISSING: {
    code: "LIVE_KEYS_MISSING",
    message: "Save both the live API key and the live salt first.",
  },
  rail_not_allowed_for_domain: {
    code: "rail_not_allowed_for_domain",
    message:
      "[rail_not_allowed_for_domain] Memberships and Boost XP are paid online via HitPay only — manual rails cannot be enabled for this domain.",
  },
};

function mapDbRefusal(
  error: HitpayRuntimeDbError,
  fallback: { code: string; message: string },
): HitpayAdminError {
  const known = Object.keys(DB_REFUSALS).find((token) => error.message.includes(token));
  if (known) return new HitpayAdminError(DB_REFUSALS[known].code, DB_REFUSALS[known].message);
  return new HitpayAdminError(fallback.code, fallback.message);
}

function parseSlot(slot: string): HitpaySettingsSlot {
  if ((HITPAY_SETTINGS_SLOTS as readonly string[]).includes(slot))
    return slot as HitpaySettingsSlot;
  throw new HitpayAdminError("SLOT_INVALID", "Choose one of the six HitPay credential slots.");
}

function parseMode(mode: string): HitpayMode {
  if (mode === "sandbox" || mode === "live") return mode;
  throw new HitpayAdminError("MODE_INVALID", "Choose sandbox or live.");
}

interface RawSlot {
  last4?: unknown;
  set_at?: unknown;
  set_by?: unknown;
}

interface RawView {
  mode?: unknown;
  mode_updated_at?: unknown;
  mode_updated_by?: unknown;
  hitpay_enabled?: unknown;
  whatsapp_enabled?: unknown;
  duitnow_enabled?: unknown;
  whatsapp_number?: unknown;
  duitnow_qr_image_url?: unknown;
  duitnow_account_name?: unknown;
  duitnow_account_number?: unknown;
  duitnow_qr_verified_at?: unknown;
  duitnow_qr_merchant_name?: unknown;
  sandbox_webhook_url?: unknown;
  live_webhook_url?: unknown;
  domain_rules?: unknown;
  slots?: Record<string, RawSlot>;
}

const asString = (value: unknown): string | null =>
  typeof value === "string" && value.trim().length > 0 ? value.trim() : null;

export function maskAccountNumber(raw: unknown): string | null {
  const str = asString(raw);
  if (!str) return null;
  if (str.startsWith("****")) return str;
  const digits = str.replace(/\s+/g, "");
  if (digits.length <= 4) return `****${digits}`;
  return `****${digits.slice(-4)}`;
}

export function normalizeDomainRules(raw: unknown): PaymentDomainRules {
  const source = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const out = {} as PaymentDomainRules;
  for (const domain of PAYMENT_DOMAINS) {
    if (isHitpayOnlyDomain(domain)) {
      out[domain] = { hitpay: true, whatsapp: false, duitnow: false };
      continue;
    }
    const row = source[domain];
    const defaults = DEFAULT_PAYMENT_DOMAIN_RULES[domain];
    const rails = row && typeof row === "object" ? (row as Record<string, unknown>) : {};
    out[domain] = {
      hitpay: typeof rails.hitpay === "boolean" ? rails.hitpay : defaults.hitpay,
      whatsapp: typeof rails.whatsapp === "boolean" ? rails.whatsapp : defaults.whatsapp,
      duitnow: typeof rails.duitnow === "boolean" ? rails.duitnow : defaults.duitnow,
    };
  }
  return out;
}

function buildSlots(
  raw: Record<string, RawSlot>,
  names: Record<string, string>,
): Record<HitpaySettingsSlot, HitpayAdminSlotView> {
  const out = {} as Record<HitpaySettingsSlot, HitpayAdminSlotView>;
  for (const slot of HITPAY_SETTINGS_SLOTS) {
    const row = raw[slot];
    const setBy = asString(row?.set_by);
    out[slot] = {
      set: Boolean(row),
      last4: row ? asString(row.last4) : null,
      setAt: row ? asString(row.set_at) : null,
      setBy: setBy ? (names[setBy] ?? null) : null,
    };
  }
  return out;
}

export async function getHitpayAdminView(
  deps: HitpaySettingsDeps,
  actorId: string,
): Promise<HitpayAdminSettingsView> {
  await deps.assertAdmin(actorId);
  const { data, error } = await deps.db.rpc("hitpay_admin_settings_view");
  if (error) {
    throw new HitpayAdminError(
      "VIEW_UNAVAILABLE",
      "[settings_unavailable] HitPay settings could not be loaded — try again in a minute.",
    );
  }
  const raw = (data ?? {}) as RawView;
  const rawSlots = raw.slots ?? {};
  const modeUpdatedBy = asString(raw.mode_updated_by);
  const slotActors = Object.values(rawSlots)
    .map((row) => asString(row?.set_by))
    .filter((id): id is string => Boolean(id));
  const actorIds = [...new Set([...(modeUpdatedBy ? [modeUpdatedBy] : []), ...slotActors])];
  const names = actorIds.length > 0 ? await deps.resolveDisplayNames(actorIds) : {};

  const settingsMode = raw.mode === "live" || raw.mode === "sandbox" ? raw.mode : null;
  const effectiveMode: HitpayMode = settingsMode ?? resolveHitpayMode(deps.env.HITPAY_MODE);
  const slots = buildSlots(rawSlots, names);
  const deliveries = await deps.selectRecentWebhookDeliveries(RECENT_DELIVERY_LIMIT);
  const history = deps.selectDuitNowQrHistory ? await deps.selectDuitNowQrHistory() : [];

  const webhookUrl = brandedUrl(HITPAY_WEBHOOK_PATH);
  const sandboxWebhookUrl = asString(raw.sandbox_webhook_url) ?? webhookUrl;
  const liveWebhookUrl = asString(raw.live_webhook_url) ?? webhookUrl;

  const liveReady = slots.live_api_key.set && slots.live_salt.set;
  const sandboxEnvReady = resolveHitpayCredentials("sandbox", deps.env).ok;
  const sandboxReady = (slots.sandbox_api_key.set && slots.sandbox_salt.set) || sandboxEnvReady;

  const hitpayEnabled = raw.hitpay_enabled !== false;
  const whatsappEnabled = raw.whatsapp_enabled === true;
  const duitnowEnabled = raw.duitnow_enabled !== false;

  const whatsappNumber = asString(raw.whatsapp_number);
  const duitnowQrImageUrl = asString(raw.duitnow_qr_image_url);
  const duitnowAccountName = asString(raw.duitnow_account_name);
  const duitnowAccountNumberMasked = maskAccountNumber(raw.duitnow_account_number);
  const duitnowQrVerifiedAt = asString(raw.duitnow_qr_verified_at);
  const duitnowQrMerchantName = asString(raw.duitnow_qr_merchant_name);
  const hasVerifiedCol = "duitnow_qr_verified_at" in raw;

  const hitpayReady = hitpayEnabled && (effectiveMode === "live" ? liveReady : sandboxReady);
  const whatsappDigits = (whatsappNumber ?? "").replace(/\D/g, "");
  const whatsappReady =
    whatsappEnabled && whatsappDigits.length >= 10 && whatsappDigits.length <= 15;
  const duitnowReady =
    duitnowEnabled &&
    Boolean(duitnowQrImageUrl) &&
    Boolean(duitnowAccountName) &&
    (hasVerifiedCol ? Boolean(duitnowQrVerifiedAt) : Boolean(asString(raw.duitnow_account_number)));

  const domainRules = normalizeDomainRules(raw.domain_rules);

  return {
    active_mode: effectiveMode,
    mode: effectiveMode,
    modeSource: settingsMode ? "settings" : "env",
    modeUpdatedAt: asString(raw.mode_updated_at),
    modeUpdatedBy: modeUpdatedBy ? (names[modeUpdatedBy] ?? null) : null,
    hitpayEnabled,
    whatsappEnabled,
    duitnowEnabled,
    whatsapp_number: whatsappNumber,
    whatsappNumber,
    duitnowQrImageUrl,
    duitnowAccountName,
    duitnowAccountNumber: duitnowAccountNumberMasked,
    domain_rules: domainRules,
    domainRules,
    rails: {
      hitpay: { enabled: hitpayEnabled, ready: hitpayReady },
      duitnow: { enabled: duitnowEnabled, ready: duitnowReady },
      whatsapp: { enabled: whatsappEnabled, ready: whatsappReady },
    },
    duitnow: {
      account_name: duitnowAccountName,
      account_number_masked: duitnowAccountNumberMasked,
      qr_image_url: duitnowQrImageUrl,
      qr_verified_at: duitnowQrVerifiedAt,
      qr_merchant_name: duitnowQrMerchantName,
      history,
    },
    secrets: {
      sandbox: {
        key_last4: slots.sandbox_api_key.last4,
        salt_last4: slots.sandbox_salt.last4,
        standby_salt_last4: slots.sandbox_standby_salt.last4,
      },
      live: {
        key_last4: slots.live_api_key.last4,
        salt_last4: slots.live_salt.last4,
        standby_salt_last4: slots.live_standby_salt.last4,
      },
    },
    webhook_urls: {
      sandbox: sandboxWebhookUrl,
      live: liveWebhookUrl,
    },
    sandbox: {
      hasKey: slots.sandbox_api_key.set,
      keyLast4: slots.sandbox_api_key.last4,
      hasSalt: slots.sandbox_salt.set,
      saltLast4: slots.sandbox_salt.last4,
      webhookUrl: sandboxWebhookUrl,
    },
    live: {
      hasKey: slots.live_api_key.set,
      keyLast4: slots.live_api_key.last4,
      hasSalt: slots.live_salt.set,
      saltLast4: slots.live_salt.last4,
      webhookUrl: liveWebhookUrl,
    },
    slots,
    liveReady,
    sandboxReady,
    webhookUrl,
    recentDeliveries: deliveries.slice(0, RECENT_DELIVERY_LIMIT).map((row) => ({
      at: row.created_at,
      eventType: row.event_type,
      signatureValid: row.signature_valid,
      httpStatus: row.http_status,
    })),
  };
}

export interface SaveHitpaySecretResult {
  slot: HitpaySettingsSlot;
  last4: string | null;
}

export async function setHitpaySecret(
  deps: HitpaySettingsDeps,
  input: { actorId: string; slot: string; value: string },
): Promise<SaveHitpaySecretResult> {
  await deps.assertAdmin(input.actorId);
  const slot = parseSlot(input.slot);
  const value = input.value.trim();
  if (value.length < 8 || value.length > 512 || /\s/.test(value)) {
    throw new HitpayAdminError(
      "SECRET_INVALID",
      "That does not look like a HitPay key or salt. Copy it again from the HitPay dashboard, with no spaces.",
    );
  }
  const { data, error } = await deps.db.rpc("hitpay_admin_set_secret", {
    p_slot: slot,
    p_value: value,
    p_actor: input.actorId,
  });
  if (error) {
    throw mapDbRefusal(error, {
      code: "SAVE_FAILED",
      message: "The key could not be saved. Try again in a minute.",
    });
  }
  const row = (data ?? {}) as { last4?: unknown };
  return { slot, last4: asString(row.last4) };
}

export type SetHitpayModeResult =
  | { mode: "sandbox"; liveCheck: "not_required" }
  | { mode: "live"; liveCheck: "ok" };

export async function updatePaymentRail(
  deps: HitpaySettingsDeps,
  input: { actorId: string; rail: PaymentRail; enabled: boolean },
): Promise<{ rail: PaymentRail; enabled: boolean }> {
  await deps.assertAdmin(input.actorId);
  if (!PAYMENT_RAILS.includes(input.rail)) {
    throw new HitpayAdminError(
      "RAIL_INVALID",
      "[invalid_input] Choose HitPay, WhatsApp or DuitNow — check the rail name.",
    );
  }
  const { error } = await deps.db.rpc("admin_update_payment_rail", {
    p_actor: input.actorId,
    p_rail: input.rail,
    p_enabled: input.enabled,
  });
  if (error) {
    throw new HitpayAdminError(
      "RAIL_SAVE_FAILED",
      "[rail_save_failed] The payment rail could not be changed — try again in a minute.",
    );
  }
  return { rail: input.rail, enabled: input.enabled };
}

export async function updateDomainRule(
  deps: HitpaySettingsDeps,
  input: { actorId: string; domain: PaymentDomain; rail: PaymentRail; enabled: boolean },
): Promise<{ domain: PaymentDomain; rail: PaymentRail; enabled: boolean }> {
  await deps.assertAdmin(input.actorId);
  if (!PAYMENT_DOMAINS.includes(input.domain)) {
    throw new HitpayAdminError(
      "DOMAIN_INVALID",
      "[invalid_input] Choose Store, Memberships, Boosts, Flex League or Team League — check the domain key.",
    );
  }
  if (!PAYMENT_RAILS.includes(input.rail)) {
    throw new HitpayAdminError(
      "RAIL_INVALID",
      "[invalid_input] Choose HitPay, WhatsApp or DuitNow — check the rail name.",
    );
  }
  if (
    isHitpayOnlyDomain(input.domain) &&
    ((input.rail !== "hitpay" && input.enabled) || (input.rail === "hitpay" && !input.enabled))
  ) {
    throw new HitpayAdminError(
      "rail_not_allowed_for_domain",
      "[rail_not_allowed_for_domain] Memberships and Boost XP are locked to HitPay only — manual rails cannot be enabled for this domain.",
    );
  }
  const { error } = await deps.db.rpc("admin_update_domain_rule", {
    p_actor: input.actorId,
    p_domain: input.domain,
    p_rail: input.rail,
    p_enabled: input.enabled,
  });
  if (error) {
    throw mapDbRefusal(error, {
      code: "DOMAIN_SAVE_FAILED",
      message:
        "[domain_rule_save_failed] The domain rail could not be changed — try again in a minute.",
    });
  }
  return { domain: input.domain, rail: input.rail, enabled: input.enabled };
}

export async function updateWhatsAppDuitNowSettings(
  deps: HitpaySettingsDeps,
  input: {
    actorId: string;
    whatsappNumber: string | null;
    duitnowAccountName: string | null;
    duitnowAccountNumber: string | null;
    duitnowQrImageUrl: string | null;
    expectedRevision: string;
  },
): Promise<{ ok: true }> {
  await deps.assertAdmin(input.actorId);
  if (input.whatsappNumber && !/^\+[1-9][0-9]{7,14}$/.test(input.whatsappNumber.trim())) {
    throw new HitpayAdminError(
      "WHATSAPP_INVALID",
      "[invalid_whatsapp_number] Use an international WhatsApp number — for example +60179242617.",
    );
  }
  const { error } = await deps.db.rpc("admin_update_whatsapp_duitnow_v2", {
    p_revision: input.expectedRevision,
    p_actor: input.actorId,
    p_whatsapp_number: input.whatsappNumber,
    p_duitnow_account_name: input.duitnowAccountName,
    p_duitnow_account_number: input.duitnowAccountNumber,
    p_duitnow_qr_image_url: input.duitnowQrImageUrl,
  });
  if (error) {
    throw new HitpayAdminError(
      "CONTACT_SAVE_FAILED",
      error.message?.includes("PAYMENT_CONFIG_STALE")
        ? "[manual_rails_stale] Payment details changed in another session. Review the latest values."
        : "[manual_rails_save_failed] WhatsApp/DuitNow settings could not be saved — try again in a minute.",
    );
  }
  return { ok: true };
}

export async function setHitpayMode(
  deps: HitpaySettingsDeps,
  input: { actorId: string; mode: string; confirmation: string; requiredPhrase?: string },
): Promise<SetHitpayModeResult> {
  await deps.assertAdmin(input.actorId);
  const mode = parseMode(input.mode);
  const phrase = input.requiredPhrase ?? HITPAY_GO_LIVE_LEGACY_PHRASE;

  if (mode === "sandbox") {
    const { error } = await deps.db.rpc("hitpay_admin_set_mode", {
      p_mode: "sandbox",
      p_actor: input.actorId,
      p_live_check: null,
    });
    if (error) {
      throw mapDbRefusal(error, {
        code: "MODE_SAVE_FAILED",
        message: "The mode could not be changed. Try again in a minute.",
      });
    }
    return { mode: "sandbox", liveCheck: "not_required" };
  }

  if (input.confirmation !== phrase) {
    throw new HitpayAdminError(
      "CONFIRMATION_REQUIRED",
      phrase === HITPAY_GO_LIVE_PHRASE
        ? `[confirm_phrase_invalid] Type ${phrase} exactly to switch HitPay to live — check spelling and uppercase.`
        : `Type ${phrase} exactly to switch HitPay to live.`,
    );
  }

  const creds = await deps.db.rpc("hitpay_runtime_credentials", { p_mode: "live" });
  if (creds.error) {
    throw new HitpayAdminError(
      "LIVE_KEYS_UNREADABLE",
      "The live keys could not be read. Try again in a minute.",
    );
  }
  const pair = (creds.data ?? null) as { api_key?: unknown } | null;
  if (!pair || typeof pair.api_key !== "string") {
    throw new HitpayAdminError(
      "LIVE_KEYS_MISSING",
      "Save both the live API key and the live salt first.",
    );
  }

  const probe = await deps.probeLiveKey(pair.api_key);
  if (!probe.ok) {
    throw new HitpayAdminError(
      "LIVE_CHECK_FAILED",
      phrase === HITPAY_GO_LIVE_PHRASE
        ? `[hitpay_live_probe_failed] ${probe.reason} — verify your live API key in the HitPay dashboard.`
        : probe.reason,
    );
  }

  const { error } = await deps.db.rpc("hitpay_admin_set_mode", {
    p_mode: "live",
    p_actor: input.actorId,
    p_live_check: "ok",
  });
  if (error) {
    throw mapDbRefusal(error, {
      code: "MODE_SAVE_FAILED",
      message: "The mode could not be changed. Try again in a minute.",
    });
  }
  return { mode: "live", liveCheck: "ok" };
}
