// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  hasExistingSandboxEnvironment,
  initialSandboxSetupStatus,
  saveInitialSandboxSetup,
} from "@/lib/store/initial-sandbox-setup.server";

const actor = "fixture-admin";
const pair = {
  api_key: "fixture-key-a",
  salt: "fixture-salt-b",
  standby_salt: "fixture-standby-c",
};
const admin = vi.fn(async (_actor: string) => {});
const rpc = vi.fn(
  async (
    _name: string,
    _args: Record<string, unknown>,
  ): Promise<{ data: unknown; error: unknown }> => ({ data: true, error: null }),
);
const deps = () => ({ assertAdmin: admin, rpc, env: {} });
beforeEach(() => {
  admin.mockReset().mockResolvedValue(undefined);
  rpc.mockReset().mockResolvedValue({ data: true, error: null });
});

describe("initial Sandbox credential setup, no activation or rotation", () => {
  it("authorizes before reading or saving", async () => {
    admin.mockRejectedValue(new Error("forbidden"));
    await expect(initialSandboxSetupStatus(deps(), actor)).rejects.toThrow("forbidden");
    await expect(saveInitialSandboxSetup(deps(), actor, pair)).rejects.toThrow("forbidden");
    expect(rpc).not.toHaveBeenCalled();
  });
  it("requires exact positive capability; missing or malformed RPC never opens setup", async () => {
    for (const result of [
      { data: null, error: "missing" },
      { data: "true", error: null },
      { data: { ok: true }, error: null },
      { data: false, error: null },
    ]) {
      rpc.mockResolvedValueOnce(result);
      expect(await initialSandboxSetupStatus(deps(), actor)).toBe(false);
    }
    expect(await initialSandboxSetupStatus(deps(), actor)).toBe(true);
    expect(rpc).toHaveBeenLastCalledWith("admin_initial_sandbox_setup_status_v1", {
      p_actor: actor,
    });
  });
  it("never shadows partial Sandbox or shared environment credentials", async () => {
    for (const key of [
      "HITPAY_SANDBOX_API_KEY",
      "HITPAY_SANDBOX_WEBHOOK_SALT",
      "HITPAY_SALT",
      "HITPAY_SALT#1",
      "HITPAY_API_KEY",
    ]) {
      const env = { [key]: "fixture-environment" };
      expect(hasExistingSandboxEnvironment(env)).toBe(true);
      expect(await initialSandboxSetupStatus({ ...deps(), env }, actor)).toBe(false);
      await expect(saveInitialSandboxSetup({ ...deps(), env }, actor, pair)).rejects.toThrow(
        "unavailable",
      );
    }
    expect(hasExistingSandboxEnvironment({ HITPAY_LIVE_API_KEY: "fixture-live" })).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });
  it("rejects incomplete, duplicate, whitespace and extra mode fields without RPC", async () => {
    for (const bad of [
      { api_key: pair.api_key },
      { ...pair, salt: pair.api_key },
      { ...pair, salt: "fixture salt" },
      { ...pair, mode: "live" },
      { ...pair, standby_salt: pair.salt },
    ]) {
      await expect(saveInitialSandboxSetup(deps(), actor, bad)).rejects.toThrow(
        "valid, distinct Sandbox",
      );
    }
    expect(rpc).not.toHaveBeenCalled();
  });
  it("uses the single atomic RPC, returns only a boolean, never a credential", async () => {
    expect(await saveInitialSandboxSetup(deps(), actor, pair)).toBe(true);
    expect(rpc).toHaveBeenCalledExactlyOnceWith("admin_initial_sandbox_setup_v1", {
      p_actor: actor,
      p_api_key: pair.api_key,
      p_salt: pair.salt,
      p_standby_salt: pair.standby_salt,
    });
  });
  it("sanitizes refusal and never retries uncertain writes", async () => {
    rpc.mockResolvedValueOnce({ data: false, error: { message: pair.api_key } });
    await expect(saveInitialSandboxSetup(deps(), actor, pair)).rejects.toThrow(
      "Sandbox setup could not be saved",
    );
    expect(rpc).toHaveBeenCalledTimes(1);
  });
});
