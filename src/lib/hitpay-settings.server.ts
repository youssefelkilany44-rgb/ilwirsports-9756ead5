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

export const HITPAY_SETTINGS_SLOTS = ["sandbox_api_key", "sandbox_salt", "live_api_key", "live_salt"] as const;
export type HitpaySettingsSlot = (typeof HITPAY_SETTINGS_SLOTS)[number];

export const HITPAY_GO_LIVE_PHRASE = "GO LIVE";
export const HITPAY_WEBHOOK_PATH = "/api/public/webhooks/hitpay";
const RECENT_DELIVERY_LIMIT = 5;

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
  slots?: Record<string, RawSlot>;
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

  return {
    mode: settingsMode ?? resolveHitpayMode(deps.env.HITPAY_MODE),
    modeSource: settingsMode ? "settings" : "env",
    modeUpdatedAt: asString(raw.mode_updated_at),
    modeUpdatedBy: modeUpdatedBy ? (names[modeUpdatedBy] ?? null) : null,
    slots,
    liveReady: slots.live_api_key.set && slots.live_salt.set,
    webhookUrl: brandedUrl(HITPAY_WEBHOOK_PATH),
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
