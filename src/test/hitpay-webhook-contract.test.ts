import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

describe("T003-033 / FR-003-033: HitPay webhook idempotency and security contract", () => {
  const webhookRouteSrc = readFileSync("src/routes/api.public.webhooks.hitpay.ts", "utf8");

  it("verifies HMAC signature prior to processing or deduplication", () => {
    // The handler tries each configured salt in turn (mode's first), so the
    // single-salt call site this used to anchor on is now inside a loop. The
    // invariant is unchanged and still checked: verification resolves BEFORE
    // the dedupe gate and before any write.
    const hmacCheckIdx = webhookRouteSrc.indexOf(
      "const bodyOk = verifyHmac(payload, candidate.value);",
    );
    const dedupeIdx = webhookRouteSrc.indexOf("recordHitpayWebhookEvent(", hmacCheckIdx);

    expect(hmacCheckIdx).toBeGreaterThan(-1);
    expect(dedupeIdx).toBeGreaterThan(hmacCheckIdx);
    expect(webhookRouteSrc).toContain('new Response("Invalid signature", { status: 401 })');
  });

  it("derives dedupeKey from providerRef, orderId, or recurringBillingId", () => {
    expect(webhookRouteSrc).toContain("const dedupeKey = providerRef ?? orderId ?? recurringBillingId;");
  });

  it("short-circuits duplicate delivery with 200 OK and duplicate ignored message", () => {
    expect(webhookRouteSrc).toContain("if (duplicate) {");
    expect(webhookRouteSrc).toContain('error: "duplicate ignored"');
    expect(webhookRouteSrc).toContain('return new Response("duplicate ignored", { status: 200 });');
  });

  it("guards against missing HITPAY_SALT fail-closed with 500", () => {
    expect(webhookRouteSrc).toContain('return new Response("Not configured", { status: 500 });');
  });

  it("parses official Hitpay-Event-Object/Type headers as a body-status fallback (hit-pay/agent-skills)", () => {
    // Official docs: Hitpay-Event-Object (payment_request, charge, …) +
    // Hitpay-Event-Type (created, updated). Body `status` stays first; the
    // headers feed the topic sets only as bare type words for known payment
    // objects, so the recognized set cannot silently widen.
    expect(webhookRouteSrc).toContain('request.headers.get("hitpay-event-object")');
    expect(webhookRouteSrc).toContain('request.headers.get("hitpay-event-type")');
    expect(webhookRouteSrc).toContain('headerObject === "payment_request"');
  });
});
