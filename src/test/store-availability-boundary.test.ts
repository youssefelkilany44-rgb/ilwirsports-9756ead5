/**
 * The availability fix spans two halves that MUST stay in step:
 *
 *   HALF 1 (database):  migration 20260914050000 appends `available`
 *                       (stock - reserved) to the public variant view.
 *   HALF 2 (client):    src/lib/store-availability.ts reads it, and
 *                       store-public-catalogue.server.ts requests it.
 *
 * If half 2 ships without half 1, PostgREST answers 400 for an unknown column
 * on the variant read — and that is the read the entire storefront depends on,
 * so the failure mode is a dead shop, not a missing number. The reader defends
 * against exactly that by retrying without the column.
 *
 * These assertions keep the two halves honest. They do not run SQL; they pin
 * the contract so a future edit cannot silently drop the safety net.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  PUBLIC_VARIANT_COLUMNS,
  PUBLIC_VARIANT_COLUMNS_WITH_AVAILABILITY,
} from "@/lib/store-public-catalogue.server";

const root = process.cwd();
const read = (p: string) => readFileSync(join(root, p), "utf8");

const MIGRATION = "supabase/migrations/20260914050000_public_variant_available.sql";
const BOUNDARY = "supabase/migrations/20260912100000_public_catalogue_boundary_reconcile.sql";
const READER = "src/lib/store-public-catalogue.server.ts";

describe("half 1 — the database publishes a derived, sellable number", () => {
  it("the migration exists", () => {
    expect(() => read(MIGRATION)).not.toThrow();
  });

  it("derives `available` as stock - reserved, clamped at zero", () => {
    const sql = read(MIGRATION);
    expect(sql).toMatch(/greatest\(\s*coalesce\(v\.stock,\s*0\)\s*-\s*coalesce\(v\.reserved,\s*0\),\s*0\)\s+as\s+available/i);
  });

  it("uses CREATE OR REPLACE so the view's grants survive", () => {
    // A plain DROP+CREATE would drop the anon/authenticated SELECT grants and
    // take the public catalogue offline until they were re-issued.
    const sql = read(MIGRATION);
    expect(sql).toMatch(/create\s+or\s+replace\s+view\s+public\.store_public_product_variants/i);
    expect(sql).not.toMatch(/drop\s+view\s+(if\s+exists\s+)?public\.store_public_product_variants/i);
  });

  it("preserves the security_barrier and the existing column order", () => {
    const sql = read(MIGRATION);
    expect(sql).toMatch(/security_barrier\s*=\s*true/i);
    // The original projection must appear unchanged, with `available` appended.
    expect(sql).toMatch(
      /select v\.id, v\.product_id, v\.package_id, v\.sku, v\.size, v\.color,\s*v\.price_cents, v\.stock, v\.sort, v\.gtin, v\.mpn,/i,
    );
  });

  it("touches no table and moves no data", () => {
    const sql = read(MIGRATION).replace(/--[^\n]*/g, "");
    expect(sql).not.toMatch(/\b(insert|update|delete|truncate|alter\s+table)\b/i);
  });

  it("keeps `reserved` out of the public contract", () => {
    // The whole point of publishing a DERIVED number is that the operational
    // column stays private. If `reserved` ever appears in the public view, this
    // fix has been solved the wrong way.
    // Remove the INTENDED derivation first, then assert `reserved` is gone.
    // A naive "does the file mention v.reserved" check would fail on the
    // correct expression itself (stock - reserved), which is exactly the
    // mistake this comment exists to prevent repeating.
    const sql = read(MIGRATION);
    const withoutDerivation = sql.replace(/greatest\([\s\S]*?\)\s+as\s+available/i, "");
    expect(withoutDerivation).not.toMatch(/\bv\.reserved\b/i);
    expect(sql).not.toMatch(/as\s+reserved\b/i);
    expect(read(BOUNDARY)).toMatch(/reserved is operational and excluded/i);
  });
});

describe("half 2 — the client reads it and survives its absence", () => {
  it("requests `available` only through the dedicated projection", () => {
    // Keeping it out of PUBLIC_VARIANT_COLUMNS is what makes the fallback
    // possible: a caller that needs the legacy shape still has one.
    expect(PUBLIC_VARIANT_COLUMNS).not.toContain("available");
    expect(PUBLIC_VARIANT_COLUMNS_WITH_AVAILABILITY).toContain("available");
    expect(PUBLIC_VARIANT_COLUMNS_WITH_AVAILABILITY).toContain(PUBLIC_VARIANT_COLUMNS);
  });

  it("never uses a `*` projection", () => {
    expect(PUBLIC_VARIANT_COLUMNS).not.toContain("*");
    expect(PUBLIC_VARIANT_COLUMNS_WITH_AVAILABILITY).not.toContain("*");
  });

  it("retries WITHOUT `available` when the column is missing", () => {
    // This is the deploy-order safety net. Without it, shipping the client
    // before the migration is applied is a total storefront outage.
    const src = read(READER);
    expect(src).toContain("isMissingColumnError");
    expect(src).toMatch(/variants\s*=\s*await\s+readVariants\(PUBLIC_VARIANT_COLUMNS\)/);
  });

  it("still fails loudly on any OTHER variant read error", () => {
    // The fallback must not become a blanket swallow. A real error — a revoked
    // grant, a missing view — has to keep throwing PublicCatalogueError.
    const src = read(READER);
    expect(src).toMatch(/if\s*\(variants\.error\)\s*throw\s+new\s+PublicCatalogueError\(\s*"product variants"/);
  });

  it("recognises the PostgREST/Postgres missing-column codes", () => {
    const src = read(READER);
    expect(src).toContain("42703");
    expect(src).toContain("PGRST204");
  });
});

describe("the availability decision has exactly one owner", () => {
  const CALL_SITES = [
    "src/components/store/Storefront.tsx",
    "src/components/store/ProductDetail.tsx",
    "src/routes/_authenticated/wishlist.tsx",
  ];

  it("no surface decides availability from raw `stock` any more", () => {
    // The original defect: six independent `(variant.stock ?? 0) > 0` checks.
    // Any reintroduction is a regression, so this asserts on the SOURCE.
    const offenders = CALL_SITES.filter((file) => /stock\s*\?\?\s*0\)\s*>\s*0/.test(read(file)));
    expect(offenders, `Raw stock comparisons reintroduced in: ${offenders.join(", ")}`).toEqual([]);
  });

  it("every surface imports the shared availability module", () => {
    const missing = CALL_SITES.filter((file) => !read(file).includes("@/lib/store-availability"));
    expect(missing, `Not using the shared availability module: ${missing.join(", ")}`).toEqual([]);
  });

  it("the badge layer sums sellable units, not on-hand stock", () => {
    const src = read("src/lib/store-badges.server.ts");
    expect(src).toContain("sumAvailable");
    expect(src).not.toMatch(/total\s*\+=\s*Math\.max\(0,\s*Number\(v\?\.stock/);
  });
});
