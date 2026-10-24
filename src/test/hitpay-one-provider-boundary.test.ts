import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolveHitpayCredentials, resolveWebhookSalts } from "@/lib/hitpay-mode";

/**
 * Every domain that charges money must resolve its HitPay credential the same
 * way it resolves the URL it sends that credential to.
 *
 * The Store did. Nothing else did. `commerce-payment.server.ts` called
 * `assertHitpayReady()`, which prefers HITPAY_LIVE_API_KEY / HITPAY_SANDBOX_API_KEY
 * over the shared HITPAY_API_KEY — while competition entry, Flex entry, all three
 * membership recurring-billing calls, the refund adapter and the admin replay tool
 * read `process.env.HITPAY_API_KEY` / `HITPAY_SALT` directly and computed their
 * host from the mode.
 *
 * That is the salt trap again, one layer up. On the day the owner adds live
 * variables and flips HITPAY_MODE, the shop charges live and every one of those
 * other paths posts the SANDBOX key to api.hit-pay.com. The failure is
 * per-domain, which is the hardest kind to see: the store works, so the cutover
 * looks successful, while every membership upgrade and every league entry 4xxs.
 */

const SOURCES = {
  "competition entry": "src/lib/entry-checkout.server.ts",
  "flex entry": "src/lib/flex-leagues.functions.ts",
  "membership billing": "src/lib/membership-billing.functions.ts",
  "store checkout": "src/lib/commerce-payment.server.ts",
  "refund adapter": "src/lib/refund/adapters/hitpay-online.ts",
  "admin replay tool": "src/lib/hitpay-replay.functions.ts",
} as const;

/** Strip comments: three assertions in this repo have matched their own prose. */
function code(path: string): string {
  return readFileSync(path, "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/^[ \t]*\/\/[^\n]*$/gm, " ");
}

describe("one HitPay credential resolver, not six", () => {
  for (const [domain, path] of Object.entries(SOURCES)) {
    it(`${domain} never reads the shared credential variables directly`, () => {
      const source = code(path);
      expect(source).not.toMatch(/process\.env\.HITPAY_API_KEY/);
      expect(source).not.toMatch(/process\.env\.HITPAY_SALT\b/);
    });
  }

  it("every money path resolves through hitpay-mode", () => {
    // Positive control for the rule above: absence of a banned string proves
    // nothing on its own — a file that stopped calling HitPay entirely would
    // also pass. Each of these must still be asking the shared resolver.
    for (const [domain, path] of Object.entries(SOURCES)) {
      expect(code(path), domain).toMatch(
        // C2-05: the money paths now ask the runtime resolver (or the current-mode one that stamps rows).
        /resolveHitpayRuntime|resolveHitpayCurrentMode|assertHitpayReady|resolveHitpayCredentials|resolveWebhookSalts|resolveWebhookSaltCandidates|resolveEventWebhookSaltCandidates/,
      );
    }
  });

  it("the refund adapter pairs its key with the host it is pinned to", () => {
    // Its base URL is hitpayApiBase("sandbox") on purpose. A live key posted
    // there is rejected, so the credential has to name the same mode.
    const source = code(SOURCES["refund adapter"]);
    expect(source).toMatch(/resolveHitpayCredentials\(this\.mode\)/);
    expect(source).toMatch(/hitpayApiBase\(this\.mode\)/);
  });
});

describe("the cutover the owner is about to perform", () => {
  // Exactly the environment the owner creates when following the runbook:
  // mode-specific variables added, the old shared ones left behind.
  const CUTOVER = {
    HITPAY_MODE: "LIVE",
    HITPAY_LIVE_API_KEY: "live-key",
    HITPAY_LIVE_SALT: "live-salt",
    HITPAY_API_KEY: "sandbox-key-left-behind",
    HITPAY_SALT: "sandbox-salt-left-behind",
  };

  it("resolves the live key, not the stale shared one", () => {
    const resolved = resolveHitpayCredentials("live", CUTOVER);
    expect(resolved.ok).toBe(true);
    expect(resolved.apiKey).toBe("live-key");
    expect(resolved.salt).toBe("live-salt");
  });

  it("live REFUSES the shared key when it is all there is (it has only ever held sandbox)", () => {
    // The shared HITPAY_API_KEY/HITPAY_SALT are a sandbox-only legacy
    // fallback. Honouring them for live made a missing live key look ready.
    const resolved = resolveHitpayCredentials("live", {
      HITPAY_API_KEY: "the-only-key",
      HITPAY_SALT: "the-only-salt",
    });
    expect(resolved.ok).toBe(false);
    expect(resolved.apiKey).toBe("");
    expect(resolved.missing.join(" ")).toContain("HITPAY_LIVE_API_KEY");
  });

  it("NEGATIVE CONTROL: sandbox still honours the shared key when it is all there is", () => {
    // Today's production has only HITPAY_API_KEY in sandbox; that must not break.
    const resolved = resolveHitpayCredentials("sandbox", {
      HITPAY_API_KEY: "the-only-key",
      HITPAY_SALT: "the-only-salt",
    });
    expect(resolved.ok).toBe(true);
    expect(resolved.apiKey).toBe("the-only-key");
  });

  it("fails closed rather than charging with no key", () => {
    const resolved = resolveHitpayCredentials("live", { HITPAY_MODE: "LIVE" });
    expect(resolved.ok).toBe(false);
    expect(resolved.apiKey).toBe("");
    // The reason names variables so an operator can act on it...
    expect(resolved.reason).toContain("HITPAY_LIVE_API_KEY");
    // ...and never a secret.
    expect(JSON.stringify(resolved)).not.toContain("live-key");
  });

  it("the admin replay tool signs with the salt the webhook verifies first", () => {
    // The recovery tool failing after a cutover is the worst possible timing:
    // it is reached for precisely when deliveries have gone wrong.
    expect(resolveWebhookSalts("live", CUTOVER)[0].name).toBe("HITPAY_LIVE_SALT");
    expect(code(SOURCES["admin replay tool"])).toMatch(/resolveWebhookSaltCandidates\(\)\)\[0\]/);
  });
});

describe("a cancellation that did not cancel", () => {
  const billing = code("src/lib/membership-billing.functions.ts");
  const admin = code("src/lib/membership-admin.functions.ts");

  it("hitpayCancelRecurring no longer answers a quiet false when unconfigured", () => {
    // It used to `return false`, and all three callers discarded the value.
    // The customer was told auto-renew was off and kept being charged.
    // Spec 019 T402: the mode now comes from the record, so assertHitpayReady
    // is called with it (and still fails closed).
    const fn = billing.slice(billing.indexOf("export async function hitpayCancelRecurring"));
    expect(fn.slice(0, 1600)).not.toMatch(/if \(!apiKey\) return false/);
    expect(fn.slice(0, 1600)).toMatch(/resolveHitpayRuntime\(\{ mode \}\)/);
  });

  it("every caller now checks the result instead of discarding it", () => {
    const calls = admin.match(/hitpayCancelRecurring\(/g) ?? [];
    // Three call sites plus three dynamic imports of the same name.
    expect(calls.length).toBeGreaterThanOrEqual(3);
    const checked = admin.match(/const cancelled = await hitpayCancelRecurring\(/g) ?? [];
    expect(checked).toHaveLength(3);
    expect(admin).not.toMatch(/^\s*await hitpayCancelRecurring\(/m);
  });

  it("a failed cancel becomes a row, not a console line", () => {
    expect(admin).toMatch(/reportNonFatalPaymentStep\(/);
    expect(admin).not.toMatch(/console\.warn\(\s*"\[membership-admin\] hitpay cancel failed"/);
    expect(admin).not.toMatch(/console\.warn\(\s*"\[membership\] hitpay cancel failed"/);
    // And it must not swallow it into an empty catch, which is where it started.
    expect(admin).not.toMatch(/await hitpayCancelRecurring\([^)]*\);\s*\n\s*\} catch \{\}/);
  });

  it("the membership flip stays authoritative — the provider call is the side effect", () => {
    // Deliberate: access is governed by the database, so a HitPay outage must
    // not leave a customer paying for a tier they cancelled. The failure is
    // recorded and retryable; it does not reverse the cancellation.
    // The answer must ALSO surface the provider outcome — a bare {ok:true}
    // when HitPay was never told is what let charges continue silently.
    // (Slice from the cancel handler's DB flip through its return.)
    const flipAt = admin.indexOf("cancel_membership_autorenew");
    const retAt = admin.indexOf("return { ok: true, providerCancel }", flipAt);
    const selfCancel = admin.slice(flipAt, retAt + 40);
    expect(selfCancel).toContain('providerCancel = "failed"');
    expect(selfCancel).toContain("reportNonFatalPaymentStep");
  });
});

describe("one recorder for money-adjacent failures", () => {
  it("the webhook and the membership path write through the same function", () => {
    const webhook = code("src/routes/api.public.webhooks.hitpay.ts");
    expect(webhook).toMatch(/logPaymentAudit/);
    // The route must no longer own a second copy of the insert.
    expect(webhook).not.toMatch(/from\("payment_audit_logs"\)\.insert/);
    expect(code("src/lib/payment-audit.server.ts")).toMatch(/from\("payment_audit_logs"\)\.insert/);
  });

  it("recording a failure never becomes the failure", () => {
    const audit = code("src/lib/payment-audit.server.ts");
    const fn = audit.slice(audit.indexOf("export async function logPaymentAudit"));
    expect(fn).toMatch(/try \{/);
    expect(fn).toMatch(/catch \(error\)/);
  });
});
