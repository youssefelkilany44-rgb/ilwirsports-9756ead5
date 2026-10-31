/**
 * C2-05 · admin HitPay payment settings — the core (dependency-injected, no network, no client import).
 *
 * Rules this module enforces, each with a test in src/test/022-c2-hitpay-settings-core.test.ts:
 *  - Every action runs the admin guard first. A refused guard makes no database call.
 *  - Keys and salts are WRITE-ONLY. No function returns a stored value, and the view shows presence only,
 *    plus the last four characters of an API key.
 *  - LIVE needs the exact phrase GO LIVE, a saved live key AND salt, and a passing live connectivity probe.
 *    The database also refuses LIVE without p_live_check = 'ok' (see the migration).
 *  - Database refusals become fixed sentences. Raw database text never reaches the admin screen.
 *
 * The server-function wrappers and the real Supabase deps live in hitpay-settings.functions.ts.
 */
import { brandedUrl } from "@/lib/routes";
import { resolveHitpayMode, type HitpayEnv, type HitpayMode } from "@/lib/hitpay-mode";
import type { HitpayLiveProbeResult, HitpayRuntimeDb, HitpayRuntimeDbError } from "@/lib/hitpay-runtime.server";

import {
  HITPAY_GO_LIVE_PHRASE,
  HITPAY_SETTINGS_SLOTS,
  HITPAY_WEBHOOK_PATH,
  PAYMENT_DOMAINS,
  PAYMENT_RAILS,
  type HitpayAdminSettingsView,
  type HitpayAdminSlotView,
  type HitpaySettingsSlot,
  type HitpayWebhookDeliveryView,
  type PaymentDomain,
  type PaymentDomainRules,
  type PaymentRail,
} from "@/lib/hitpay-settings.types";

// The shared names stay importable from this module, so server callers keep one path.
export { HITPAY_GO_LIVE_PHRASE, HITPAY_SETTINGS_SLOTS, HITPAY_WEBHOOK_PATH };
export type { HitpayAdminSettingsView, HitpayAdminSlotView, HitpaySettingsSlot, HitpayWebhookDeliveryView };

const RECENT_DELIVERY_LIMIT = 5;

export interface HitpayWebhookDeliveryRow {
  created_at: string;
  event_type: string | null;
  signature_valid: boolean | null;
  http_status: number | null;
}

/** Everything the core touches. Production passes the service-role client; tests pass fakes. */
export interface HitpaySettingsDeps {
  env: HitpayEnv;
  /** Throws when the caller is not an admin. Must run before any other call. */
  assertAdmin(userId: string): Promise<void>;
  db: HitpayRuntimeDb;
  selectRecentWebhookDeliveries(limit: number): Promise<HitpayWebhookDeliveryRow[]>;
  resolveDisplayNames(userIds: string[]): Promise<Record<string, string>>;
  probeLiveKey(apiKey: string): Promise<HitpayLiveProbeResult>;
}

/** A refusal with a stable code and a sentence that is safe to show an admin. */
export class HitpayAdminError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
    this.name = "HitpayAdminError";
  }
}

const DB_REFUSALS: Record<string, { code: string; message: string }> = {
  HITPAY_SLOT_INVALID: { code: "SLOT_INVALID", message: "Choose one of the four HitPay slots." },
  HITPAY_SECRET_INVALID: {
    code: "SECRET_INVALID",
    message: "That does not look like a HitPay key or salt. Copy it again from the HitPay dashboard, with no spaces.",
  },
  HITPAY_ACTOR_REQUIRED: { code: "ACTOR_REQUIRED", message: "Sign in again, then retry." },
  HITPAY_MODE_INVALID: { code: "MODE_INVALID", message: "Choose sandbox or live." },
  HITPAY_LIVE_CHECK_REQUIRED: {
    code: "LIVE_CHECK_REQUIRED",
    message: "Run the live connectivity check before switching to live.",
  },
  HITPAY_LIVE_KEYS_MISSING: { code: "LIVE_KEYS_MISSING", message: "Save both the live API key and the live salt first." },
};

function mapDbRefusal(error: HitpayRuntimeDbError, fallback: { code: string; message: string }): HitpayAdminError {
  const known = Object.keys(DB_REFUSALS).find((token) => error.message.includes(token));
  if (known) return new HitpayAdminError(DB_REFUSALS[known].code, DB_REFUSALS[known].message);
  return new HitpayAdminError(fallback.code, fallback.message);
}

function parseSlot(slot: string): HitpaySettingsSlot {
  if ((HITPAY_SETTINGS_SLOTS as readonly string[]).includes(slot)) return slot as HitpaySettingsSlot;
  throw new HitpayAdminError("SLOT_INVALID", "Choose one of the four HitPay slots.");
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
  sandbox_webhook_url?: unknown;
  live_webhook_url?: unknown;
  domain_rules?: unknown;
  slots?: Record<string, RawSlot>;
}

function normalizeDomainRules(raw: unknown): PaymentDomainRules {
  const source = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const out = {} as PaymentDomainRules;
  for (const domain of PAYMENT_DOMAINS) {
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

function slotView(slots: Record<HitpaySettingsSlot, HitpayAdminSlotView>, slot: HitpaySettingsSlot) {
  const row = slots[slot];
  return { hasKey: row.set, keyLast4: row.last4, hasSalt: false, saltLast4: null };
}

const asString = (value: unknown): string | null => (typeof value === "string" && value.length > 0 ? value : null);

function buildSlots(raw: Record<string, RawSlot>, names: Record<string, string>): Record<HitpaySettingsSlot, HitpayAdminSlotView> {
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

/** Load the admin view. Presence and last four only. Never a value. */
export async function getHitpayAdminView(deps: HitpaySettingsDeps, actorId: string): Promise<HitpayAdminSettingsView> {
  await deps.assertAdmin(actorId);
  const { data, error } = await deps.db.rpc("hitpay_admin_settings_view");
  if (error) {
    throw new HitpayAdminError("VIEW_UNAVAILABLE", "HitPay settings could not be loaded. Try again in a minute.");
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
  const slots = buildSlots(rawSlots, names);
  const deliveries = await deps.selectRecentWebhookDeliveries(RECENT_DELIVERY_LIMIT);

  const webhookUrl = brandedUrl(HITPAY_WEBHOOK_PATH);
  const sandboxSlot = slotView(slots, "sandbox_api_key");
  const sandboxSalt = slotView(slots, "sandbox_salt");
  const liveSlot = slotView(slots, "live_api_key");
  const liveSalt = slotView(slots, "live_salt");

  return {
    mode: settingsMode ?? resolveHitpayMode(deps.env.HITPAY_MODE),
    modeSource: settingsMode ? "settings" : "env",
    modeUpdatedAt: asString(raw.mode_updated_at),
    modeUpdatedBy: modeUpdatedBy ? (names[modeUpdatedBy] ?? null) : null,
    hitpayEnabled: raw.hitpay_enabled !== false,
    whatsappEnabled: raw.whatsapp_enabled === true,
    duitnowEnabled: raw.duitnow_enabled !== false,
    whatsappNumber: asString(raw.whatsapp_number),
    duitnowQrImageUrl: asString(raw.duitnow_qr_image_url),
    duitnowAccountName: asString(raw.duitnow_account_name),
    duitnowAccountNumber: asString(raw.duitnow_account_number),
    domainRules: normalizeDomainRules(raw.domain_rules),
    sandbox: {
      hasKey: sandboxSlot.hasKey,
      keyLast4: sandboxSlot.keyLast4,
      hasSalt: sandboxSalt.hasKey,
      saltLast4: null,
      webhookUrl: asString(raw.sandbox_webhook_url) ?? webhookUrl,
    },
    live: {
      hasKey: liveSlot.hasKey,
      keyLast4: liveSlot.keyLast4,
      hasSalt: liveSalt.hasKey,
      saltLast4: null,
      webhookUrl: asString(raw.live_webhook_url) ?? webhookUrl,
    },
    slots,
    liveReady: slots.live_api_key.set && slots.live_salt.set,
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

/** Write one key or salt into Vault. Returns the slot and last four only. The value is never returned. */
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
    throw mapDbRefusal(error, { code: "SAVE_FAILED", message: "The key could not be saved. Try again in a minute." });
  }
  const row = (data ?? {}) as { last4?: unknown };
  return { slot, last4: asString(row.last4) };
}

export type SetHitpayModeResult = { mode: "sandbox"; liveCheck: "not_required" } | { mode: "live"; liveCheck: "ok" };

/**
 * Switch the mode. Sandbox is one step with no confirmation. LIVE runs four gates in order and stops at the
 * first failure: the exact phrase, saved live credentials, the live connectivity probe, then the database gate.
 */
export async function updatePaymentRail(
  deps: HitpaySettingsDeps,
  input: { actorId: string; rail: PaymentRail; enabled: boolean },
): Promise<{ rail: PaymentRail; enabled: boolean }> {
  await deps.assertAdmin(input.actorId);
  if (!PAYMENT_RAILS.includes(input.rail)) {
    throw new HitpayAdminError("RAIL_INVALID", "Choose HitPay, WhatsApp or DuitNow.");
  }
  const { error } = await deps.db.rpc("admin_update_payment_rail", {
    p_actor: input.actorId,
    p_rail: input.rail,
    p_enabled: input.enabled,
  });
  if (error) {
    throw new HitpayAdminError("RAIL_SAVE_FAILED", "The payment rail could not be changed. Try again in a minute.");
  }
  return { rail: input.rail, enabled: input.enabled };
}

export async function updateDomainRule(
  deps: HitpaySettingsDeps,
  input: { actorId: string; domain: PaymentDomain; rail: PaymentRail; enabled: boolean },
): Promise<{ domain: PaymentDomain; rail: PaymentRail; enabled: boolean }> {
  await deps.assertAdmin(input.actorId);
  if (!PAYMENT_DOMAINS.includes(input.domain)) {
    throw new HitpayAdminError("DOMAIN_INVALID", "Choose Store, Memberships or Flex-League.");
  }
  if (!PAYMENT_RAILS.includes(input.rail)) {
    throw new HitpayAdminError("RAIL_INVALID", "Choose HitPay, WhatsApp or DuitNow.");
  }
  const { error } = await deps.db.rpc("admin_update_domain_rule", {
    p_actor: input.actorId,
    p_domain: input.domain,
    p_rail: input.rail,
    p_enabled: input.enabled,
  });
  if (error) {
    throw new HitpayAdminError("DOMAIN_SAVE_FAILED", "The domain rail could not be changed. Try again in a minute.");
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
  },
): Promise<{ ok: true }> {
  await deps.assertAdmin(input.actorId);
  if (input.whatsappNumber && !/^\+[1-9][0-9]{7,14}$/.test(input.whatsappNumber.trim())) {
    throw new HitpayAdminError("WHATSAPP_INVALID", "Use an international WhatsApp number, for example +60179242617.");
  }
  const { error } = await deps.db.rpc("admin_update_whatsapp_duitnow", {
    p_actor: input.actorId,
    p_whatsapp_number: input.whatsappNumber,
    p_duitnow_account_name: input.duitnowAccountName,
    p_duitnow_account_number: input.duitnowAccountNumber,
    p_duitnow_qr_image_url: input.duitnowQrImageUrl,
  });
  if (error) {
    throw new HitpayAdminError("CONTACT_SAVE_FAILED", "WhatsApp/DuitNow settings could not be saved. Try again in a minute.");
  }
  return { ok: true };
}

export async function setHitpayMode(
  deps: HitpaySettingsDeps,
  input: { actorId: string; mode: string; confirmation: string },
): Promise<SetHitpayModeResult> {
  await deps.assertAdmin(input.actorId);
  const mode = parseMode(input.mode);

  if (mode === "sandbox") {
    const { error } = await deps.db.rpc("hitpay_admin_set_mode", {
      p_mode: "sandbox",
      p_actor: input.actorId,
      p_live_check: null,
    });
    if (error) {
      throw mapDbRefusal(error, { code: "MODE_SAVE_FAILED", message: "The mode could not be changed. Try again in a minute." });
    }
    return { mode: "sandbox", liveCheck: "not_required" };
  }

  if (input.confirmation !== HITPAY_GO_LIVE_PHRASE) {
    throw new HitpayAdminError("CONFIRMATION_REQUIRED", `Type ${HITPAY_GO_LIVE_PHRASE} exactly to switch HitPay to live.`);
  }

  const creds = await deps.db.rpc("hitpay_runtime_credentials", { p_mode: "live" });
  if (creds.error) {
    throw new HitpayAdminError("LIVE_KEYS_UNREADABLE", "The live keys could not be read. Try again in a minute.");
  }
  const pair = (creds.data ?? null) as { api_key?: unknown } | null;
  if (!pair || typeof pair.api_key !== "string") {
    throw new HitpayAdminError("LIVE_KEYS_MISSING", "Save both the live API key and the live salt first.");
  }

  const probe = await deps.probeLiveKey(pair.api_key);
  if (!probe.ok) {
    throw new HitpayAdminError("LIVE_CHECK_FAILED", probe.reason);
  }

  const { error } = await deps.db.rpc("hitpay_admin_set_mode", {
    p_mode: "live",
    p_actor: input.actorId,
    p_live_check: "ok",
  });
  if (error) {
    throw mapDbRefusal(error, { code: "MODE_SAVE_FAILED", message: "The mode could not be changed. Try again in a minute." });
  }
  return { mode: "live", liveCheck: "ok" };
}
