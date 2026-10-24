import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * HitPay LIVE-MODE pre-flight guards.
 *
 * Contract when HITPAY_MODE=live is toggled:
 *   1. HMAC SHA256 verification stays first, timing-safe, fail-closed.
 *   2. Malformed bodies parse-fail-closed (400) — no unhandled runtime throws
 *      on FPX / Card / DuitNow webhook deliveries or proxy-mangled retries.
 *   3. Every checkout surface targets api.hit-pay.com under live mode and
 *      points its webhook at /api/public/webhooks/hitpay on a resolvable origin.
 *   4. Checkout redirect URLs are host-allowlisted to *.hit-pay.com in live mode.
 */

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");

const WEBHOOK = "src/routes/api.public.webhooks.hitpay.ts";
const ORDERS = "src/lib/orders.functions.ts";
const GUEST = "src/lib/guest-checkout.functions.ts";
const FLEX = "src/lib/flex-leagues.functions.ts";
const MEMBERSHIP = "src/lib/membership-billing.functions.ts";
const PAYMENT_KERNEL = "src/lib/commerce-payment.server.ts";

/** Source with comments removed, for assertions about what the code does. */
function withoutComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .filter((line) => !line.trim().startsWith("//"))
    .join("\n");
}

describe("LIVE-1 · webhook HMAC pipeline (live traffic)", () => {
  const wh = read(WEBHOOK);

  it("verifies timing-safe SHA256 HMAC before any write", () => {
    expect(wh).toContain('createHmac("sha256", salt)');
    expect(wh).toContain("timingSafeEqual");
    // The handler tries each configured salt in turn (mode's first), so the
    // single-salt call site this used to anchor on is now inside a loop. The
    // invariant is unchanged and still checked: verification resolves BEFORE
    // the dedupe gate and before any write.
    const verifyIdx = wh.indexOf("const bodyOk = verifyHmac(payload, candidate.value)");
    expect(verifyIdx).toBeGreaterThan(-1);
    // HMAC must resolve BEFORE the idempotency gate call site.
    const dedupeIdx = wh.indexOf("await recordHitpayWebhookEvent");
    expect(verifyIdx).toBeLessThan(dedupeIdx);
  });

  it("missing signature short-circuits false; invalid → 401 with zero fulfillment", () => {
    expect(wh).toMatch(/if \(!sig\) return false/);
    const invalidBlock = wh.slice(
      wh.indexOf("if (!signatureVerified)"),
      wh.indexOf("// ---- Idempotency gate"),
    );
    expect(invalidBlock).toContain("401");
    expect(invalidBlock).not.toContain('"payments"');
    expect(invalidBlock).not.toContain('"orders"');
  });

  it("no configured salt at all fails closed with 500 — unsigned live traffic never processed", () => {
    // Was `if (!salt)` reading process.env.HITPAY_SALT. The handler now resolves
    // every salt the merchant has configured, so "missing" means the list is
    // empty — which is also the state that used to 500 EVERY delivery the
    // moment the owner switched to mode-specific variables.
    expect(wh).toMatch(/if \(salts\.length === 0\)[\s\S]{0,400}status: 500/);
    // Statements only: the handler's comment explains why reading one fixed
    // variable was wrong, and naming it there must not fail this check.
    expect(withoutComments(wh)).not.toContain("process.env.HITPAY_SALT");
  });
});

describe("LIVE-2 · malformed-body parse hardening (no runtime exceptions)", () => {
  const wh = read(WEBHOOK);

  it("body parsing is wrapped try/catch — malformed JSON/form can never throw unhandled", () => {
    const parseBlock = wh.slice(wh.indexOf("Parse fail-closed"), wh.indexOf("const isHeaderDelivery"));
    expect(parseBlock).toContain("try {");
    expect(parseBlock).toMatch(/payload_parse_failed/);
    expect(parseBlock).toContain("status: 400");
  });

  it("non-object JSON payloads (arrays/null/scalars) are rejected as 400, not parsed", () => {
    const parseBlock = wh.slice(wh.indexOf("Parse fail-closed"), wh.indexOf("const isHeaderDelivery"));
    expect(parseBlock).toMatch(/Array\.isArray\(parsed\)/);
    expect(parseBlock).toMatch(/typeof parsed !== "object"/);
  });

  it("object payload values are stringified defensively (nested jsonb cannot crash String())", () => {
    const parseBlock = wh.slice(wh.indexOf("Parse fail-closed"), wh.indexOf("const valid = verifyHmac"));
    expect(parseBlock).toContain("JSON.stringify(v)");
  });

  it("parse rejection happens BEFORE HMAC/write paths — logged with http_status 400", () => {
    const parseFailIdx = wh.indexOf("payload_parse_failed");
    const validIdx = wh.indexOf("const bodyOk = verifyHmac(payload, candidate.value)");
    expect(parseFailIdx).toBeGreaterThan(-1);
    expect(validIdx).toBeGreaterThan(-1);
    expect(parseFailIdx).toBeLessThan(validIdx);
  });
});

describe("LIVE-3 · HITPAY_MODE=live endpoint routing across all checkout surfaces", () => {
  const LIVE_BASE = "https://api.hit-pay.com/v1/payment-requests";
  const SANDBOX_BASE = "https://api.sandbox.hit-pay.com/v1/payment-requests";
  const HITPAY_MODE_HELPER = "src/lib/hitpay-mode.ts";

  const surfaces: Array<[string, string]> = [
    ["member store checkout", ORDERS],
    ["guest checkout", GUEST],
    ["flex league entry", FLEX],
  ];

  // These used to assert that each file contained the strings
  // `HITPAY_MODE ?? "sandbox"` and `mode === "live"`. Every file did — and the
  // suite still passed while flex-league entry resolved the env var a fourth,
  // case-sensitive way and mislabelled live charges as sandbox. The assertion
  // is now that no surface resolves it independently at all.
  for (const [label, file] of surfaces) {
    it(`${label}: resolves mode through the shared helper, never its own env read`, () => {
      const src = read(file);
      expect(src, `${label} reads HITPAY_MODE directly`).not.toContain("process.env.HITPAY_MODE");
      if (file === ORDERS || file === GUEST) {
        expect(src).toContain("createQuotedOrder");
        expect(src).toContain("startQuotedStorePayment");
      } else {
        // C2-05: mode and key come from the one runtime resolver (was resolveHitpayMode()).
        expect(src).toContain("resolveHitpayRuntime()");
        // The endpoint is derived from the same value, not rebuilt inline.
        expect(src).toContain("hitpayPaymentRequestsUrl(mode)");
        expect(src).not.toContain(LIVE_BASE);
        expect(src).not.toContain(SANDBOX_BASE);
      }
    });
  }

  it("shared Store payment kernel resolves mode and endpoint exactly once", () => {
    const payment = read(PAYMENT_KERNEL);
    expect(payment).toContain("resolveHitpayRuntime()");
    expect(payment).toContain("hitpayPaymentRequestsUrl(mode)");
    expect(payment).not.toContain(LIVE_BASE);
    expect(payment).not.toContain(SANDBOX_BASE);
  });

  it("the helper is the only place HITPAY_MODE is read", () => {
    expect(read(HITPAY_MODE_HELPER)).toContain("process.env.HITPAY_MODE");
    expect(read(MEMBERSHIP)).not.toContain("process.env.HITPAY_MODE");
  });

  it("membership recurring billing resolves host through the helper", () => {
    const mem = read(MEMBERSHIP);
    // Spec 019 T402: the host is derived from the record's mode, so the call
    // now passes it explicitly rather than relying on the ambient default.
    expect(mem).toContain("hitpayApiBase(mode)");
    // C2-05: the record's mode is stamped from the current-mode resolver (was resolveHitpayMode()).
    expect(mem).toContain("resolveHitpayCurrentMode()");
  });

  // C2-05 re-pin (owner decision 2026-10-24): sandbox webhooks are configured in the HitPay dashboard; live is
  // not set yet. Payment-request creation must NOT send the deprecated `webhook` key (T190). The dashboard is the
  // delivery route. Membership recurring billing still sends the URL on its own HitPay endpoint, so that check
  // keeps its original form. Flagged to the owner as UNVERIFIED for recurring billing.
  it("payment-request creation never sends the deprecated webhook key; delivery is the dashboard endpoint", () => {
    for (const file of [PAYMENT_KERNEL, FLEX]) {
      expect(withoutComments(read(file)), file).not.toMatch(/\bwebhook\s*:/);
      expect(read(file), file).toMatch(/dashboard/i);
    }
    expect(read(MEMBERSHIP)).toContain("/api/public/webhooks/hitpay");
    expect(read("docs/HITPAY_GO_LIVE.md")).toContain("https://ilwirsports.app/api/public/webhooks/hitpay");
  });
});

describe("LIVE-4 · live checkout redirect host allowlist", () => {
  it("membership checkout URLs are restricted to https + *.hit-pay.com hosts in live mode", () => {
    const mem = read(MEMBERSHIP);
    // Allowlist fn exists and gates on both protocol and hostname.
    expect(mem).toMatch(/isAllowedHitPayCheckoutHost/);
    expect(mem).toMatch(/normalizedHost === "hit-pay\.com" \|\| normalizedHost\.endsWith\("\.hit-pay\.com"\)/);
    // Sandbox-only extra host must be gated behind a sandbox-mode check.
    // C2-05: the sandbox-only host is gated on the mode passed into the URL check (was hitpayMode()).
    expect(mem).toMatch(/mode === "sandbox" && normalizedHost === "hitpay-billing-sandbox\.fly\.dev"/);
    // No local URL construction: the returned URL comes from HitPay's response.
    expect(mem).toMatch(/resolveHitPayCheckoutUrl/);
  });

  it("payment-requests flows never force payment_methods[] (FPX/DuitNow follow merchant provisioning)", () => {
    // Forcing methods previously caused 422s on accounts without them enabled.
    for (const [, file] of [
      ["member store checkout", ORDERS],
      ["guest checkout", GUEST],
      ["flex league entry", FLEX],
    ] as Array<[string, string]>) {
      const src = read(file);
      expect(src).not.toMatch(/payment_methods\s*:/);
    }
  });
});
