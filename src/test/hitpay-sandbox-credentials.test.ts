import { describe, it, expect } from "vitest";
import { checkHitpaySandboxCredentials } from "@/lib/hitpay-mode";

describe("S-R01: HitPay Sandbox Credential Verification", () => {
  it("verifies sandbox credentials presence when configured", () => {
    const check = checkHitpaySandboxCredentials({
      HITPAY_MODE: "sandbox",
      HITPAY_API_KEY: "sandbox_secret_key_12345",
      HITPAY_SALT: "sandbox_salt_secret_67890",
    });

    expect(check.ok).toBe(true);
    expect(check.mode).toBe("sandbox");
    expect(check.hasApiKey).toBe(true);
    expect(check.hasSalt).toBe(true);
    // Secret values are NEVER leaked into the returned object
    expect(JSON.stringify(check)).not.toContain("sandbox_secret_key_12345");
    expect(JSON.stringify(check)).not.toContain("sandbox_salt_secret_67890");
  });

  it("accepts mode-specific sandbox bindings used by the real checkout resolver", () => {
    const check = checkHitpaySandboxCredentials({
      HITPAY_MODE: "sandbox",
      HITPAY_SANDBOX_API_KEY: "sandbox_mode_key_12345",
      HITPAY_SANDBOX_SALT: "sandbox_mode_salt_67890",
    });

    expect(check).toMatchObject({
      ok: true,
      mode: "sandbox",
      hasApiKey: true,
      hasSalt: true,
    });
    expect(JSON.stringify(check)).not.toContain("sandbox_mode_key_12345");
    expect(JSON.stringify(check)).not.toContain("sandbox_mode_salt_67890");
  });

  it("negative control 1: unset API key fails closed with named reason", () => {
    const check = checkHitpaySandboxCredentials({
      HITPAY_MODE: "sandbox",
      HITPAY_SALT: "sandbox_salt_secret_67890",
    });

    expect(check.ok).toBe(false);
    expect(check.hasApiKey).toBe(false);
    expect(check.reason).toBe("Missing HITPAY_API_KEY in environment.");
  });

  it("negative control 2: unset salt fails closed with named reason", () => {
    const check = checkHitpaySandboxCredentials({
      HITPAY_MODE: "sandbox",
      HITPAY_API_KEY: "sandbox_secret_key_12345",
    });

    expect(check.ok).toBe(false);
    expect(check.hasSalt).toBe(false);
    expect(check.reason).toBe("Missing HITPAY_SALT in environment.");
  });

  it("negative control 3: live mode fails closed with named reason (refuses sandbox operations)", () => {
    const check = checkHitpaySandboxCredentials({
      HITPAY_MODE: "live",
      HITPAY_API_KEY: "live_key",
      HITPAY_SALT: "live_salt",
    });

    expect(check.ok).toBe(false);
    expect(check.mode).toBe("live");
    expect(check.reason).toContain("sandbox mode is required for this operation");
  });

  it("negative control 4: missing both fails closed", () => {
    const check = checkHitpaySandboxCredentials({
      HITPAY_MODE: "sandbox",
    });

    expect(check.ok).toBe(false);
    expect(check.hasApiKey).toBe(false);
    expect(check.hasSalt).toBe(false);
    expect(check.reason).toBe("Missing both HITPAY_API_KEY and HITPAY_SALT in environment.");
  });
});
