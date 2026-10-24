/**
 * C2-05 · admin HitPay settings core: key write-only, GO LIVE gate, guard before every action, no echo.
 *
 * The core takes injected dependencies, so no Supabase client, no HitPay call and no network happen here.
 * Fake credentials are built by concatenation.
 */
import { describe, expect, it } from "vitest";
import {
  getHitpayAdminView,
  HitpayAdminError,
  setHitpayMode,
  setHitpaySecret,
  type HitpaySettingsDeps,
} from "@/lib/hitpay-settings.server";
import type { HitpayLiveProbeResult, HitpayRuntimeDb } from "@/lib/hitpay-runtime.server";

const ACTOR = "00000000-0000-4000-8000-0000000000a1";
const SB_KEY = ["sk", "test", "corekeyvalue0001"].join("_");
const SB_SALT = ["salt", "test", "coresaltvalue0002"].join("_");
const LIVE_KEY = ["sk", "live", "corelivevalue0003"].join("_");
const LIVE_SALT = ["salt", "live", "corelivevalue0004"].join("_");
const ALL_VALUES = [SB_KEY, SB_SALT, LIVE_KEY, LIVE_SALT];

interface FakeState {
  view?: Record<string, unknown>;
  creds?: { api_key: string; salt: string } | null;
  setSecretError?: string;
  setModeError?: string;
  deliveries?: Array<Record<string, unknown>>;
  probe?: HitpayLiveProbeResult;
  env?: Record<string, string | undefined>;
  adminRefusal?: boolean;
}

function makeDeps(state: FakeState) {
  const rpcCalls: Array<{ name: string; args?: Record<string, unknown> }> = [];
  const probeCalls: string[] = [];
  const deps: HitpaySettingsDeps = {
    env: state.env ?? {},
    async assertAdmin(userId) {
      if (state.adminRefusal || userId !== ACTOR) throw new Error("Admin access required");
    },
    db: {
      async rpc(name, args) {
        rpcCalls.push({ name, args });
        if (name === "hitpay_admin_settings_view") return { data: state.view ?? {}, error: null };
        if (name === "hitpay_runtime_credentials") return { data: state.creds ?? null, error: null };
        if (name === "hitpay_admin_set_secret") {
          if (state.setSecretError) return { data: null, error: { message: state.setSecretError, code: "22023" } };
          const slot = String((args ?? {}).p_slot);
          const value = String((args ?? {}).p_value);
          // Mirror the SQL: last four only for API keys; a salt has none.
          const last4 = slot.endsWith("_api_key") ? value.slice(-4) : null;
          return { data: { slot, last4 }, error: null };
        }
        if (name === "hitpay_admin_set_mode") {
          if (state.setModeError) return { data: null, error: { message: state.setModeError } };
          return { data: { mode: (args ?? {}).p_mode, previous: "sandbox" }, error: null };
        }
        return { data: null, error: { message: `unexpected rpc ${name}` } };
      },
    } as HitpayRuntimeDb,
    async selectRecentWebhookDeliveries(limit) {
      return (state.deliveries ?? []).slice(0, limit) as never;
    },
    async resolveDisplayNames(ids) {
      return Object.fromEntries(ids.map((id) => [id, "Yusuf Admin"]));
    },
    async probeLiveKey(apiKey) {
      probeCalls.push(apiKey);
      return state.probe ?? { ok: true };
    },
  };
  return { deps, rpcCalls, probeCalls };
}

describe("C2-05 · the admin view never returns a secret", () => {
  it("shows presence and last four for API keys, and no value for any slot", async () => {
    const { deps } = makeDeps({
      view: {
        mode: "sandbox",
        mode_updated_at: "2026-10-24T10:00:00Z",
        mode_updated_by: ACTOR,
        slots: {
          sandbox_api_key: { last4: SB_KEY.slice(-4), set_at: "2026-10-24T09:00:00Z", set_by: ACTOR },
          sandbox_salt: { last4: null, set_at: "2026-10-24T09:01:00Z", set_by: ACTOR },
        },
      },
    });
    const view = await getHitpayAdminView(deps, ACTOR);
    expect(view.slots.sandbox_api_key).toEqual({
      set: true,
      last4: SB_KEY.slice(-4),
      setAt: "2026-10-24T09:00:00Z",
      setBy: "Yusuf Admin",
    });
    expect(view.slots.sandbox_salt.last4).toBeNull();
    expect(view.slots.live_api_key.set).toBe(false);
    expect(view.liveReady).toBe(false);
    const text = JSON.stringify(view);
    for (const value of ALL_VALUES) expect(text).not.toContain(value);
  });

  it("names the dashboard webhook endpoint and lists at most five deliveries, status only", async () => {
    const deliveries = Array.from({ length: 7 }, (_, i) => ({
      created_at: `2026-10-24T1${i}:00:00Z`,
      event_type: "payment.succeeded",
      signature_valid: true,
      http_status: 200,
      payload: { secret: LIVE_SALT, customer_email: "private@example.com" },
    }));
    const { deps } = makeDeps({ view: { mode: "sandbox", slots: {} }, deliveries });
    const view = await getHitpayAdminView(deps, ACTOR);
    expect(view.webhookUrl).toBe("https://ilwirsports.app/api/public/webhooks/hitpay");
    expect(view.recentDeliveries).toHaveLength(5);
    expect(view.recentDeliveries[0]).toEqual({
      at: "2026-10-24T10:00:00Z",
      eventType: "payment.succeeded",
      signatureValid: true,
      httpStatus: 200,
    });
    const text = JSON.stringify(view);
    expect(text).not.toContain("payload");
    expect(text).not.toContain(LIVE_SALT);
    expect(text).not.toContain("private@example.com");
  });

  it("uses the env var for the mode when no settings row exists, and says so", async () => {
    const { deps } = makeDeps({ view: { mode: null, slots: {} }, env: { HITPAY_MODE: "live" } });
    const view = await getHitpayAdminView(deps, ACTOR);
    expect(view.mode).toBe("live");
    expect(view.modeSource).toBe("env");
  });

  it("reports liveReady only when both live slots are set", async () => {
    const { deps } = makeDeps({
      view: {
        mode: "sandbox",
        slots: {
          live_api_key: { last4: LIVE_KEY.slice(-4), set_at: "t", set_by: ACTOR },
          live_salt: { last4: null, set_at: "t", set_by: ACTOR },
        },
      },
    });
    expect((await getHitpayAdminView(deps, ACTOR)).liveReady).toBe(true);
  });
});

describe("C2-05 · saving a key is write-only", () => {
  it("returns only the slot and last four, never the value, and passes the actor to the database", async () => {
    const { deps, rpcCalls } = makeDeps({});
    const result = await setHitpaySecret(deps, { actorId: ACTOR, slot: "sandbox_api_key", value: `  ${SB_KEY}  ` });
    expect(result).toEqual({ slot: "sandbox_api_key", last4: SB_KEY.slice(-4) });
    expect(JSON.stringify(result)).not.toContain(SB_KEY);
    const call = rpcCalls.find((c) => c.name === "hitpay_admin_set_secret");
    expect(call?.args).toEqual({ p_slot: "sandbox_api_key", p_value: SB_KEY, p_actor: ACTOR });
  });

  it("refuses an unknown slot before touching the database", async () => {
    const { deps, rpcCalls } = makeDeps({});
    await expect(setHitpaySecret(deps, { actorId: ACTOR, slot: "webhook_salt", value: SB_SALT })).rejects.toMatchObject({
      code: "SLOT_INVALID",
    });
    expect(rpcCalls).toHaveLength(0);
  });

  it("refuses a value with whitespace or a short value before touching the database", async () => {
    const { deps, rpcCalls } = makeDeps({});
    await expect(setHitpaySecret(deps, { actorId: ACTOR, slot: "live_salt", value: "has a space" })).rejects.toMatchObject({
      code: "SECRET_INVALID",
    });
    await expect(setHitpaySecret(deps, { actorId: ACTOR, slot: "live_salt", value: "short" })).rejects.toMatchObject({
      code: "SECRET_INVALID",
    });
    expect(rpcCalls).toHaveLength(0);
  });

  it("maps a database refusal to a plain sentence and never echoes the database text", async () => {
    const { deps } = makeDeps({ setSecretError: "HITPAY_SECRET_INVALID: value contained the secret " + SB_KEY });
    let caught: unknown = null;
    try {
      await setHitpaySecret(deps, { actorId: ACTOR, slot: "sandbox_api_key", value: SB_KEY });
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(HitpayAdminError);
    const error = caught as HitpayAdminError;
    expect(error.code).toBe("SECRET_INVALID");
    expect(error.message).not.toContain("HITPAY_");
    expect(error.message).not.toContain(SB_KEY);
  });
});

describe("C2-05 · the mode switch", () => {
  it("switching to sandbox needs no confirmation, no HitPay call, and no keys", async () => {
    const { deps, rpcCalls, probeCalls } = makeDeps({});
    const result = await setHitpayMode(deps, { actorId: ACTOR, mode: "sandbox", confirmation: "" });
    expect(result).toEqual({ mode: "sandbox", liveCheck: "not_required" });
    expect(probeCalls).toHaveLength(0);
    expect(rpcCalls.find((c) => c.name === "hitpay_admin_set_mode")?.args).toEqual({
      p_mode: "sandbox",
      p_actor: ACTOR,
      p_live_check: null,
    });
  });

  it("refuses LIVE unless the confirmation is exactly GO LIVE (no lowercase, no extra words)", async () => {
    for (const confirmation of ["go live", "GO LIVE please", "", "LIVE"]) {
      const { deps, rpcCalls, probeCalls } = makeDeps({ creds: { api_key: LIVE_KEY, salt: LIVE_SALT } });
      await expect(setHitpayMode(deps, { actorId: ACTOR, mode: "live", confirmation })).rejects.toMatchObject({
        code: "CONFIRMATION_REQUIRED",
      });
      expect(probeCalls).toHaveLength(0);
      expect(rpcCalls.find((c) => c.name === "hitpay_admin_set_mode")).toBeUndefined();
    }
  });

  it("refuses LIVE when the live key or salt is not saved, before any HitPay call", async () => {
    const { deps, probeCalls, rpcCalls } = makeDeps({ creds: null });
    await expect(setHitpayMode(deps, { actorId: ACTOR, mode: "live", confirmation: "GO LIVE" })).rejects.toMatchObject({
      code: "LIVE_KEYS_MISSING",
    });
    expect(probeCalls).toHaveLength(0);
    expect(rpcCalls.find((c) => c.name === "hitpay_admin_set_mode")).toBeUndefined();
  });

  it("refuses LIVE when HitPay rejects the live key, and does not record the switch", async () => {
    const { deps, rpcCalls } = makeDeps({
      creds: { api_key: LIVE_KEY, salt: LIVE_SALT },
      probe: { ok: false, reason: "HitPay rejected this live key. Copy the live API key again from the HitPay dashboard." },
    });
    await expect(setHitpayMode(deps, { actorId: ACTOR, mode: "live", confirmation: "GO LIVE" })).rejects.toMatchObject({
      code: "LIVE_CHECK_FAILED",
    });
    expect(rpcCalls.find((c) => c.name === "hitpay_admin_set_mode")).toBeUndefined();
  });

  it("switches to LIVE only with the phrase, both keys and a passing probe, and never returns a key", async () => {
    const { deps, rpcCalls, probeCalls } = makeDeps({ creds: { api_key: LIVE_KEY, salt: LIVE_SALT } });
    const result = await setHitpayMode(deps, { actorId: ACTOR, mode: "live", confirmation: "GO LIVE" });
    expect(result).toEqual({ mode: "live", liveCheck: "ok" });
    expect(probeCalls).toEqual([LIVE_KEY]);
    expect(rpcCalls.find((c) => c.name === "hitpay_admin_set_mode")?.args).toEqual({
      p_mode: "live",
      p_actor: ACTOR,
      p_live_check: "ok",
    });
    const text = JSON.stringify(result);
    for (const value of ALL_VALUES) expect(text).not.toContain(value);
  });

  it("maps a database refusal during LIVE to a plain sentence", async () => {
    const { deps } = makeDeps({
      creds: { api_key: LIVE_KEY, salt: LIVE_SALT },
      setModeError: "HITPAY_LIVE_KEYS_MISSING",
    });
    await expect(setHitpayMode(deps, { actorId: ACTOR, mode: "live", confirmation: "GO LIVE" })).rejects.toMatchObject({
      code: "LIVE_KEYS_MISSING",
      message: expect.not.stringContaining("HITPAY_"),
    });
  });
});

describe("C2-05 · every action refuses a non-admin before any database call", () => {
  it("view, save and mode switch all stop at the guard", async () => {
    const { deps, rpcCalls, probeCalls } = makeDeps({ adminRefusal: true });
    await expect(getHitpayAdminView(deps, ACTOR)).rejects.toThrow(/Admin access required/);
    await expect(setHitpaySecret(deps, { actorId: ACTOR, slot: "live_salt", value: LIVE_SALT })).rejects.toThrow(
      /Admin access required/,
    );
    await expect(setHitpayMode(deps, { actorId: ACTOR, mode: "live", confirmation: "GO LIVE" })).rejects.toThrow(
      /Admin access required/,
    );
    expect(rpcCalls).toHaveLength(0);
    expect(probeCalls).toHaveLength(0);
  });
});
