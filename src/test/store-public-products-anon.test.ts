// Regression: guest storefront must never silently go empty again.
//
// Migration 20260815072840 narrowed "products read" to authenticated-only while
// the public storefront reads with the anon key — /store rendered its shell with
// zero products and zero errors, because RLS filters silently. Measured on the
// live database on 2026-09-07, before the fix: anon GET /rest/v1/products -> 200
// [], and https://ilwirsports.app/store served zero /product/ links.
//
// The repair is NOT a SELECT policy on the raw table (that version of this file
// asserted one). A row policy protects rows and no columns, and products.metadata
// carries importer provenance. Migration 20260907040000 publishes an explicit
// view instead and closes the table. These tests follow the invariant, not the
// old mechanism: the released catalogue must be reachable by a guest, and the
// filters that define "released" must live in exactly one place.
import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { PUBLIC_PRODUCTS_VIEW } from "@/lib/store-public-catalogue.server";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const migration = join(
  root,
  "supabase",
  "migrations",
  "20260907040000_products_public_read_anon.sql",
);
const storeFns = readFileSync(join(root, "src", "lib", "store.functions.ts"), "utf8");

describe("guest storefront product visibility", () => {
  it("ships a public catalogue a guest can actually read", () => {
    expect(existsSync(migration)).toBe(true);
    const sql = readFileSync(migration, "utf8");
    expect(sql).toMatch(/grant select on public\.store_public_products\s+to anon, authenticated/i);
    // Every filter that defines "released" is in the view definition.
    expect(sql).toMatch(/p\.is_active = true/i);
    expect(sql).toMatch(/p\.status = 'published'/i);
    expect(sql).toMatch(/p\.archived_at is null/i);
    expect(sql).toMatch(/p\.draft_of is null/i);
    expect(sql).toMatch(/p\.publish_at is null or p\.publish_at <= now\(\)/i);
    expect(sql).toMatch(/catalog_visible = true or p\.product_kind = 'power_up'/i);
  });

  it("has no second copy of the release rule in the server query", () => {
    // The old drift check compared the policy's USING clause against the
    // server's .eq() chain, because both existed. One of them had to be the
    // authority; now the database is, and the server states none of them.
    // The server names the shared constant, not the view string, so assert the
    // binding it actually imports — and assert the constant's value separately.
    expect(storeFns).toContain("PUBLIC_PRODUCTS_VIEW");
    expect(PUBLIC_PRODUCTS_VIEW).toBe("store_public_products");
    for (const duplicated of [
      '.eq("is_active", true)',
      '.eq("status", "published")',
      '.is("archived_at", null)',
      '.is("draft_of", null)',
      '.or("catalog_visible.eq.true,product_kind.eq.power_up")',
    ]) {
      expect(storeFns, `${duplicated} would be a second definition of "released"`).not.toContain(
        duplicated,
      );
    }
  });

  it("does not grant anon any write path on the catalogue", () => {
    const sql = readFileSync(migration, "utf8").toLowerCase();
    expect(sql).not.toMatch(/for (insert|update|delete)/);
    expect(sql).not.toMatch(/grant (insert|update|delete)/);
    expect(sql).not.toMatch(/grant all on public\.(products|product_variants) to anon/);
  });
});
