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
 *    (offset resolves to 0px on nav-less /product/* — docked flush)
 *  - bar carries its own safe-area padding (--action-bar-pad-bottom)
 *  - BottomNav suppresses itself on /product/* AND releases the height token
 *  - page reserves the measured bar height, not a fixed 9rem guess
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
    expect(block).toContain('paddingBottom: "var(--action-bar-pad-bottom)"');
    // The old flat pb-3 would leave the home indicator uncovered once docked.
    expect(block).not.toMatch(/className=\{`[^`]*\bpb-3\b/);
  });

  it("PDP docks the bar flush (offset 0, safe area inside the bar) — no floating gap", () => {
    const pdp = src("components/store/ProductDetail.tsx");
    expect(pdp).toContain('"--action-bar-offset": "0px"');
    expect(pdp).toContain(
      '"--action-bar-pad-bottom": "max(env(safe-area-inset-bottom, 0px), 0.75rem)"',
    );
    // NEGATIVE CONTROL: the 16px floating offset that let FAQ rows show
    // (and take taps) beneath the bar must be gone.
    expect(pdp).not.toContain("env(safe-area-inset-bottom, 0px) + 16px");
    expect(stickyBlock()).toContain('data-docked="bottom"');
  });

  it("BottomNav suppresses itself on /product/* and releases the height token", () => {
    const nav = src("components/layout/BottomNav.tsx");
    expect(nav).toContain('path.startsWith("/product/")');
    expect(nav).toContain("if (isPdp) return null");
    expect(nav).toContain("releaseBottomNavHeight(root)");
  });

  it("does not reserve a hidden bottom nav again in the PDP shell", () => {
    const shell = src("components/layout/AppShell.tsx");
    expect(shell).toContain('path.startsWith("/product/")');
    expect(shell).toContain('isProductDetail\n            ? "var(--kb-inset, 0px)"');
    expect(shell).toContain('data-testid="app-shell-content"');
  });

  it("page reserves the measured bar height so wrapped controls do not trap content", () => {
    const pdp = src("components/store/ProductDetail.tsx");
    expect(pdp).toContain("pb-[calc(var(--action-bar-offset)+var(--pdp-buy-bar-height,9rem)+0.75rem)]");
    expect(pdp).toContain("ref={setStickyBarNode}");
    expect(pdp).toContain("new ResizeObserver(measure)");
    expect(pdp).not.toContain("pb-[calc(var(--action-bar-offset)+9rem)]");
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
