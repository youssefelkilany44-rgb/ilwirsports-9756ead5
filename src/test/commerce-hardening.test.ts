import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Commerce remaining P1/P2 invariants (§12).
 *
 * B: the shipping region derives from a client-declared country with no
 * address book — a mismatched postcode means an undeliverable parcel on
 * the wrong rate. Order creation refuses MY/SG postcode↔region mismatch.
 * C: the DuitNow toggle was client-only; the server now enforces it.
 * D: the sweeper protected paid orders but not in-flight provider pages —
 * a live HitPay attempt now blocks the sweep.
 */
const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");

describe("commerce hardening", () => {
  it("order creation refuses postcode↔region mismatch", () => {
    const src = read("src/lib/commerce-order.server.ts");
    expect(src).toMatch(/postcode does not match the selected country/);
    expect(src).toContain("postcodeValidationMessage(quote.shipping_region, input.shipping_postcode)");
    const shared = read("src/lib/store-shipping.ts");
    expect(shared).toMatch(/region === "MY" &&/);
    expect(shared).toMatch(/region === "SG" &&/);
  });

  it("DuitNow proof submission enforces the server-side flag", () => {
    const src = read("src/lib/orders.functions.ts");
    const fn = src.slice(src.indexOf("submitDuitNowProof"));
    expect(fn).toMatch(/payment\.duitnow_enabled/);
    expect(fn).toMatch(/DuitNow payments are currently disabled/);
  });

  it("sweeper protects in-flight provider payment pages", () => {
    const src = read("src/routes/api.public.hooks.sweep-pending-orders.ts");
    expect(src).toMatch(/store_payment_attempts/);
    expect(src).toMatch(/eq\("state", "ready"\)/);
    // Fail-closed: guard outage sweeps nothing.
    expect(src).toMatch(/attempt guard unavailable, swept nothing/);
  });

  it("sweeper still fails closed when payment/webhook guards are blind", () => {
    const src = read("src/routes/api.public.hooks.sweep-pending-orders.ts");
    expect(src).toMatch(/payment guard unavailable, swept nothing/);
    expect(src).toMatch(/webhook guard unavailable, swept nothing/);
  });
});
