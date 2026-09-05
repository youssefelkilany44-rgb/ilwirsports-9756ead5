import { describe, expect, it } from "vitest";
import {
  checkHitpaySandboxCredentials,
  resolveHitpayMode,
} from "@/lib/hitpay-mode";

// AD-HOC T033-S1: runbook sandbox presence-check execution.
// No secrets: only empty/missing env shapes are exercised here.
describe("T033-S1 runbook presence check", () => {
  it("fail-closed: missing everything refuses sandbox op", () => {
    const r = checkHitpaySandboxCredentials({});
    expect(r.ok).toBe(false);
    expect(r.mode).toBe("sandbox");
    expect(r.hasApiKey).toBe(false);
    expect(r.hasSalt).toBe(false);
  });
  it("fail-closed: live mode without live proof refuses sandbox op", () => {
    const r = checkHitpaySandboxCredentials({
      HITPAY_MODE: "live",
      HITPAY_API_KEY: "x",
      HITPAY_SALT: "y",
    });
    expect(r.ok).toBe(false);
    expect(r.mode).toBe("live");
  });
  it("mode confusion: LIVE uppercase still resolves live (never silent sandbox)", () => {
    expect(resolveHitpayMode("LIVE")).toBe("live");
    expect(resolveHitpayMode(undefined)).toBe("sandbox");
    expect(resolveHitpayMode("")).toBe("sandbox");
  });
});
