import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";
import {
  PUBLIC_IMAGE_COLUMNS,
  PUBLIC_PRODUCT_COLUMNS,
  PUBLIC_VARIANT_COLUMNS,
} from "@/lib/store-public-catalogue.server";

describe("Store query-projection audit", () => {
  const storeFunctionsSrc = readFileSync(resolve(__dirname, "../lib/store.functions.ts"), "utf-8");
  const storePreviewFunctionsSrc = readFileSync(
    resolve(__dirname, "../lib/store-preview.functions.ts"),
    "utf-8",
  );
  const storePublicFunctionsSrc = readFileSync(
    resolve(__dirname, "../lib/store-public.functions.ts"),
    "utf-8",
  );
  const cartFunctionsSrc = readFileSync(resolve(__dirname, "../lib/cart.functions.ts"), "utf-8");

  it("listProducts projects all required product-level fields for StorefrontProduct", () => {
    // Public reads share one projection constant since the catalogue boundary
    // landed; the regex used to scrape it out of the query text and started
    // matching the club embed instead.
    const selectStr = PUBLIC_PRODUCT_COLUMNS;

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

  it("listProducts projects all required variant-level fields for the Cart", () => {
    const requiredVariantFields = [
      "id",
      "size",
      "color",
      "sku",
      "stock",
      "price_cents",
      "package_id",
    ];
    for (const field of requiredVariantFields) {
      expect(PUBLIC_VARIANT_COLUMNS).toContain(field);
    }
    // `product_packages:package_id` was a PostgREST embed alias. The public
    // path resolves packages itself now, so assert the SHAPE the cart reads
    // rather than the syntax that used to produce it.
    const catalogue = readFileSync(
      resolve(__dirname, "../lib/store-public-catalogue.server.ts"),
      "utf-8",
    );
    expect(catalogue).toContain("product_packages:");
    // ...and that the resolution is by package_id, not by position or luck.
    expect(catalogue).toContain("packageById.get(row.package_id)");
  });

  it("getPreviewStorefront projects all required product & variant fields matching live storefront", () => {
    const match = storePreviewFunctionsSrc.match(
      /export const getPreviewStorefront[\s\S]*?supabaseAdmin[\s\S]*?\.from\("products"\)[\s\S]*?\.select\(\s*["'`]([\s\S]*?)["'`]\s*\)/,
    );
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
    const match = storePreviewFunctionsSrc.match(
      /export const getPreviewCart[\s\S]*?\.from\("preview_cart_items"\)[\s\S]*?\.select\(\s*["'`]([\s\S]*?)["'`]\s*\)/,
    );
    expect(match).toBeTruthy();
    const selectStr = match![1];

    expect(selectStr).toContain("product_kind");
  });

  it("getCart projects product_kind for shipping logic", () => {
    const match = cartFunctionsSrc.match(
      /export const getCart[\s\S]*?\.from\("cart_items"\)[\s\S]*?\.select\(\s*["'`]([\s\S]*?)["'`]\s*\)/,
    );
    expect(match).toBeTruthy();
    const selectStr = match![1];

    expect(selectStr).toContain("product_kind");
  });

  it("getProductSeo projects all fields required for Product/Offer schema and social cards", () => {
    // Spec 015: the PDP read goes through `readPublicProductRows`, which owns
    // the explicit projection (base columns + the 015 capability columns) and
    // the degrade-to-base fallback. The intent of this audit is unchanged —
    // an explicit projection through the public view, never `select *` and
    // never the raw table.
    expect(storePublicFunctionsSrc).toMatch(
      /export const getProductSeo[\s\S]*?readPublicProductRows[\s\S]*?\.from\(PUBLIC_PRODUCTS_VIEW\)/,
    );
    const catalogueSrc = readFileSync(
      resolve(process.cwd(), "src/lib/store-public-catalogue.server.ts"),
      "utf8",
    );
    expect(catalogueSrc).toContain("PUBLIC_PRODUCT_COLUMNS_WITH_CAPABILITIES");
    expect(catalogueSrc).not.toMatch(/\.select\("\*"\)/);
    expect(storePublicFunctionsSrc).toContain("hydratePublicProductChildren");
    expect(storePublicFunctionsSrc).not.toContain('.from("products")');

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
    ];

    for (const field of requiredSeoFields) {
      expect(PUBLIC_PRODUCT_COLUMNS).toContain(field);
    }
    expect(PUBLIC_IMAGE_COLUMNS).toContain("url");
    expect(PUBLIC_IMAGE_COLUMNS).toContain("position");
    expect(PUBLIC_VARIANT_COLUMNS).toContain("price_cents");
    expect(PUBLIC_VARIANT_COLUMNS).toContain("stock");
  });
});
