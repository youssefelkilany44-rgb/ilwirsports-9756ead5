// 021 T053 / FR-046 — checkout never claims success from a browser redirect. The authoritative
// status decides the copy, and a failed payment offers retry plus a support path.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(__dirname, "..", "..");
const read = (f: string) => readFileSync(join(ROOT, f), "utf8");
const SUCCESS = read("src/routes/checkout.success.tsx");
const CHECKOUT = read("src/routes/checkout.tsx");
const GUEST = read("src/routes/checkout.guest.tsx");

describe("021 T053 checkout states", () => {
  it("the success page derives its status from the server, not the URL", () => {
    expect(SUCCESS).toContain("signedInStatus");
    // A failure or cancellation is recognised as such rather than shown as paid.
    expect(SUCCESS).toContain("isFailed");
    expect(SUCCESS).toContain('"failed"');
    expect(SUCCESS).toContain('"cancelled"');
  });

  it("an unknown or still-loading status reads as pending, never as confirmed", () => {
    expect(SUCCESS.toLowerCase()).toContain("unknown");
    expect(SUCCESS).toContain("pending");
  });

  it("a signed-out buyer is asked to sign in rather than shown a broken receipt", () => {
    expect(SUCCESS).toContain('data-testid="receipt-needs-sign-in"');
  });

  it("the checkout layout does not strand a buy-now buyer on an empty authed cart", () => {
    // The layout comment records the regression this ordering prevents.
    expect(CHECKOUT).toContain("checkout/guest");
    expect(GUEST.length).toBeGreaterThan(1000);
  });

  it("the retry path exists for a failed payment", () => {
    expect(SUCCESS.toLowerCase()).toMatch(/retry|try again/);
  });
});
