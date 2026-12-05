import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const src = readFileSync(resolve(process.cwd(), "src/components/store/ProductDetail.tsx"), "utf8");

describe("PDP size/package taps never move scroll", () => {
  it("syncs ?variant= through the router with resetScroll:false, not raw history.replaceState", () => {
    expect(src).toMatch(/to: "\.",\s+search: .*variant: variantId/s);
    expect(src).toContain("resetScroll: false");
    expect(src).not.toMatch(/window\.history\.replaceState\(/);
  });
});
