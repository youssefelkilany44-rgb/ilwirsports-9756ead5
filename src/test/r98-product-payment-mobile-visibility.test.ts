// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const src = readFileSync("src/components/store/ProductDetail.tsx", "utf8");
const mobileStart = src.indexOf('data-testid="pdp-payment-mobile"');
const desktopStart = src.indexOf('ref={inlineCtaRef} className="mt-8 hidden lg:block"');

describe("R98 Spec 028 product payment availability across mobile and desktop", () => {
  it("renders the authoritative payment-status component in the mobile page flow before the desktop-only section", () => {
    expect(mobileStart).toBeGreaterThan(0);
    expect(desktopStart).toBeGreaterThan(mobileStart);
    const mobile = src.slice(mobileStart - 90, desktopStart);
    expect(mobile).toContain('mt-3 lg:hidden');
    expect(mobile).toContain('<ProductPaymentChips');
    expect(mobile).toContain('!isExternalLink');
    expect(src.match(/<ProductPaymentChips\s/g)).toHaveLength(2);
  });

  it("uses identical verified payment status, product read and retry for each breakpoint, never a separate source", () => {
    const mobile = src.slice(mobileStart, desktopStart);
    const desktop = src.slice(desktopStart, src.indexOf('/* Spec 028 T032', desktopStart));
    for (const segment of [mobile, desktop]) {
      expect(segment).toContain('resolved={productRails}');
      expect(segment).toContain('isChecking={productRailsQuery.isFetching || rails.isLoading || rails.isRefreshing}');
      expect(segment).toContain('isPaused={rails.isPaused}');
      expect(segment).toContain('isError={productRailsQuery.isError || rails.isError}');
      expect(segment).toContain('void productRailsQuery.refetch(); void rails.refetch();');
    }
  });
});