import { describe, expect, it } from "vitest";
import { mergeHitpayCredentialPresence } from "@/lib/hitpay-runtime.server";

const env = (values: Record<string, string | undefined>) => values as any;

describe("HitPay credential presence (R028-50)", () => {
  it("reports live Vault slots as configured even when the environment is empty", () => {
    const result = mergeHitpayCredentialPresence(
      "live",
      { live_api_key: { last4: "1234" }, live_salt: { last4: "5678" } },
      env({}),
    );
    expect(result.ready).toBe(true);
    expect(result.hasApiKey).toBe(true);
    expect(result.hasSalt).toBe(true);
    expect(result.source).toBe("vault");
    expect(result.environments.live.source).toBe("vault");
  });

  it("does not treat a partial live Vault pair as ready", () => {
    const result = mergeHitpayCredentialPresence(
      "live",
      { live_api_key: { last4: "1234" } },
      env({ HITPAY_API_KEY: "sandbox-key", HITPAY_SALT: "sandbox-salt" }),
    );
    expect(result.ready).toBe(false);
    expect(result.vaultPartial).toBe(true);
    expect(result.sharedVarsPresent).toBe(true);
    expect(result.source).toBe("none");
  });

  it("uses the environment pair whole for sandbox", () => {
    const result = mergeHitpayCredentialPresence(
      "sandbox",
      {},
      env({ HITPAY_SANDBOX_API_KEY: "key", HITPAY_SANDBOX_SALT: "salt" }),
    );
    expect(result.ready).toBe(true);
    expect(result.source).toBe("env");
    expect(result.environments.sandbox.source).toBe("env");
  });

  it("fails closed when neither source has a complete pair", () => {
    const result = mergeHitpayCredentialPresence("sandbox", {}, env({}));
    expect(result.ready).toBe(false);
    expect(result.source).toBe("none");
    expect(result.hasApiKey).toBe(false);
    expect(result.hasSalt).toBe(false);
  });
});
