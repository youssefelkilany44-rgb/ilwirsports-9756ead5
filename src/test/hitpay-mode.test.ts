/**
 * HITPAY_MODE is the one setting in this app where being wrong charges a real
 * customer real money, and it is typed by hand exactly once — on launch day.
 *
 * Four checkout surfaces each read it themselves and did not agree. Three
 * lowercased it; flex-league entry compared it raw:
 *
 *     mode: process.env.HITPAY_MODE === "live" ? "live" : "sandbox"
 *
 * So with HITPAY_MODE=LIVE that surface POSTed to api.hit-pay.com — a real
 * charge — and told the client the payment was sandbox.
 */
import { describe, expect, it } from "vitest";
import { resolveHitpayMode, hitpayApiBase, hitpayPaymentRequestsUrl } from "@/lib/hitpay-mode";

describe("resolveHitpayMode", () => {
  it("recognises live however it was typed", () => {
    for (const raw of ["live", "LIVE", "Live", " live ", "\tlive\n"]) {
      expect(resolveHitpayMode(raw), `not recognised: ${JSON.stringify(raw)}`).toBe("live");
    }
  });

  it("defaults to sandbox for anything unset, empty or unrecognised", () => {
    // Fail-safe direction matters: guessing "live" wrong takes money.
    for (const raw of [undefined, "", "   ", "sandbox", "SANDBOX", "test", "prod", "production", "1", "true"]) {
      expect(resolveHitpayMode(raw), `wrongly live: ${JSON.stringify(raw)}`).toBe("sandbox");
    }
  });

  it("does not treat a value merely containing 'live' as live", () => {
    for (const raw of ["livewire", "not-live", "live-ish", "olive"]) {
      expect(resolveHitpayMode(raw), `wrongly live: ${raw}`).toBe("sandbox");
    }
  });
});

describe("endpoint selection follows the same value", () => {
  it("points at the live host only in live mode", () => {
    expect(hitpayApiBase("live")).toBe("https://api.hit-pay.com");
    expect(hitpayApiBase("sandbox")).toBe("https://api.sandbox.hit-pay.com");
  });

  it("builds payment-request URLs off that host", () => {
    expect(hitpayPaymentRequestsUrl("live")).toBe("https://api.hit-pay.com/v1/payment-requests");
    expect(hitpayPaymentRequestsUrl("sandbox")).toBe(
      "https://api.sandbox.hit-pay.com/v1/payment-requests",
    );
  });

  it("the reported mode and the endpoint can never disagree", () => {
    // This is the actual defect: one expression chose the endpoint and a
    // different one produced the label sent back to the client.
    for (const raw of ["LIVE", "live", " Live "]) {
      const mode = resolveHitpayMode(raw);
      expect(hitpayPaymentRequestsUrl(mode)).toContain("api.hit-pay.com");
      expect(hitpayPaymentRequestsUrl(mode)).not.toContain("sandbox");
      expect(mode).toBe("live");
    }
    for (const raw of [undefined, "", "staging"]) {
      const mode = resolveHitpayMode(raw);
      expect(hitpayPaymentRequestsUrl(mode)).toContain("sandbox");
      expect(mode).toBe("sandbox");
    }
  });
});
