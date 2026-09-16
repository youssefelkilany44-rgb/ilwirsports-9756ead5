import { describe, expect, it } from "vitest";
import {
  isMerchantFeedEligibleKind,
  MERCHANT_FEED_ELIGIBLE_KINDS,
} from "@/lib/store-feed-kind";

describe("isMerchantFeedEligibleKind", () => {
  it("includes physical products", () => {
    expect(isMerchantFeedEligibleKind("physical")).toBe(true);
  });

  it("excludes power_up digital entitlements from shopping feeds", () => {
    expect(isMerchantFeedEligibleKind("power_up")).toBe(false);
  });

  it("treats a legacy null/undefined kind as a shippable physical product", () => {
    expect(isMerchantFeedEligibleKind(null)).toBe(true);
    expect(isMerchantFeedEligibleKind(undefined)).toBe(true);
  });

  it("never advertises power_up even though it is a valid launch kind", () => {
    // product_kind domain is CHECK IN ('physical','power_up'); only physical ships.
    expect(MERCHANT_FEED_ELIGIBLE_KINDS).toContain("physical");
    expect(MERCHANT_FEED_ELIGIBLE_KINDS as readonly string[]).not.toContain("power_up");
  });

  it("rejects unknown or non-string kinds rather than guessing eligibility", () => {
    expect(isMerchantFeedEligibleKind("digital_download")).toBe(false);
    expect(isMerchantFeedEligibleKind(123)).toBe(false);
    expect(isMerchantFeedEligibleKind({})).toBe(false);
  });
});
