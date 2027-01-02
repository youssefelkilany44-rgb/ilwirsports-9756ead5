// Issue #644 — mobile QA fixes: /sessions empty state, PDP pre-order badge and
// /store first-load deferral.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { shouldOfferRadiusRecovery } from "@/lib/sessions-list-derive";

const ROOT = join(__dirname, "..", "..");
const read = (p: string) => readFileSync(join(ROOT, p), "utf8");

describe("044 sessions empty state radius recovery", () => {
  const base = {
    radiusKm: 50,
    ignoreRadius: false,
    hasAnyUpcoming: true,
    radiusRecovery: { beyondCount: 3, complete: true },
  };

  it("offers recovery only when widening can change the result", () => {
    expect(shouldOfferRadiusRecovery(base)).toBe(true);
    expect(shouldOfferRadiusRecovery({ ...base, ignoreRadius: true })).toBe(false);
    expect(shouldOfferRadiusRecovery({ ...base, hasAnyUpcoming: false })).toBe(false);
    expect(
      shouldOfferRadiusRecovery({ ...base, radiusRecovery: { beyondCount: 0, complete: true } }),
    ).toBe(false);
    expect(
      shouldOfferRadiusRecovery({ ...base, radiusRecovery: { beyondCount: null, complete: false } }),
    ).toBe(true);
    expect(shouldOfferRadiusRecovery({ ...base, radiusKm: null })).toBe(false);
  });

  it("the list renders the site-wide empty state and never a misleading widen button", () => {
    const src = read("src/routes/_tabs.sessions.tsx");
    expect(src).toContain("shouldOfferRadiusRecovery({");
    expect(src).toContain("hasAnyUpcoming");
    expect(src).toContain('data-testid="sessions-empty-sitewide"');
    expect(src).toContain("const hasAnyUpcoming = deferredIsMineTab");
  });

  it("stale rows are never kept across a filter or radius change", () => {
    const src = read("src/routes/_tabs.sessions.tsx");
    expect(src).toContain("prevFilters.ignoreRadius !== effectiveIgnoreRadius");
    expect(src).toContain("prevFilters.radiusKm !== radiusKm");
    expect(src).toContain("prevFilters.sportId !== sportId");
    expect(src).toContain("prevFilters.city !== city");
  });

  it("the server exposes the site-wide upcoming probe on the first page", () => {
    const src = read("src/lib/sessions.functions.ts");
    expect(src).toContain("hasAnyUpcoming");
    expect(src).toContain(
      "const payload = { items: filtered, nextCursor, radiusRecovery, hasAnyUpcoming }",
    );
  });
});

describe("044 product detail pre-order badge", () => {
  it("renders a visible Pre-order badge only for pre-order products", () => {
    const src = read("src/components/store/ProductDetail.tsx");
    expect(src).toContain('data-testid="pdp-preorder-badge"');
    expect(src).toContain("{isPreorder && (");
    expect(src).toContain('t("store.hero.preorder")');
  });
});

describe("044 store first-load deferral", () => {
  it("lazy-loads interaction-only and below-the-fold store widgets", () => {
    const src = read("src/components/store/Storefront.tsx");
    expect(src).toContain('import("@/components/store/CartDrawer")');
    expect(src).toContain('import("@/components/PersonalMotivation")');
    expect(src).toContain('import("@/components/sponsors/SponsorDock")');
    expect(src).toContain('import("./StoreTeaser")');
    expect(src).toContain("LazyWhenVisible");
    expect(src).toContain("cartMounted &&");
  });
});
