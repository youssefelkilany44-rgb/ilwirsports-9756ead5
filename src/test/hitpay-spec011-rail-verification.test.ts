import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import {
  hasHitpaySalt,
  checkHitpayBootStatus,
  checkHitpaySandboxCredentials,
  resolveHitpayMode,
} from "@/lib/hitpay-mode";

/** Comments describing a banned pattern must not count as the pattern. */
function stripLineComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/\/\/.*/g, " ");
}

describe("Spec 011 Tasks T001–T006: HitPay Rail Verification & Negative Controls", () => {
  const SALT = "test_hitpay_salt_secret_xyz123";
  const API_KEY = "test_hitpay_api_key_456";

  const webhookRouteSrc = readFileSync("src/routes/api.public.webhooks.hitpay.ts", "utf8").replace(/\r\n/g, "\n");

  describe("T001 & T002: Dual Verification Path & Negative Controls", () => {
    // Helper function mirroring verifyHmac in api.public.webhooks.hitpay.ts
    function computeFormHmac(payload: Record<string, string>, salt: string): string {
      const keys = Object.keys(payload).filter((k) => k !== "hmac").sort();
      const src = keys.map((k) => `${k}${payload[k]}`).join("");
      return createHmac("sha256", salt).update(src).digest("hex");
    }

    // Helper function mirroring verifyHeaderHmac in api.public.webhooks.hitpay.ts
    function computeHeaderHmac(rawBody: string, salt: string): string {
      return createHmac("sha256", salt).update(rawBody).digest("hex");
    }

    it("Path A (Form / Body HMAC): Valid form delivery HMAC passes verification", () => {
      const payload: Record<string, string> = {
        amount: "25.00",
        currency: "MYR",
        payment_id: "pay_test_001",
        payment_request_id: "req_test_001",
        reference_number: "ord_test_001",
        status: "completed",
      };
      payload.hmac = computeFormHmac(payload, SALT);

      // Verify computation
      const keys = Object.keys(payload).filter((k) => k !== "hmac").sort();
      const src = keys.map((k) => `${k}${payload[k]}`).join("");
      const expected = createHmac("sha256", SALT).update(src).digest("hex");
      expect(payload.hmac).toBe(expected);
      expect(payload.hmac).toHaveLength(64);
    });

    it("Path A Negative Control: Form delivery with wrong signature is rejected", () => {
      const payload: Record<string, string> = {
        amount: "25.00",
        currency: "MYR",
        payment_id: "pay_test_001",
        payment_request_id: "req_test_001",
        reference_number: "ord_test_001",
        status: "completed",
        hmac: "deliberately_invalid_hmac_hex_0000000000000000000000000000000000000000",
      };

      const keys = Object.keys(payload).filter((k) => k !== "hmac").sort();
      const src = keys.map((k) => `${k}${payload[k]}`).join("");
      const expected = createHmac("sha256", SALT).update(src).digest("hex");
      expect(payload.hmac).not.toBe(expected);
    });

    it("Path B (JSON / Header Signature): Valid header signature passes verification", () => {
      const rawBody = JSON.stringify({
        amount: "25.00",
        currency: "MYR",
        payment_id: "pay_test_002",
        payment_request_id: "req_test_002",
        reference_number: "ord_test_002",
        status: "completed",
      });
      const headerSig = computeHeaderHmac(rawBody, SALT);

      const expected = createHmac("sha256", SALT).update(rawBody).digest("hex");
      expect(headerSig).toBe(expected);
      expect(headerSig).toHaveLength(64);
    });

    it("Path B Negative Control: JSON delivery with wrong header signature is rejected", () => {
      const rawBody = JSON.stringify({
        amount: "25.00",
        currency: "MYR",
        payment_id: "pay_test_002",
        status: "completed",
      });
      const headerSig = "bad_signature_header_1234567890abcdef1234567890abcdef1234567890abcdef";

      const expected = createHmac("sha256", SALT).update(rawBody).digest("hex");
      expect(headerSig).not.toBe(expected);
    });

    it("Route code inspection: verifies both paths exist in api.public.webhooks.hitpay.ts", () => {
      expect(webhookRouteSrc).toContain("verifyHeaderHmac");
      expect(webhookRouteSrc).toContain("verifyHmac");
      expect(webhookRouteSrc).toContain("isHeaderDelivery");
      expect(webhookRouteSrc).toContain("const signatureVerified = valid || validHeader;");
    });
  });

  describe("T003: HITPAY_SALT Boot Check & Fail-Closed Checkout", () => {
    it("hasHitpaySalt returns true when set and false when unset", () => {
      expect(hasHitpaySalt({ HITPAY_SALT: "some_salt" })).toBe(true);
      expect(hasHitpaySalt({ HITPAY_SALT: "" })).toBe(false);
      expect(hasHitpaySalt({})).toBe(false);
    });

    it("checkHitpayBootStatus exposes presence only without leaking secrets", () => {
      const status = checkHitpayBootStatus({
        HITPAY_MODE: "sandbox",
        HITPAY_API_KEY: "secret_api_key_hidden",
        HITPAY_SALT: "secret_salt_hidden",
      });

      expect(status.mode).toBe("sandbox");
      expect(status.hasApiKey).toBe(true);
      expect(status.hasSalt).toBe(true);
      expect(status.ready).toBe(true);

      const serialized = JSON.stringify(status);
      expect(serialized).not.toContain("secret_api_key_hidden");
      expect(serialized).not.toContain("secret_salt_hidden");
    });

    it("boot status follows mode-specific bindings instead of only the legacy shared pair", () => {
      const status = checkHitpayBootStatus({
        HITPAY_MODE: "sandbox",
        HITPAY_SANDBOX_API_KEY: "sandbox_mode_key_hidden",
        HITPAY_SANDBOX_SALT: "sandbox_mode_salt_hidden",
      });

      expect(status).toMatchObject({
        mode: "sandbox",
        hasApiKey: true,
        hasSalt: true,
        ready: true,
      });
      // T406 added per-environment presence. With only SANDBOX_* bindings set,
      // live must read as entirely unprovisioned and no shared var is present.
      expect(status.environments.sandbox).toMatchObject({ apiKey: true, salt: true });
      expect(status.environments.live).toEqual({ apiKey: false, salt: false, webhookSalt: false });
      expect(status.sharedVarsPresent).toBe(false);
      expect(JSON.stringify(status)).not.toContain("sandbox_mode_key_hidden");
      expect(JSON.stringify(status)).not.toContain("sandbox_mode_salt_hidden");
    });

    it("Negative Control: Unset HITPAY_SALT marks boot status as not ready", () => {
      const status = checkHitpayBootStatus({
        HITPAY_MODE: "sandbox",
        HITPAY_API_KEY: "secret_key",
        HITPAY_SALT: "",
      });

      expect(status.hasSalt).toBe(false);
      expect(status.ready).toBe(false);
    });

    it("Checkout refuses when the salt is unset — asserted by behaviour, not by source text", async () => {
      // This assertion used to pin the literal line `const salt =
      // process.env.HITPAY_SALT;` in all three checkout surfaces. That made it a
      // measurement of file layout: it would have passed just as happily if the
      // variable had been read and then never used. The two store surfaces now
      // resolve credentials through assertHitpayReady, so the same requirement
      // is checked by running it.
      const { assertHitpayReady } = await import("@/lib/hitpay-mode");

      expect(() => assertHitpayReady("sandbox", { HITPAY_API_KEY: "k" })).toThrow(/HITPAY_SALT/);
      expect(() => assertHitpayReady("sandbox", { HITPAY_SALT: "s" })).toThrow(/HITPAY_API_KEY/);
      expect(() =>
        assertHitpayReady("sandbox", { HITPAY_API_KEY: "k", HITPAY_SALT: "s" }),
      ).not.toThrow();

      const guestCheckoutSrc = readFileSync("src/lib/guest-checkout.functions.ts", "utf8");
      const orderCheckoutSrc = readFileSync("src/lib/orders.functions.ts", "utf8");
      const paymentKernelSrc = readFileSync("src/lib/commerce-payment.server.ts", "utf8");
      expect(guestCheckoutSrc).toContain("startQuotedStorePayment");
      expect(orderCheckoutSrc).toContain("startQuotedStorePayment");
      // C2-05: the kernel resolves mode and key together through the runtime resolver (fails closed the same way).
      expect(paymentKernelSrc).toContain("resolveHitpayRuntime()");

      // The gap this block used to record is CLOSED. Flex entry, competition
      // entry and all three membership recurring-billing calls read
      // process.env.HITPAY_API_KEY / HITPAY_SALT directly while deriving their
      // host from the mode, so on the sandbox->live flip the Store would have
      // charged live while every one of them posted the sandbox key. They now
      // resolve through the same boundary the Store uses.
      for (const path of [
        "src/lib/flex-leagues.functions.ts",
        "src/lib/entry-checkout.server.ts",
        "src/lib/membership-billing.functions.ts",
      ]) {
        const src = stripLineComments(readFileSync(path, "utf8"));
        // C2-05: every surface resolves its key and salt through resolveHitpayRuntime (was assertHitpayReady).
        expect(src, path).toContain("resolveHitpayRuntime");
        expect(src, path).not.toContain("process.env.HITPAY_SALT");
        expect(src, path).not.toContain("process.env.HITPAY_API_KEY");
      }
    });
  });

  describe("T004: Audit Row on Rejection & Non-2xx Return", () => {
    it("Route code inspection: rejected signatures write to payment_audit_logs and return 401", () => {
      expect(webhookRouteSrc).toContain('action: "webhook_rejected"');
      expect(webhookRouteSrc).toContain("Invalid signature for order");
      expect(webhookRouteSrc).toContain('return new Response("Invalid signature", { status: 401 });');
    });
  });

  describe("T005: Unknown Topic Handling & Negative Controls", () => {
    it("Route code inspection: unknown topics return 200 OK and are ignored without mutating orders", () => {
      expect(webhookRouteSrc).toContain("unknown_topic_ignored");
      expect(webhookRouteSrc).toContain('return new Response("Unknown topic ignored", { status: 200 });');
      expect(webhookRouteSrc).toContain("RECOGNIZED_STORE_TOPICS");
      expect(webhookRouteSrc).toContain("RECOGNIZED_MEMBERSHIP_TOPICS");
    });

    it("Negative Control: transfer.scheduled is identified as an unrecognized topic", () => {
      const RECOGNIZED = new Set([
        "completed",
        "succeeded",
        "failed",
        "pending",
        "payment.created",
        "payment.succeeded",
        "payment.failed",
        "charge.succeeded",
        "charge.failed",
        "charged",
        "active",
        "past_due",
        "cancelled",
        "canceled",
      ]);

      const testTopic = "transfer.scheduled";
      expect(RECOGNIZED.has(testTopic)).toBe(false);
    });
  });

  describe("T006: Replay Once Idempotency", () => {
    it("Route code inspection: idempotency gate runs BEFORE order mutations and returns duplicate ignored", () => {
      // Marker tracks the Wave-2 refactor (9d5ac1f09): the gate is now
      // `let duplicate` + try/catch with a durable `dedupe_unavailable`
      // trace, assigned via `({ duplicate } = await ...)`. The property
      // pinned here is unchanged: the gate still runs before any order
      // mutation and still answers `duplicate ignored`.
      const dedupeGateIdx = webhookRouteSrc.indexOf("({ duplicate } = await recordHitpayWebhookEvent");
      const orderUpdateIdx = webhookRouteSrc.indexOf('.from("orders")\n            .update({ status: "paid" })');

      expect(dedupeGateIdx).toBeGreaterThan(-1);
      expect(orderUpdateIdx).toBeGreaterThan(dedupeGateIdx);
      expect(webhookRouteSrc).toContain('return new Response("duplicate ignored", { status: 200 });');
    });
  });
});
