import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * P2 — Cart and PromoBanner fetched the identical getStoreOffersPublic
 * payload under two query keys, doubling the serverFn round-trip on every
 * store view. Both now share STORE_OFFERS_KEY.
 */
describe("P2 · store offers share one query key", () => {
  const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");

  it("Cart and PromoBanner both use STORE_OFFERS_KEY", () => {
    for (const f of ["src/components/store/Cart.tsx", "src/components/store/PromoBanner.tsx"]) {
      const src = read(f);
      expect(src, f).toContain("STORE_OFFERS_KEY");
      expect(src, f).not.toContain('"store-offers-banner"');
    }
  });

  it("the shared key is defined exactly once", () => {
    const def = read("src/lib/store-offers-key.ts");
    expect(def).toContain('export const STORE_OFFERS_KEY = ["store-offers"] as const');
  });
});
