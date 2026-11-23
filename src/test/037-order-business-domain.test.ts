import { describe, expect, it } from "vitest";
import { classifyOrderBusinessDomain, requiresCompetitionReview } from "@/lib/store/order-business-domain";

describe("Spec 037 order money/fulfillment domain", () => {
  it("classifies confirmed competition entitlement with zero merchandise", () => {
    expect(classifyOrderBusinessDomain({
      order_items: [],
      order_entitlements: [{ kind: "flex_entry", state: "fulfilled" }],
    })).toEqual({ business_domain: "competition", entitlement_only: true });
  });

  it("keeps genuine physical and digital store-product orders in commerce", () => {
    expect(classifyOrderBusinessDomain({
      order_items: [{ product_kind: "physical" }],
      order_entitlements: [],
    })).toEqual({ business_domain: "store_product", entitlement_only: false });
    expect(classifyOrderBusinessDomain({
      order_items: [{ product_kind: "digital_download" }],
      order_entitlements: [],
    })).toEqual({ business_domain: "store_product", entitlement_only: false });
  });

  it("does not silently drop future mixed baskets", () => {
    expect(classifyOrderBusinessDomain({
      order_items: [{ id: "jersey" }],
      order_entitlements: [{ kind: "flex_entry" }],
    })).toEqual({ business_domain: "mixed", entitlement_only: false });
    expect(requiresCompetitionReview({ business_domain: "mixed", entitlement_only: false })).toBe(true);
    expect(requiresCompetitionReview({ business_domain: "store_product", entitlement_only: false })).toBe(false);
  });

  it("retains ambiguous historical rows as unclassified for manual reconciliation", () => {
    expect(classifyOrderBusinessDomain({
      order_items: [],
      order_entitlements: [],
    })).toEqual({ business_domain: "unclassified", entitlement_only: false });
    expect(classifyOrderBusinessDomain({})).toEqual({
      business_domain: "unclassified", entitlement_only: false,
    });
  });
});
