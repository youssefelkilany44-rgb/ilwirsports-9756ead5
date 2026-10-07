/**
 * Phase D v3 D-054 — owner has TWO sandbox webhook endpoints pointing at
 * /api/public/webhooks/hitpay ("SAND BOX ILWIRSPORTS" Sep 05 and
 * "HITPAY_SANDBOX_SALT" Oct 07). HitPay signs each delivery with that
 * endpoint's own salt, so the verifier must accept every registered salt.
 */
import { describe, expect, it } from "vitest";
import { createHmac } from "node:crypto";
import { resolveEventWebhookSalts, webhookDeliveryMode, saltFingerprint } from "@/lib/hitpay-mode";
import { verifyHeaderHmac } from "@/routes/api.public.webhooks.hitpay";

const A = "endpointSaltAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
const B = "endpointSaltBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB";
const API = "apiKeySaltZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZ";

describe("multiple per-endpoint webhook salts", () => {
  const env = { HITPAY_MODE: "sandbox", HITPAY_SANDBOX_WEBHOOK_SALT: `${A}, ${B}`, HITPAY_SANDBOX_SALT: API };
  it("splits a comma-separated *_WEBHOOK_SALT into separate candidates, API salt last", () => {
    const c = resolveEventWebhookSalts("sandbox", env);
    expect(c.map((x) => x.value)).toEqual([A, B, API]);
    expect(c.map((x) => x.name)).toEqual(["HITPAY_SANDBOX_WEBHOOK_SALT#1", "HITPAY_SANDBOX_WEBHOOK_SALT#2", "HITPAY_SANDBOX_SALT"]);
  });
  it("a delivery from EITHER endpoint verifies", () => {
    const body = JSON.stringify({ id: "x", status: "succeeded" });
    for (const salt of [A, B]) {
      const sig = createHmac("sha256", salt).update(body).digest("hex");
      const ok = resolveEventWebhookSalts("sandbox", env).some((c) => verifyHeaderHmac(body, sig, c.value));
      expect(ok).toBe(true);
    }
    const forged = createHmac("sha256", "wrong").update(body).digest("hex");
    expect(resolveEventWebhookSalts("sandbox", env).some((c) => verifyHeaderHmac(body, forged, c.value))).toBe(false);
  });
  it("API-key salt never splits (it is one value)", () => {
    const c = resolveEventWebhookSalts("sandbox", { HITPAY_SANDBOX_SALT: "a,b" });
    expect(c.map((x) => x.value)).toEqual(["a,b"]);
  });
  it("delivery mode is still recognised with the #n suffix", () => {
    expect(webhookDeliveryMode("HITPAY_SANDBOX_WEBHOOK_SALT#2", "live")).toBe("sandbox");
    expect(webhookDeliveryMode("HITPAY_LIVE_WEBHOOK_SALT#1", "sandbox")).toBe("live");
  });
  it("fingerprint is short and does not reveal the salt", async () => {
    const fp = await saltFingerprint(A);
    expect(fp).toMatch(/^[0-9a-f]{6}$/);
    expect(A).not.toContain(fp);
  });
});
