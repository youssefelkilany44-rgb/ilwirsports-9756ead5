import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const src = readFileSync(resolve(process.cwd(), "src/components/store/ProductDetail.tsx"), "utf8");

describe("PDP mobile edge spacing", () => {
  it("hero grid columns cannot grow past the viewport (min-w-0 tracks)", () => {
    expect(src).toContain("grid grid-cols-1 gap-10 px-4");
    expect(src).toContain("lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]");
  });
  it("pillar carousel snaps cards to the page margin on both sides", () => {
    expect(src).toMatch(/-mx-4 flex snap-x snap-mandatory scroll-px-4/);
  });
  it("pillar carousel has no dead strip under the cards (scrollbar hidden, no bottom pad)", () => {
    expect(src).toMatch(/overflow-x-auto px-4 pb-0 \[scrollbar-width:none\]/);
  });
  it("reviews anchor scrolls clear of the sticky bar/header", () => {
    expect(src).toMatch(/id="pdp-reviews"[^>]*scroll-mt-24/);
  });
});
