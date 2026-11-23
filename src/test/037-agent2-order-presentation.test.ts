import { describe, expect, it } from "vitest";
import {
  merchantOrderPresentationKind,
  MERCHANT_ORDER_KIND_COPY,
} from "@/lib/store/merchant-order-presentation";

describe("Spec037 A15/A19 category-specific order presentation", () => {
  it("treats Flex League sandbox entitlement as competition, never physical", () => {
    const kind = merchantOrderPresentationKind({
      business_domain: "competition",
      order_items: [],
      order_entitlements: [{ kind: "flex_entry", state: "fulfilled" }],
    });
    expect(kind).toBe("competition");
    expect(MERCHANT_ORDER_KIND_COPY[kind].title).toContain("Competition");
  });

  it("gates parcel controls to fully verified physical product rows", () => {
    expect(
      merchantOrderPresentationKind({
        business_domain: "store_product",
        order_items: [{ product_kind: "physical" }],
      }),
    ).toBe("physical");
    expect(
      merchantOrderPresentationKind({
        business_domain: "store_product",
        order_items: [{ product_kind: "physical" }, { product_kind: "digital_download" }],
      }),
    ).toBe("mixed_products");
    expect(
      merchantOrderPresentationKind({
        business_domain: "store_product",
        order_items: [{ product_kind: null }],
      }),
    ).toBe("unclassified");
  });

  it("reads persisted quote kinds only when variant identity agrees", () => {
    const quote = { lines: [{ variant_id: "variant-a", product_kind: "physical" }] };
    expect(
      merchantOrderPresentationKind({
        business_domain: "store_product",
        order_items: [{ variant_id: "variant-a" }],
        commerce_quote: quote,
      }),
    ).toBe("physical");
    expect(
      merchantOrderPresentationKind({
        business_domain: "store_product",
        order_items: [{ variant_id: "other" }],
        commerce_quote: quote,
      }),
    ).toBe("unclassified");
    expect(
      merchantOrderPresentationKind({
        business_domain: "store_product",
        order_items: [{ variant_id: "variant-a" }],
        commerce_quote: {
          lines: [
            { variant_id: "variant-a", product_kind: "physical" },
            { variant_id: "variant-a", product_kind: "digital_download" },
          ],
        },
      }),
    ).toBe("unclassified");
  });

  it("uses authoritative product kinds and entitlements, not order title", () => {
    expect(
      merchantOrderPresentationKind({
        business_domain: "store_product",
        order_items: [{ product_kind: "power_up" }],
      }),
    ).toBe("xp");
    expect(
      merchantOrderPresentationKind({
        business_domain: "store_product",
        order_items: [{ product_kind: "digital_download" }],
      }),
    ).toBe("digital");
    expect(
      merchantOrderPresentationKind({
        business_domain: "competition",
        order_items: [],
        order_entitlements: [{ kind: "membership", state: "active" }],
      }),
    ).toBe("membership");
    expect(
      merchantOrderPresentationKind({ business_domain: "unclassified", order_items: [] }),
    ).toBe("unclassified");
  });

  it("fails closed when merchandise domain conflicts with an entitlement", () => {
    expect(
      merchantOrderPresentationKind({
        business_domain: "store_product",
        order_items: [{ product_kind: "physical" }],
        order_entitlements: [{ kind: "flex_entry", state: "fulfilled" }],
      }),
    ).toBe("competition_mixed");
  });

  it("does not represent a mixed competition basket as parcel ready", () => {
    expect(
      merchantOrderPresentationKind({
        business_domain: "mixed",
        order_items: [{ product_kind: "physical" }],
        order_entitlements: [{ kind: "flex_entry", state: "fulfilled" }],
      }),
    ).toBe("competition_mixed");
  });
});
