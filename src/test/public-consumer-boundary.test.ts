import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  PUBLIC_IMAGE_COLUMNS,
  PUBLIC_PACKAGE_COLUMNS,
  PUBLIC_PRODUCT_COLUMNS,
  PUBLIC_PRODUCTS_VIEW,
  PUBLIC_PRODUCT_IMAGES_VIEW,
  PUBLIC_PRODUCT_PACKAGES_VIEW,
  PUBLIC_PRODUCT_VARIANTS_VIEW,
  PUBLIC_VARIANT_COLUMNS,
} from "@/lib/store-public-catalogue.server";

const root = process.cwd();

function read(relativePath: string): string {
  return readFileSync(join(root, relativePath), "utf8");
}

function range(source: string, start: string, end: string): string {
  const from = source.indexOf(start);
  const to = source.indexOf(end, from + start.length);
  if (from < 0 || to < 0) throw new Error(`Could not isolate ${start}`);
  return source.slice(from, to);
}

function publicBoundaryViolations(source: string): string[] {
  const violations: string[] = [];
  if (/\.from\(\s*["'`]products["'`]\s*\)/.test(source)) violations.push("raw products");
  if (/\.from\(\s*["'`]product_images["'`]\s*\)/.test(source)) {
    violations.push("raw product_images");
  }
  if (/\.from\(\s*["'`]product_variants["'`]\s*\)/.test(source)) {
    violations.push("raw product_variants");
  }
  if (/product_images\s*\(/.test(source)) violations.push("nested raw product_images");
  if (/product_variants\s*\(/.test(source)) violations.push("nested raw product_variants");
  if (/\.select\(\s*["'`][^"'`]*\*[^"'`]*["'`]\s*\)/.test(source)) {
    violations.push("public select wildcard");
  }
  return violations;
}

const seoSource = range(
  read("src/lib/store-public.functions.ts"),
  "export const getProductSeo",
  "export const getLiveStorefrontContent",
);
const feedSource = range(
  read("src/lib/store-feed.server.ts"),
  "export async function loadFeedItems",
  "/* ---------- CSV helpers ---------- */",
);
const bundleSource = range(
  read("src/lib/store-bundles.functions.ts"),
  "export const getBundleForProduct",
  "/** Add every in-stock variant from a bundle",
);
const bundleStockSource = range(
  read("src/lib/store-bundles.functions.ts"),
  "/** Add every in-stock variant from a bundle",
  "// -------- Admin CRUD --------",
);
const gwpSource = range(
  read("src/lib/store-offers.functions.ts"),
  "async function fetchActiveGwp",
  "async function fetchActiveTiers",
);
const bannerSource = range(
  read("src/lib/store-offers.functions.ts"),
  "async function fetchLiveBanner",
  "/**\n * Public offers snapshot",
);
const sitemapSource = read("src/routes/sitemap-products[.]xml.ts");

describe("public consumer catalogue boundary", () => {
  it("NEGATIVE CONTROL: rejects raw, nested, and wildcard public reads", () => {
    const unsafe = [
      'client.from("products").select("id")',
      'client.from("products").select("id, product_images(url), product_variants(stock)")',
      'client.from("store_public_products").select("*")',
    ].join("\n");
    expect(publicBoundaryViolations(unsafe)).toEqual([
      "raw products",
      "nested raw product_images",
      "nested raw product_variants",
      "public select wildcard",
    ]);
  });

  it("has no raw catalogue or public wildcard reads in owned public consumers", () => {
    for (const [name, source] of Object.entries({
      seo: seoSource,
      feed: feedSource,
      bundles: bundleSource,
      bundleStock: bundleStockSource,
      gwp: gwpSource,
      banner: bannerSource,
    })) {
      expect(publicBoundaryViolations(source), `${name} crossed the public boundary`).toEqual([]);
    }
  });

  it("uses the four named live views and explicit projections", () => {
    expect(PUBLIC_PRODUCTS_VIEW).toBe("store_public_products");
    expect(PUBLIC_PRODUCT_IMAGES_VIEW).toBe("store_public_product_images");
    expect(PUBLIC_PRODUCT_VARIANTS_VIEW).toBe("store_public_product_variants");
    expect(PUBLIC_PRODUCT_PACKAGES_VIEW).toBe("store_public_product_packages");
    for (const projection of [
      PUBLIC_PRODUCT_COLUMNS,
      PUBLIC_IMAGE_COLUMNS,
      PUBLIC_VARIANT_COLUMNS,
      PUBLIC_PACKAGE_COLUMNS,
    ]) {
      expect(projection).not.toContain("*");
    }
    // 015 T015 moved the explicit projection behind `readPublicProductRows`
    // (which applies PUBLIC_PRODUCT_COLUMNS and falls back on a missing-column
    // error). The intent — a named view plus an explicit, wildcard-free
    // projection — is unchanged, so assert the seam rather than the literal.
    expect(seoSource).toContain("PUBLIC_PRODUCTS_VIEW");
    expect(seoSource).toContain("readPublicProductRows");
    expect(seoSource).toContain("hydratePublicProductChildren");
    expect(feedSource).toContain("PUBLIC_PRODUCTS_VIEW");
    expect(feedSource).toContain("readPublicProductRows");
    expect(feedSource).toContain("hydratePublicProductChildren");
    expect(bundleSource).toContain("PUBLIC_PRODUCTS_VIEW");
    expect(bundleSource).toContain("PUBLIC_PRODUCT_COLUMNS");
    expect(bundleSource).toContain("hydratePublicProductChildren");
    expect(bundleStockSource).toContain("PUBLIC_PRODUCT_VARIANTS_VIEW");
    expect(bundleStockSource).toContain("PUBLIC_VARIANT_COLUMNS");
    expect(gwpSource).toContain("PUBLIC_PRODUCTS_VIEW");
    expect(gwpSource).toContain("PUBLIC_PRODUCT_COLUMNS");
    expect(gwpSource).toContain("hydratePublicProductChildren");
    expect(sitemapSource).toContain('.from("store_public_products")');
    expect(sitemapSource).toContain('.select("slug, updated_at")');
  });

  it("delegates future, hidden, archived, and draft filtering to the live view", () => {
    const sourceConsumers = [seoSource, feedSource, bundleSource, gwpSource, sitemapSource].join(
      "\n",
    );
    for (const duplicatedPredicate of [
      '.eq("is_active", true)',
      '.eq("status", "published")',
      '.is("archived_at", null)',
      '.is("draft_of", null)',
      "publish_at",
      "catalog_visible",
    ]) {
      expect(sourceConsumers, `${duplicatedPredicate} must remain owned by the view`).not.toContain(
        duplicatedPredicate,
      );
    }

    const migrationFiles = readdirSync(join(root, "supabase", "migrations"))
      .filter((file) => file.endsWith(".sql"))
      .sort()
      .map((file) => read(`supabase/migrations/${file}`))
      .filter(
        (sql) =>
          /create(?: or replace)? view public\.store_public_products/i.test(sql) &&
          /p\.publish_at\s+is\s+null\s+or\s+p\.publish_at\s*<=\s*now\(\)/i.test(sql),
      );
    expect(
      migrationFiles.length,
      "a live catalogue view with its release predicate must exist",
    ).toBeGreaterThan(0);
    const latestView = migrationFiles[migrationFiles.length - 1];
    expect(latestView).toMatch(/p\.is_active\s*=\s*true/i);
    expect(latestView).toMatch(/p\.status\s*=\s*'published'/i);
    expect(latestView).toMatch(/p\.archived_at\s+is\s+null/i);
    expect(latestView).toMatch(/p\.draft_of\s+is\s+null/i);
    expect(latestView).toMatch(/p\.publish_at\s+is\s+null\s+or\s+p\.publish_at\s*<=\s*now\(\)/i);
    expect(latestView).toMatch(
      /catalog_visible\s*=\s*true\s+or\s+p\.product_kind\s*=\s*'power_up'/i,
    );
  });

  it("keeps the banner public projection exact and leaves admin wildcards outside it", () => {
    expect(bannerSource).toContain(
      '"id, headline, subtext, link_url, link_label, starts_at, ends_at, active, dismissible, variant"',
    );
    expect(bannerSource).not.toMatch(/\.select\(\s*["'`]\s*\*/);
    expect(read("src/lib/store-offers.functions.ts")).toContain(
      'supabaseAdmin.from("store_gwp_offers").select("*")',
    );
  });
});
