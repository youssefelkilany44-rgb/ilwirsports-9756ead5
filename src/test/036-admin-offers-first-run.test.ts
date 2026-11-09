import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
const offers = readFileSync("src/routes/admin.store.offers.tsx", "utf8");
const state = readFileSync("src/components/admin/StoreAdminSurfaceState.tsx", "utf8");

describe("Spec036 O12: first-offer setup and safe admin states", () => {
  it("does not replace the creation forms with an empty page when there are no offers", () => {
    expect(offers).toContain("const hasConfiguredOffers = Boolean(");
    expect(offers).toContain("isEmpty={false}");
    expect(offers).not.toContain("isEmpty={!hasOffers}");
    expect(offers).toContain("data-testid=\"admin-store-offers-first-run\"");
    expect(offers).toContain("<GwpSection");
    expect(offers).toContain("<TiersSection");
    expect(offers).toContain("<BannerSection");
    expect(offers).toContain("<PromoCodesSection");
  });
  it("keeps failed/denied/loading states distinct and retriable", () => {
    expect(offers).toContain("isLoading={list.isLoading}");
    expect(offers).toContain("error={list.error}");
    expect(offers).toContain("list.refetch()");
    expect(state).toContain("if (isLoading)");
    expect(state).toContain("if (isRestricted || (error && isAdminDenied(error)))");
    expect(state).toContain("if (error)");
  });
});
