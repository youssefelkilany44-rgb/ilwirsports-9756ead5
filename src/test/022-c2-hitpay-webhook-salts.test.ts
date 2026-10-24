/**
 * C2-05 · webhook verification salts come from the same resolver as checkout.
 *
 * Vault salts (the owner's entries) come first for the current mode. Env salts keep their existing order, and
 * with no Vault salt the list is exactly what hitpay-mode returns today. Fake credentials by concatenation.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {} }));

import { resolveWebhookSalts, resolveEventWebhookSalts } from "@/lib/hitpay-mode";
import {
  HitpayNotReadyError,
  resolveEventWebhookSaltCandidates,
  resolveWebhookSaltCandidates,
  type HitpayRuntimeDb,
} from "@/lib/hitpay-runtime.server";

const VAULT_SB_SALT = ["salt", "test", "vaultsandbox0001"].join("_");
const VAULT_LIVE_SALT = ["salt", "live", "vaultlive00002"].join("_");
const ENV_SHARED_SALT = ["salt", "shared", "envshared0003"].join("_");
const ENV_SB_SALT = ["salt", "test", "envsandbox0004"].join("_");
const ENV_LIVE_SALT = ["salt", "live", "envlive00005"].join("_");
const ENV_WEBHOOK_SALT = ["whsec", "endpoint", "envwebhook006"].join("_");

function db(state: { mode?: "sandbox" | "live" | null; vaultSalt?: Partial<Record<"sandbox" | "live", string>>; fail?: boolean }): HitpayRuntimeDb {
  return {
    async rpc(name, args) {
      if (name === "hitpay_runtime_mode") {
        if (state.fail) return { data: null, error: { message: "boom", code: "XX000" } };
        return { data: state.mode ?? null, error: null };
      }
      if (name === "hitpay_runtime_credentials") {
        const mode = (args as { p_mode: "sandbox" | "live" }).p_mode;
        const salt = state.vaultSalt?.[mode];
        // The SQL returns a pair only when BOTH key and salt exist. The fake mirrors that with a key too.
        return { data: salt ? { api_key: ["sk", mode, "vaultkey0001"].join("_"), salt } : null, error: null };
      }
      return { data: null, error: { message: `unexpected ${name}` } };
    },
  };
}

describe("C2-05 · webhook salt candidates", () => {
  it("puts the current mode's Vault salt first, then the env salts for that mode", async () => {
    const env = { HITPAY_SANDBOX_SALT: ENV_SB_SALT, HITPAY_LIVE_SALT: ENV_LIVE_SALT };
    const candidates = await resolveWebhookSaltCandidates({
      env: { HITPAY_MODE: "sandbox", ...env },
      db: db({ mode: "sandbox", vaultSalt: { sandbox: VAULT_SB_SALT } }),
    });
    expect(candidates[0]).toEqual({ name: "HITPAY_SANDBOX_SALT", value: VAULT_SB_SALT });
    expect(candidates.map((c) => c.value)).toEqual([VAULT_SB_SALT, ENV_SB_SALT, ENV_LIVE_SALT]);
  });

  it("keeps a live Vault salt in the list after a sandbox switch, so a late live delivery still verifies", async () => {
    const candidates = await resolveWebhookSaltCandidates({
      env: { HITPAY_MODE: "live" },
      db: db({ mode: "sandbox", vaultSalt: { sandbox: VAULT_SB_SALT, live: VAULT_LIVE_SALT } }),
    });
    const values = candidates.map((c) => c.value);
    expect(values).toContain(VAULT_SB_SALT);
    expect(values).toContain(VAULT_LIVE_SALT);
    expect(values[0]).toBe(VAULT_SB_SALT);
  });

  it("with no Vault salt, the list is exactly what hitpay-mode returns from env (no behaviour change)", async () => {
    const env = { HITPAY_MODE: "live", HITPAY_LIVE_SALT: ENV_LIVE_SALT, HITPAY_SALT: ENV_SHARED_SALT, HITPAY_SANDBOX_SALT: ENV_SB_SALT };
    const candidates = await resolveWebhookSaltCandidates({ env, db: db({ mode: null }) });
    expect(candidates).toEqual(resolveWebhookSalts("live", env));
  });

  it("a value held in both Vault and env is one candidate, carrying the mode-specific name", async () => {
    const candidates = await resolveWebhookSaltCandidates({
      env: { HITPAY_MODE: "sandbox", HITPAY_SALT: VAULT_SB_SALT },
      db: db({ mode: "sandbox", vaultSalt: { sandbox: VAULT_SB_SALT } }),
    });
    const matching = candidates.filter((c) => c.value === VAULT_SB_SALT);
    expect(matching).toEqual([{ name: "HITPAY_SANDBOX_SALT", value: VAULT_SB_SALT }]);
  });

  it("a settings read error stops verification (fail closed), it does not fall back to env", async () => {
    await expect(
      resolveWebhookSaltCandidates({ env: { HITPAY_MODE: "live", HITPAY_LIVE_SALT: ENV_LIVE_SALT }, db: db({ fail: true }) }),
    ).rejects.toThrow(HitpayNotReadyError);
  });

  it("event candidates keep the per-endpoint webhook salts first, then the API-key salts incl. Vault", async () => {
    const env = { HITPAY_MODE: "sandbox", HITPAY_SANDBOX_WEBHOOK_SALT: ENV_WEBHOOK_SALT, HITPAY_SANDBOX_SALT: ENV_SB_SALT };
    const candidates = await resolveEventWebhookSaltCandidates({
      env,
      db: db({ mode: "sandbox", vaultSalt: { sandbox: VAULT_SB_SALT } }),
    });
    const values = candidates.map((c) => c.value);
    expect(values[0]).toBe(ENV_WEBHOOK_SALT);
    expect(values).toContain(VAULT_SB_SALT);
    expect(values).toContain(ENV_SB_SALT);
    expect(values.indexOf(ENV_WEBHOOK_SALT)).toBeLessThan(values.indexOf(VAULT_SB_SALT));
  });

  it("event candidates with no Vault salt match hitpay-mode's env list exactly", async () => {
    const env = { HITPAY_MODE: "sandbox", HITPAY_SANDBOX_WEBHOOK_SALT: ENV_WEBHOOK_SALT, HITPAY_SANDBOX_SALT: ENV_SB_SALT };
    const candidates = await resolveEventWebhookSaltCandidates({ env, db: db({ mode: null }) });
    expect(candidates).toEqual(resolveEventWebhookSalts("sandbox", env));
  });
});
