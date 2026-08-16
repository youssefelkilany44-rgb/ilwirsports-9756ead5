import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";

describe("Store query-projection audit", () => {
  const storeFunctionsSrc = readFileSync(
    resolve(__dirname, "../lib/store.functions.ts"),
    "utf-8",
  );
  const storePreviewFunctionsSrc = readFileSync(
    resolve(__dirname, "../lib/store-preview.functions.ts"),
    "utf-8",
  );
  const storePublicFunctionsSrc = readFileSync(
    resolve(__dirname, "../lib/store-public.functions.ts"),
    "utf-8",
  );
  const cartFunctionsSrc = readFileSync(
    resolve(__dirname, "../lib/cart.functions.ts"),
    "utf-8",
  );

  it("listProducts projects all required product-level fields for StorefrontProduct", () => {
    // Extract listProducts select query string
    const match = storeFunctionsSrc.match(/export const listProducts[\s\S]*?\.select\(\s*["'`]([\s\S]*?)["'`]\s*\)/);
    expect(match).toBeTruthy();
    const selectStr = match![1];

    const requiredProductFields = [
      "id",
      "slug",
      "title",
      "description",
      "price_cents",
      "compare_at_price_cents",
      "currency",
      "status",
      "preorder",
      "metadata",
      "spin_frames",
      "video_url",
      "video_poster_url",
      "video_aspect",
      "primary_media",
      "created_at",
    ];

    for (const field of requiredProductFields) {
      expect(selectStr).toContain(field);
    }
  });

  it("listProducts projects all required variant-level fields for QuickAddSheet & Cart", () => {
    const match = storeFunctionsSrc.match(/product_variants\(([\s\S]*?)\)/);
    expect(match).toBeTruthy();
    const variantSelectStr = match![1];

    const requiredVariantFields = [
      "id",
      "size",
      "color",
      "sku",
      "stock",
      "price_cents",
      "package_id",
      "product_packages:package_id",
    ];

    for (const field of requiredVariantFields) {
      expect(variantSelectStr).toContain(field);
    }
  });

  it("getPreviewStorefront projects all required product & variant fields matching live storefront", () => {
    const match = storePreviewFunctionsSrc.match(/export const getPreviewStorefront[\s\S]*?supabaseAdmin[\s\S]*?\.from\("products"\)[\s\S]*?\.select\(\s*["'`]([\s\S]*?)["'`]\s*\)/);
    expect(match).toBeTruthy();
    const selectStr = match![1];

    const requiredFields = [
      "id",
      "slug",
      "title",
      "description",
      "price_cents",
      "compare_at_price_cents",
      "currency",
      "status",
      "is_active",
      "preorder",
      "metadata",
      "spin_frames",
      "video_url",
      "video_poster_url",
      "video_aspect",
      "primary_media",
      "created_at",
      "product_images(url, position)",
    ];

    for (const field of requiredFields) {
      expect(selectStr).toContain(field);
    }

    const variantMatch = selectStr.match(/product_variants\(([\s\S]*?)\)/);
    expect(variantMatch).toBeTruthy();
    const variantStr = variantMatch![1];
    expect(variantStr).toContain("id");
    expect(variantStr).toContain("size");
    expect(variantStr).toContain("color");
    expect(variantStr).toContain("sku");
    expect(variantStr).toContain("stock");
    expect(variantStr).toContain("price_cents");
    expect(variantStr).toContain("package_id");
    expect(variantStr).toContain("product_packages:package_id");
  });

  it("getPreviewCart projects product_kind so digital items handle shipping correctly in sandbox", () => {
    const match = storePreviewFunctionsSrc.match(/export const getPreviewCart[\s\S]*?\.from\("preview_cart_items"\)[\s\S]*?\.select\(\s*["'`]([\s\S]*?)["'`]\s*\)/);
    expect(match).toBeTruthy();
    const selectStr = match![1];

    expect(selectStr).toContain("product_kind");
  });

  it("getCart projects product_kind for shipping logic", () => {
    const match = cartFunctionsSrc.match(/export const getCart[\s\S]*?\.from\("cart_items"\)[\s\S]*?\.select\(\s*["'`]([\s\S]*?)["'`]\s*\)/);
    expect(match).toBeTruthy();
    const selectStr = match![1];

    expect(selectStr).toContain("product_kind");
  });

  it("getProductSeo projects all fields required for Product/Offer schema and social cards", () => {
    const match = storePublicFunctionsSrc.match(/export const getProductSeo[\s\S]*?\.from\("products"\)[\s\S]*?\.select\(\s*["'`]([\s\S]*?)["'`]\s*\)/);
    expect(match).toBeTruthy();
    const selectStr = match![1];

    const requiredSeoFields = [
      "id",
      "slug",
      "title",
      "description",
      "price_cents",
      "compare_at_price_cents",
      "currency",
      "status",
      "preorder",
      "metadata",
      "faq",
      "video_url",
      "video_poster_url",
      "video_width",
      "video_height",
      "primary_media",
      "product_images(url, position)",
      "product_variants(price_cents, stock)",
    ];

    for (const field of requiredSeoFields) {
      expect(selectStr).toContain(field);
    }
  });
});
