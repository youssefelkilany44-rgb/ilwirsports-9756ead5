import { describe, expect, it } from "vitest";
import { buildParcelExport, type ParcelExportItem } from "@/lib/store/parcel-export";

const reviewTime = "2026-11-23T00:00:00Z";
const base: ParcelExportItem = {
  product: {
    id: "qa-product-not-real",
    title: "DO NOT UPLOAD — TEST CATEGORY JERSEY",
    slug: "qa-category",
    description: "Only synthetic category validation. Never publish or upload.",
    price_cents: 12900,
    currency: "MYR",
    fulfillment_type: "physical",
    requires_package: true,
    metadata: {
      tiktok_category_id: "123456",
      shopee_category_id: "654321",
      brand: "ILWIR SPORTS",
    },
    primary_image: "https://example.com/qa-image-not-a-license.jpg",
    weight_g: 850, length_cm: 30, width_cm: 22, height_cm: 5,
  },
  variants: [
    { id:"qa-size-l",sku:"QA-L-DO-NOT-SELL",size:"L",stock:3,price_cents:12900 },
    { id:"qa-size-xl",sku:"QA-XL-DO-NOT-SELL",size:"XL",stock:0,price_cents:13900 },
  ],
};

function withMarket(format: "tiktok" | "shopee", overrides: Record<string, unknown> = {}): ParcelExportItem {
  const review = {
    category_id: format === "tiktok" ? "123456" : "654321",
    template_filename: format === "tiktok" ? "tiktok-20261024.xlsx" : "shopee-2026-10-29.xlsx",
    reviewed_at: reviewTime,
    required_keys: format === "tiktok" ? ["product_property/100701"] : ["ps_category|0|0"],
    image_rights_cleared: true,
    shipping_verified: true,
  };
  return {
    ...base,
    product: {
      ...base.product,
      metadata: {
        ...base.product.metadata,
        marketplace: {
          [format]: {
            category_id: review.category_id,
            seller_template_review: review,
            category_attributes: { "product_property/100701": "Polyester" },
            delivery: "Standard",
            shipping_channels: { "channel_id.2000": "On" },
            ...overrides,
          },
        },
      },
    },
  };
}

describe("Spec037 A06 exact category-specific local seller preflight (NO acceptance)", () => {
  it.each(["tiktok", "shopee"] as const)(
    "%s rejects unreviewed category data with exact reasons and no upload rows",
    (format) => {
      const result = buildParcelExport([base], format, { requireSellerCategoryReview: true });
      expect(result.rows).toHaveLength(0);
      expect(result.rejected).toHaveLength(2);
      expect(result.rejected[0].reasons)
        .toEqual(expect.arrayContaining(["seller_template","media_rights","shipping_channel"]));
      expect(result.rejected[0].reason).toContain("category");
      expect(result.rejected[0].reason).toContain("XLSX creation alone is not seller acceptance");
    },
  );
  it.each(["tiktok", "shopee"] as const)(
    "%s writes distinct variant rows after merchant category verification only",
    (format) => {
      const result = buildParcelExport([withMarket(format)], format,
        { requireSellerCategoryReview: true });
      expect(result.rejected).toHaveLength(0);
      expect(result.rows).toHaveLength(2);
      expect(result.rawRows).toHaveLength(2);
      expect(result.keyedRows[0]).toBeDefined();
      const joined = JSON.stringify(result.keyedRows);
      expect(joined).toContain("QA-L-DO-NOT-SELL");
      expect(joined).toContain("QA-XL-DO-NOT-SELL");
      expect(joined).toContain("129.00");
      expect(joined).toContain("139.00");
    },
  );
  it("TikTok category attribute must exist in official bundled column map", () => {
    const item = withMarket("tiktok", {
      seller_template_review: {
        category_id:"123456",template_filename:"tiktok-20261024.xlsx",
        reviewed_at:reviewTime,required_keys:["product_property/100397"],
        image_rights_cleared:true,shipping_verified:true,
      },
    });
    const result = buildParcelExport([item], "tiktok", { requireSellerCategoryReview:true });
    expect(result.rows).toHaveLength(0);
    expect(result.rejected[0].reason).toContain("product_property/100397");
    expect(result.rejected[0].reasons).toContain("seller_attribute");
  });
  it("rejects required attribute absent from bundled template rather than inventing it", () => {
    const item = withMarket("tiktok", {
      seller_template_review:{
        category_id:"123456",template_filename:"tiktok-20261024.xlsx",
        reviewed_at:reviewTime,required_keys:["unknown_category_field/999"],
        image_rights_cleared:true,shipping_verified:true,
      },
    });
    const result = buildParcelExport([item],"tiktok",{requireSellerCategoryReview:true});
    expect(result.rejected[0].reason).toContain("not mapped");
    expect(result.rows).toHaveLength(0);
  });
  it("rejects fake rights approval and unconfigured seller shipping", () => {
    const item = withMarket("shopee", {
      shipping_channels: {},
      seller_template_review:{
        category_id:"654321",template_filename:"shopee-2026-10-29.xlsx",
        reviewed_at:reviewTime,required_keys:["ps_category|0|0"],
        image_rights_cleared:false,shipping_verified:true,
      },
    });
    const result = buildParcelExport([item],"shopee",{requireSellerCategoryReview:true});
    expect(result.rejected[0].reasons).toContain("media_rights");
    expect(result.rejected[0].reasons).toContain("shipping_channel");
  });
  it("preserves legacy internal preview separately from strictly preflighted Seller Centre export", () => {
    expect(buildParcelExport([base],"tiktok").rows).toHaveLength(2);
    expect(buildParcelExport([base],"tiktok",{requireSellerCategoryReview:true}).rows).toHaveLength(0);
  });
});
