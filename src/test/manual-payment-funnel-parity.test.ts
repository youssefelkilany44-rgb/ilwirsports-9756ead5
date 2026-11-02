import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Money-funnel parity: the store analytics funnel counts revenue from
 * store_events `payment_success` rows. The HitPay webhook emits that event, but
 * the two ADMIN manual-approval paths (DuitNow approval + a payment marked
 * succeeded) also turn an order `paid` — so they MUST emit the same event, or
 * every non-HitPay sale is invisible in the funnel. Deduped by (event, order_id)
 * so a later webhook for the same order can never double-count.
 */
const admin = readFileSync(join(process.cwd(), "src/lib/admin.functions.ts"), "utf8");

function bodyOf(name: string): string {
  const start = admin.indexOf(`export const ${name} =`);
  if (start < 0) throw new Error(`handler ${name} not found`);
  const end = admin.indexOf("\nexport const ", start + 1);
  return end === -1 ? admin.slice(start) : admin.slice(start, end);
}

describe("admin manual-paid paths emit payment_success (funnel parity)", () => {
  it("approveManualPayment (DuitNow) delegates to the one CAS/revenue path", () => {
    const body = bodyOf("approveManualPayment");
    expect(body).toContain("updatePaymentStatusCore(");
    expect(body).toContain('status: "succeeded"');
  });

  // Revenue event, amount/currency and admin alert behavior are exercised by
  // admin-payment-server-boundary.test.ts through the real payment core.
});
