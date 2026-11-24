import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Step 5 — narrow-viewport collision guards (320–430px).
 *
 * Geometry: 2-col grid at 320px gives 134px cards; the text zone beside the
 * 44px quick-add button is ~54px, so any non-wrapping price/scarcity line
 * slides under the button or clips at the card's overflow-hidden boundary —
 * the owner screenshot. Guards (browser proof still UNVERIFIED — no browser
 * in this environment — but every mechanism is pinned):
 *  1. Product grids collapse to one column below 360px.
 *  2. Card price rows wrap and use tighter compact tracking; digits are
 *     never truncated.
 *  3. The PDP low-stock nudge wraps inside its pill.
 *  4. The sticky buy bar keeps safe-area padding, wrap layout and a
 *     truncated (not overflowing) CTA label.
 */
const ROOT = process.cwd();
const read = (p: string) => readFileSync(resolve(ROOT, p), "utf8");

describe("store grids collapse below 360px", () => {
  it("product grids are single-column base with a 360px two-column step", () => {
    const src = read("src/components/store/Storefront.tsx");
    const grids = src.match(/grid grid-cols-1 min-\[360px\]:grid-cols-2(?: lg:grid-cols-3)? gap-3/g) ?? [];
    // Four product grids + the loading skeleton share the rule.
    expect(grids.length).toBeGreaterThanOrEqual(5);
    // No bare two-column product grid remains (pillar strip is exempt: it
    // centers short labels with break-words, not prices beside buttons).
    const bare = (src.match(/grid grid-cols-2 gap-3 px-5/g) ?? []).length;
    expect(bare).toBe(0);
  });
});

describe("card prices never collide with the quick-add button", () => {
  it("compact member-price row wraps with tighter tracking", () => {
    const src = read("src/components/membership/MemberPrice.tsx");
    expect(src).toContain("flex flex-wrap items-baseline");
    expect(src).toContain("text-[12px] tracking-[0.1em]");
  });

  it("no price span is truncated (digits are never hidden)", () => {
    // Strip all comments first: guard comments themselves say "truncated".
    const src = read("src/components/membership/MemberPrice.tsx")
      .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
      .split("\n")
      .filter((l) => {
        const t = l.trim();
        return !t.startsWith("//") && !t.startsWith("*") && !t.startsWith("/*");
      })
      .join("\n");
    expect(src).not.toMatch(/truncate/);
  });
});

describe("PDP scarcity + sticky bar stay inside the viewport", () => {
  it("low-stock nudge wraps inside its pill", () => {
    const src = read("src/components/store/ProductDetail.tsx");
    expect(src).toContain("pdp-low-stock");
    expect(src).toMatch(/max-w-full flex-wrap/);
  });

  it("sticky bar keeps safe-area padding, wrap layout and truncated CTA", () => {
    const src = read("src/components/store/ProductDetail.tsx");
    expect(src).toContain("env(safe-area-inset-bottom");
    expect(src).toContain("flex flex-wrap items-center gap-2");
    expect(src).toContain("pdp-primary-cta");
    expect(src).toMatch(/min-w-0 truncate/);
  });
});
