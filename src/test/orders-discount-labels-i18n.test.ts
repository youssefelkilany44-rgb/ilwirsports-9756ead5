import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const KEYS = ["welcome", "welcomePct", "tier", "tierPct", "bundle", "volume", "promo", "promoCode"].map((k) => `orders.discount.${k}`);

describe("orders page discount labels are translated in all 8 locales", () => {
  const checkout = readFileSync("src/lib/i18n/domains/checkout.ts", "utf8");
  const zh = readFileSync("src/lib/i18n-zh-overrides.ts", "utf8");
  for (const key of KEYS) {
    it(`${key} appears in 7 domain blocks plus zh`, () => {
      expect(checkout.split(`"${key}":`).length - 1).toBe(7);
      expect(zh.split(`"${key}":`).length - 1).toBe(1);
    });
  }
  it("orders.tsx no longer hardcodes English discount labels", () => {
    const src = readFileSync("src/routes/orders.tsx", "utf8");
    expect(src).not.toMatch(/`Welcome discount|"Welcome discount"|"Bundle discount"|"Volume discount"|"Promo discount"/);
  });
});
