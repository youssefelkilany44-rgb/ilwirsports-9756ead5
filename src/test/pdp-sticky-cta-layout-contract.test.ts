/**
 * DEF-08 — PDP sticky CTA overlap contract.
 *
 * Audit outcome: SUPERSEDED — the overlap architecture is already correct in
 * tree (token-driven offsets from the DEF-06/P2-320 work, not hard-coded
 * values). No `bottom-0` pinning, no hard-coded 4.5rem/68px/72px offsets on
 * the bar. These tests pin the contract so the exact Antigravity concern
 * (sticky CTA vs app navigation / safe area) cannot regress:
 *
 *  - bar bottom = var(--action-bar-offset) token + var(--kb-inset), never px/rem
 *  - bar carries its own safe-area padding
 *  - BottomNav suppresses itself on /product/* AND releases the height token
 *  - page reserves scroll-end space (offset + 9rem) so no PDP content is trapped
 *  - every bar control >= 44px touch target with visible keyboard focus
 *  - bar is width-ramped (no horizontal overflow) and Ask pill hides on /product
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(__dirname, "..");
const src = (p: string) => readFileSync(join(root, p), "utf8");

function stickyBlock(): string {
  const pdp = src("components/store/ProductDetail.tsx");
  const start = pdp.indexOf("=== Sticky mobile CTA");
  expect(start).toBeGreaterThan(-1);
  // The sticky container through the end of the express button.
  const end = pdp.indexOf("buyNowExpress", start);
  return pdp.slice(start, end);
}

describe("DEF-08 PDP sticky CTA layout contract", () => {
  it("bar bottom is token-driven (nav token + keyboard inset), never hard-coded", () => {
    const block = stickyBlock();
    expect(block).toContain("bottom: \"calc(var(--action-bar-offset) + var(--kb-inset, 0px))\"");
    // (The word bottom-0 appears only in the historical comment above the bar.)
    expect(block).not.toMatch(/className="[^"]*bottom-0/);
    expect(block).not.toMatch(/bottom:\s*["']?\d/);
  });

  it("bar carries its own home-indicator safe-area padding", () => {
    const block = stickyBlock();
    expect(block).toContain("env(safe-area-inset-bottom");
  });

  it("PDP re-scopes the offset to safe-area + gap (nav is absent here)", () => {
    const pdp = src("components/store/ProductDetail.tsx");
    expect(pdp).toContain(
      '"--action-bar-offset": "calc(env(safe-area-inset-bottom, 0px) + 16px)"',
    );
  });

  it("BottomNav suppresses itself on /product/* and releases the height token", () => {
    const nav = src("components/layout/BottomNav.tsx");
    expect(nav).toContain('path.startsWith("/product/")');
    expect(nav).toContain("if (isPdp) return null");
    expect(nav).toContain("releaseBottomNavHeight(root)");
  });

  it("page reserves scroll-end space so content is not trapped under the bar", () => {
    const pdp = src("components/store/ProductDetail.tsx");
    expect(pdp).toContain("pb-[calc(var(--action-bar-offset)+9rem)]");
  });

  it("every sticky-bar control meets the 44px minimum touch target", () => {
    const block = stickyBlock();
    expect(block).toContain("min-h-[44px]");
    expect(block).toContain("h-11");
    // No sub-44px fixed-height buttons inside the bar.
    expect(block).not.toMatch(/className="[^"]*\bh-[789]\b[^"]*"/);
  });

  it("bar controls show visible keyboard focus", () => {
    const block = stickyBlock();
    expect(block).toContain("focus-visible:ring-2");
  });

  it("bar is width-ramped and centered (no horizontal overflow)", () => {
    const block = stickyBlock();
    expect(block).toContain("inset-x-0");
    expect(block).toContain("mx-auto");
    expect(block).toContain("max-w-screen-sm");
  });

  it("Ask pill hides across the shopping funnel (no CTA collision)", () => {
    const pill = src("components/ask-ilwir/FloatingAskPill.tsx");
    expect(pill).toContain('"/product"');
    expect(pill).toContain('"/checkout"');
  });

  it("PDP stays ad-free (no injected layout shifting the bar)", () => {
    const rootTsx = src("routes/__root.tsx");
    expect(rootTsx).toContain('pathname.startsWith("/product")');
  });
});
