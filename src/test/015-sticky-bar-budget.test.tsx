/**
 * Spec 015 T083 / FR-E03 — the PDP sticky bar fits a ≤80px budget at 375px
 * with the title and the price above the fold, without touching behaviour.
 *
 * jsdom does no layout, so the budget is encoded the repo way (cf.
 * bottom-nav-seven-tabs.test.ts): the Tailwind chrome of the COMPACT
 * (<420px) base state is summed and must fit 80px —
 *   2 (pt-0.5) + 16 (meta line) + 4 (mt-1) + 44 (CTA min-h) + 12 (safe-area
 *   floor, the pinned --action-bar-pad-bottom) + 1 (border-t) = 79.
 * D-097: the old 4pt (pt-1) plus the 1px top border measured 81px; the padding
 * is trimmed to 2pt so the real height is 79px, every tap target stays ≥44px.
 *
 * Untouchables pinned here: the CTA keeps its exact label/price structure
 * and full-width xs line, the buy-now/add-to-cart gating is untouched
 * (same handlers, same disabled matrix), and every control hidden from the
 * compact bar still exists in the buy box (viewCart, express, stepper,
 * same-print note).
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const PDP = read("src/components/store/ProductDetail.tsx");

function stickyBar(): string {
  const start = PDP.indexOf("=== Sticky mobile CTA");
  expect(start).toBeGreaterThan(-1);
  const end = PDP.indexOf("buyNowExpress", start);
  return PDP.slice(start, end);
}

describe("T083 compact title+price meta line", () => {
  it("renders the title and the price in the bar (price duplicated aria-hidden)", () => {
    const bar = stickyBar();
    expect(bar).toContain('data-testid="pdp-sticky-meta"');
    expect(bar).toContain('data-testid="pdp-sticky-title"');
    expect(bar).toContain("displayTitle ?? product.title");
    expect(bar).toContain("formatPriceCents(payableGoodsCents, product.currency)");
    expect(bar).toContain('aria-hidden="true"');
  });

  it("the meta line is a single 16px row that truncates", () => {
    const bar = stickyBar();
    expect(bar).toContain("text-[11px] leading-[16px]");
    expect(bar).toContain("truncate");
  });
});

describe("T083 ≤80px compact budget below 420px", () => {
  it("the bar chrome is 2pt + 16 meta + 4 gap + 44 action (66 structural)", () => {
    const bar = stickyBar();
    expect(bar).toContain("pt-0.5 min-[420px]:pt-2");
    expect(bar).toContain("mt-1 min-[420px]:mt-1.5 flex flex-wrap");
    expect(bar).toContain("min-h-[44px]");
    // 66 structural + the pinned 12px safe-area floor + 1px border = 79.
    expect(PDP).toContain(
      '"--action-bar-pad-bottom": "max(env(safe-area-inset-bottom, 0px), 0.75rem)"',
    );
  });

  it("duplicate extras step aside below 420px (buy box keeps them all)", () => {
    const bar = stickyBar();
    expect(bar).toContain("hidden min-[420px]:block");
    expect(bar).toContain("max-[419px]:hidden");
    // The buy box still renders every one of them: viewCart, express,
    // stepper labels, same-print note.
    expect(PDP).toContain('t("store.pdp.viewCart")');
    expect(PDP).toContain("addSelected(e.currentTarget, { express: true })");
    expect(PDP).toContain('t("store.kit.samePrint")');
  });

  it("the CTA keeps its exact label + price structure and xs full-width line", () => {
    const bar = stickyBar();
    expect(bar).toMatch(/order-3[^"]*basis-full[^"]*sm:order-2 sm:basis-0/);
    expect(bar).toContain('data-testid="pdp-sticky-price"');
    expect(bar).toContain('data-testid="pdp-primary-cta"');
  });
});

describe("T083 no behaviour or docking regression", () => {
  it("flush-dock tokens and the measured height survive", () => {
    const bar = stickyBar();
    expect(bar).toContain(
      'bottom: "calc(var(--action-bar-offset) + var(--kb-inset, 0px))"',
    );
    expect(bar).toContain('paddingBottom: "var(--action-bar-pad-bottom)"');
    expect(bar).toContain('data-docked="bottom"');
    expect(PDP).toContain(
      "pb-[calc(var(--action-bar-offset)+var(--pdp-buy-bar-height,9rem)+0.75rem)]",
    );
    expect(PDP).toContain("new ResizeObserver(measure)");
  });

  it("add-to-cart / buy-now gating is untouched", () => {
    const bar = stickyBar();
    // 2026-10-05 F-012: a signed-out account-bound line swaps the action for
    // "Sign in to buy"; every other line keeps the exact original gate.
    expect(bar).toContain("disabled={!signInToBuy && (!priceReady || !isPurchasable");
    expect(bar).toContain("addSelected(e.currentTarget)");
    expect(bar).toContain("data-free-claim={isFreeLine");
  });
});
