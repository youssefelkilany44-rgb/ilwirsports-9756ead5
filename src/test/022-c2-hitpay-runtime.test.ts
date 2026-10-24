/**
 * C2-05 · one HitPay runtime resolver: settings mode, Vault credentials, env fallback.
 *
 * The database is a fake (no network, no live Supabase). The live connectivity probe takes an injected fetch,
 * so HitPay is never called from tests. Fake credentials are built by concatenation.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {} }));

import {
  HitpayNotReadyError,
  probeHitpayLiveKey,
  resolveHitpayRuntime,
  type HitpayRuntimeDb,
} from "@/lib/hitpay-runtime.server";

const SB_KEY = ["sk", "test", "sandboxvault0001"].join("_");
const SB_SALT = ["salt", "test", "sandboxvault0002"].join("_");
const LIVE_KEY = ["sk", "live", "livevault0001"].join("_");
const LIVE_SALT = ["salt", "live", "livevault0002"].join("_");
const ENV_SHARED_KEY = ["sk", "test", "sharedenv0001"].join("_");
const ENV_LIVE_KEY = ["sk", "live", "envlive0001"].join("_");
const ENV_LIVE_SALT = ["salt", "live", "envlive0002"].join("_");

interface FakeState {
  /** Result of hitpay_runtime_mode(): a mode string, or null when no settings row exists. */
  mode?: "sandbox" | "live" | null;
  modeError?: { message: string; code?: string };
  /** Vault pairs by mode. A missing mode resolves to null, exactly like the SQL function. */
  vault?: Partial<Record<"sandbox" | "live", { api_key: string; salt: string }>>;
  credsError?: { message: string; code?: string };
}

function fakeDb(state: FakeState): HitpayRuntimeDb & { calls: Array<{ name: string; args?: unknown }> } {
  const calls: Array<{ name: string; args?: unknown }> = [];
  return {
    calls,
    async rpc(name, args) {
      calls.push({ name, args });
      if (name === "hitpay_runtime_mode") {
        if (state.modeError) return { data: null, error: state.modeError };
        return { data: state.mode ?? null, error: null };
      }
      if (name === "hitpay_runtime_credentials") {
        if (state.credsError) return { data: null, error: state.credsError };
        const mode = (args as { p_mode: "sandbox" | "live" }).p_mode;
        return { data: state.vault?.[mode] ?? null, error: null };
      }
      return { data: null, error: { message: `unexpected rpc ${name}` } };
    },
  };
}

const sandboxEnv = { HITPAY_SANDBOX_API_KEY: ENV_SHARED_KEY, HITPAY_SANDBOX_SALT: SB_SALT };
const liveEnv = { HITPAY_LIVE_API_KEY: ENV_LIVE_KEY, HITPAY_LIVE_SALT: ENV_LIVE_SALT };

describe("C2-05 · resolver precedence", () => {
  it("the owner's settings mode wins over the HITPAY_MODE env var", async () => {
    const db = fakeDb({ mode: "sandbox", vault: { sandbox: { api_key: SB_KEY, salt: SB_SALT } } });
    const runtime = await resolveHitpayRuntime({ env: { HITPAY_MODE: "live", ...liveEnv }, db });
    expect(runtime.mode).toBe("sandbox");
    expect(runtime.modeSource).toBe("settings");
  });

  it("Vault credentials win over env credentials for the same mode", async () => {
    const db = fakeDb({ mode: "sandbox", vault: { sandbox: { api_key: SB_KEY, salt: SB_SALT } } });
    const runtime = await resolveHitpayRuntime({ env: sandboxEnv, db });
    expect(runtime).toMatchObject({ mode: "sandbox", apiKey: SB_KEY, salt: SB_SALT, credentialSource: "vault" });
  });

  it("live with a Vault pair uses the Vault pair and never the env pair", async () => {
    const db = fakeDb({ mode: "live", vault: { live: { api_key: LIVE_KEY, salt: LIVE_SALT } } });
    const runtime = await resolveHitpayRuntime({ env: liveEnv, db });
    expect(runtime).toMatchObject({ mode: "live", apiKey: LIVE_KEY, salt: LIVE_SALT, credentialSource: "vault" });
  });

  it("a pinned mode (the environment a record was created in) ignores the settings row and HITPAY_MODE", async () => {
    const db = fakeDb({
      mode: "sandbox",
      vault: {
        live: { api_key: LIVE_KEY, salt: LIVE_SALT },
        sandbox: { api_key: SB_KEY, salt: SB_SALT },
      },
    });
    const runtime = await resolveHitpayRuntime({ env: { HITPAY_MODE: "sandbox" }, db, mode: "live" });
    expect(runtime).toMatchObject({ mode: "live", apiKey: LIVE_KEY, modeSource: "record", credentialSource: "vault" });
    expect(db.calls.some((c) => c.name === "hitpay_runtime_mode")).toBe(false);
  });

  it("an incomplete Vault pair (RPC returns null) is never mixed with env: env is used whole", async () => {
    const db = fakeDb({ mode: "sandbox", vault: {} });
    const runtime = await resolveHitpayRuntime({ env: sandboxEnv, db });
    expect(runtime).toMatchObject({ apiKey: ENV_SHARED_KEY, salt: SB_SALT, credentialSource: "env" });
  });
});

describe("C2-05 · env fallback keeps today's behaviour before the owner enters keys", () => {
  it("no settings row: HITPAY_MODE=live with the live env pair resolves live from env", async () => {
    const db = fakeDb({ mode: null });
    const runtime = await resolveHitpayRuntime({ env: { HITPAY_MODE: "live", ...liveEnv }, db });
    expect(runtime).toMatchObject({
      mode: "live",
      apiKey: ENV_LIVE_KEY,
      salt: ENV_LIVE_SALT,
      modeSource: "env",
      credentialSource: "env",
    });
  });

  it("no settings row and no HITPAY_MODE: sandbox, from the shared sandbox env names", async () => {
    const db = fakeDb({ mode: null });
    const runtime = await resolveHitpayRuntime({ env: { HITPAY_API_KEY: ENV_SHARED_KEY, HITPAY_SALT: SB_SALT }, db });
    expect(runtime).toMatchObject({ mode: "sandbox", apiKey: ENV_SHARED_KEY, salt: SB_SALT, modeSource: "env" });
  });

  it("a migration that is not applied yet (PGRST202) falls back to env instead of stopping checkout", async () => {
    const db = fakeDb({
      modeError: { code: "PGRST202", message: "Could not find the function public.hitpay_runtime_mode without parameters" },
    });
    const runtime = await resolveHitpayRuntime({ env: sandboxEnv, db });
    expect(runtime).toMatchObject({ mode: "sandbox", modeSource: "env", credentialSource: "env" });
  });
});

describe("C2-05 · fail closed", () => {
  it("a settings read error stops the payment; it never falls back to the env mode", async () => {
    const db = fakeDb({ modeError: { code: "XX000", message: "connection reset" } });
    await expect(resolveHitpayRuntime({ env: { HITPAY_MODE: "live", ...liveEnv }, db })).rejects.toThrow(
      /settings could not be read/,
    );
  });

  it("a Vault read error stops the payment rather than pairing env credentials", async () => {
    const db = fakeDb({ mode: "live", credsError: { code: "XX000", message: "vault unavailable" } });
    await expect(resolveHitpayRuntime({ env: liveEnv, db })).rejects.toThrow(HitpayNotReadyError);
  });

  it("live with neither a Vault pair nor a live env pair is refused, naming variables but never values", async () => {
    const db = fakeDb({ mode: "live", vault: {} });
    const env = { HITPAY_API_KEY: ENV_SHARED_KEY, HITPAY_SALT: SB_SALT };
    let caught: unknown = null;
    try {
      await resolveHitpayRuntime({ env, db });
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(HitpayNotReadyError);
    const message = (caught as Error).message;
    expect(message).toContain("HITPAY_LIVE_API_KEY");
    expect(message).not.toContain(ENV_SHARED_KEY);
    expect(message).not.toContain(SB_SALT);
  });

  it("a sandbox key never serves live: the shared HITPAY_API_KEY is not a live fallback", async () => {
    const db = fakeDb({ mode: "live", vault: {} });
    await expect(resolveHitpayRuntime({ env: { HITPAY_API_KEY: ENV_SHARED_KEY, HITPAY_SALT: SB_SALT }, db })).rejects.toThrow(
      HitpayNotReadyError,
    );
  });

  it("the resolver reads the database on every call (no cached mode across an owner switch)", async () => {
    const db = fakeDb({ mode: "sandbox", vault: { sandbox: { api_key: SB_KEY, salt: SB_SALT } } });
    await resolveHitpayRuntime({ env: sandboxEnv, db });
    await resolveHitpayRuntime({ env: sandboxEnv, db });
    expect(db.calls.filter((c) => c.name === "hitpay_runtime_mode")).toHaveLength(2);
  });
});

describe("C2-05 · live connectivity probe", () => {
  it("returns ok on a 200 from the LIVE host, with the key in a header and never in the URL", async () => {
    const fetchFn = vi.fn(async () => new Response("{}", { status: 200 }));
    const result = await probeHitpayLiveKey(LIVE_KEY, fetchFn as unknown as typeof fetch);
    expect(result).toEqual({ ok: true });
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url.startsWith("https://api.hit-pay.com/")).toBe(true);
    expect(url).not.toContain(LIVE_KEY);
    expect((init.headers as Record<string, string>)["X-BUSINESS-API-KEY"]).toBe(LIVE_KEY);
  });

  it("refuses a 401 with a plain sentence and no response body", async () => {
    const fetchFn = vi.fn(async () => new Response('{"secret":"nope"}', { status: 401 }));
    const result = await probeHitpayLiveKey(LIVE_KEY, fetchFn as unknown as typeof fetch);
    expect(result.ok).toBe(false);
    expect(JSON.stringify(result)).not.toContain("nope");
    expect(JSON.stringify(result)).toContain("rejected");
  });

  it("a network failure is refused without echoing the thrown message", async () => {
    const fetchFn = vi.fn(async () => {
      throw new Error(`socket hang up for ${LIVE_KEY}`);
    });
    const result = await probeHitpayLiveKey(LIVE_KEY, fetchFn as unknown as typeof fetch);
    expect(result.ok).toBe(false);
    expect(JSON.stringify(result)).not.toContain(LIVE_KEY);
  });
});
