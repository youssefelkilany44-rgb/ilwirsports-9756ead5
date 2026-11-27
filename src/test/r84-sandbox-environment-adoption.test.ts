// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  inspectInitialSandboxSetup,
  adoptInitialSandboxEnvironment,
  saveInitialSandboxSetup,
} from "@/lib/store/initial-sandbox-setup.server";
import { SANDBOX_ADOPTION_PHRASE } from "@/lib/store/initial-sandbox-setup";

const actor = "fixture-admin";
const key = "fixture-sandbox-api";
const salt = "fixture-sandbox-salt";
const standby = "fixture-sandbox-standby";
const shared = { HITPAY_MODE: "sandbox", HITPAY_API_KEY: key, HITPAY_SALT: salt };
const explicit = { HITPAY_SANDBOX_API_KEY: key, HITPAY_SANDBOX_SALT: salt };
const assertAdmin = vi.fn(async (_: string) => {});
const rpc = vi.fn(
  async (
    _name: string,
    _args: Record<string, unknown>,
  ): Promise<{ data: unknown; error: unknown }> => ({ data: true, error: null }),
);
const deps = (env: Record<string, string | undefined> = {}) => ({ assertAdmin, rpc, env });
const phrase = { confirm_phrase: SANDBOX_ADOPTION_PHRASE };
beforeEach(() => {
  assertAdmin.mockReset().mockResolvedValue(undefined);
  rpc.mockReset().mockResolvedValue({ data: true, error: null });
});

describe("R84 explicit Sandbox credential adoption", () => {
  it("returns only a nonsecret setup-access reason, distinguishing unavailable from environment presence", async () => {
    expect(await inspectInitialSandboxSetup(deps(), actor)).toBe("manual_ready");
    expect(await inspectInitialSandboxSetup(deps(shared), actor)).toBe("existing_environment_pair");
    expect(await inspectInitialSandboxSetup(deps(explicit), actor)).toBe(
      "existing_environment_pair",
    );
    expect(
      await inspectInitialSandboxSetup(
        deps({ HITPAY_SANDBOX_WEBHOOK_SALT: "fixture-endpoint" }),
        actor,
      ),
    ).toBe("environment_conflict");
    rpc.mockResolvedValueOnce({ data: false, error: null });
    expect(await inspectInitialSandboxSetup(deps(shared), actor)).toBe("not_eligible");
    for (const result of [
      { data: null, error: { message: key } },
      { data: "true", error: null },
      { data: { ok: true }, error: null },
    ]) {
      rpc.mockResolvedValueOnce(result);
      expect(await inspectInitialSandboxSetup(deps(shared), actor)).toBe("database_unavailable");
    }
    rpc.mockRejectedValueOnce(Error(key));
    expect(await inspectInitialSandboxSetup(deps(shared), actor)).toBe("database_unavailable");
  });
  it("does not accept partial, mixed, ambiguous or cross-mode environment pairs", async () => {
    for (const env of [
      { HITPAY_API_KEY: key, HITPAY_MODE: "sandbox" },
      { HITPAY_API_KEY: key, HITPAY_SALT: salt },
      { ...shared, HITPAY_MODE: "live" },
      { ...shared, HITPAY_SANDBOX_API_KEY: key },
      { ...shared, ...explicit, HITPAY_SANDBOX_SALT: "fixture-different" },
      { ...explicit, HITPAY_API_KEY: key },
      { ...explicit, HITPAY_LIVE_API_KEY: key },
      { ...explicit, HITPAY_LIVE_SALT: salt },
      { ...explicit, HITPAY_MODE: "live" },
      { ...explicit, HITPAY_SANDBOX_STANDBY_SALT: key },
      { ...explicit, HITPAY_STANDBY_SALT: standby },
      { ...explicit, HITPAY_LIVE_WEBHOOK_SALT: salt },
      { ...explicit, HITPAY_LIVE_WEBHOOK_SALT: "another-fixture " + salt + ",third-fixture" },
    ]) {
      expect(await inspectInitialSandboxSetup(deps(env), actor)).toBe("environment_conflict");
      await expect(adoptInitialSandboxEnvironment(deps(env), actor, phrase)).rejects.toThrow(
        /unavailable/i,
      );
    }
    expect(rpc.mock.calls.every(([name]) => name === "admin_initial_sandbox_setup_status_v1")).toBe(
      true,
    );
  });
  it("requires authorization and the exact owner confirmation phrase", async () => {
    assertAdmin.mockRejectedValueOnce(Error("forbidden"));
    await expect(adoptInitialSandboxEnvironment(deps(shared), actor, phrase)).rejects.toThrow(
      "forbidden",
    );
    assertAdmin.mockRejectedValueOnce(Error("forbidden"));
    await expect(inspectInitialSandboxSetup(deps(shared), actor)).rejects.toThrow("forbidden");
    for (const value of [
      {},
      { confirm_phrase: "COPY" },
      { ...phrase, api_key: "client-overwrite" },
    ]) {
      await expect(adoptInitialSandboxEnvironment(deps(shared), actor, value)).rejects.toThrow(
        /confirmation/i,
      );
    }
    expect(rpc).not.toHaveBeenCalled();
  });
  it("copies only the identical existing effective pair and Sandbox standby through the atomic RPC", async () => {
    const env = Object.freeze({
      ...shared,
      ...explicit,
      HITPAY_SANDBOX_STANDBY_SALT: standby,
      HITPAY_SANDBOX_WEBHOOK_SALT: "fixture-endpoint",
      HITPAY_LIVE_API_KEY: "fixture-live",
    });
    expect(await adoptInitialSandboxEnvironment(deps(env), actor, phrase)).toBe(true);
    expect(rpc.mock.calls).toEqual([
      ["admin_initial_sandbox_setup_status_v1", { p_actor: actor }],
      [
        "admin_initial_sandbox_setup_v1",
        { p_actor: actor, p_api_key: key, p_salt: salt, p_standby_salt: standby },
      ],
    ]);
    expect(env.HITPAY_SANDBOX_WEBHOOK_SALT).toBe("fixture-endpoint");
  });
  it("never admits a manual replacement while legacy environment credentials exist", async () => {
    await expect(
      saveInitialSandboxSetup(deps(shared), actor, {
        api_key: "different-key",
        salt: "different-salt",
      }),
    ).rejects.toThrow("unavailable");
    expect(rpc).not.toHaveBeenCalled();
  });
  it("rejects lost eligibility or uncertain writes without retry or secret leakage", async () => {
    rpc.mockResolvedValueOnce({ data: false, error: null });
    await expect(adoptInitialSandboxEnvironment(deps(shared), actor, phrase)).rejects.toThrow(
      /unavailable/i,
    );
    expect(rpc).toHaveBeenCalledTimes(1);
    rpc
      .mockReset()
      .mockResolvedValueOnce({ data: true, error: null })
      .mockRejectedValueOnce(Error(key));
    await expect(adoptInitialSandboxEnvironment(deps(shared), actor, phrase)).rejects.toThrow(
      "Sandbox setup could not be saved",
    );
    expect(rpc).toHaveBeenCalledTimes(2);
  });
});
