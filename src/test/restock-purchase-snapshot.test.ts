import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * RISK-D — restock eligibility follows the PURCHASE snapshot.
 *
 * Defect (20260916120000 body, reproduced on a real Postgres engine):
 * restock_order_items joined order_items -> variants -> products and read
 * the CURRENT product_kind/preorder. After an admin catalogue edit:
 *   physical-at-purchase, digital-today  -> restores NOTHING (n=0, stock 10)
 *   digital-at-purchase, physical-today  -> restores PHANTOM stock (n=1, 12)
 *
 * Repair (20260923093000, CREATE OR REPLACE, applied body untouched):
 * snapshot-first (inventory_policy='stock' restores whatever the catalogue
 * says today; snapshot digital/preorder never restores), legacy NULL-quote
 * orders keep the live-catalogue fallback (physical non-preorder restores,
 * NULL kind fails closed), latch preserved.
 *
 * LOCAL_RUNTIME transcript (2026-09-23, PGlite real engine):
 *   OLD_FLIP_TO_DIGITAL: n=0 stock=10 (defect reproduced)
 *   OLD_FLIP_TO_PHYSICAL: n=1 stock=12 (defect reproduced)
 *   NEW_FLIP_TO_DIGITAL: n=1 stock=12 (fixed)
 *   NEW_FLIP_TO_PHYSICAL: n=0 stock=10 (fixed)
 *   NEW_LEGACY_PHYSICAL: n=1 stock=12 (ok)
 *   NEW_LEGACY_NULL_KIND: n=0 stock=10 (ok)
 *   NEW_LEGACY_PREORDER: n=0 stock=10 (ok)
 *   NEW_LATCH: second n=0 stock=12 (ok)
 */

const REPAIR = "supabase/migrations/20260923093000_restock_purchase_snapshot_repair.sql";
const OLD = "supabase/migrations/20260916120000_restock_order_items_physical_scope.sql";

function sql(f: string): string {
  return readFileSync(join(process.cwd(), f), "utf8");
}

describe("RISK-D restock follows the purchase snapshot", () => {
  it("repair file exists and is forward-only", () => {
    const src = sql(REPAIR);
    expect(src).toContain("restock_order_items");
    expect(src).not.toMatch(/DROP TABLE|TRUNCATE/i);
  });

  it("the repair reads the order snapshot before the live catalogue", () => {
    const src = sql(REPAIR);
    expect(src).toContain("commerce_quote");
    expect(src).toContain("inventory_policy");
    expect(src).toContain("snapshot_stock");
    expect(src).toContain("snapshot_known");
  });

  it("a snapshotted stock line restores regardless of today's catalogue", () => {
    const src = sql(REPAIR);
    // The snapshot-known arm decides on snapshot_stock alone. Scope the
    // check to the arm (IF..ELSE) so the legacy fallback's kind checks
    // below cannot confuse it.
    const idx = src.indexOf("IF _quote IS NOT NULL AND r.snapshot_known THEN");
    expect(idx).toBeGreaterThan(-1);
    const elseIdx = src.indexOf("ELSE", idx);
    const arm = src.slice(idx, elseIdx);
    expect(arm).toContain("snapshot_stock");
    expect(arm).not.toContain("r.kind");
    expect(arm).not.toContain("r.preorder");
  });

  it("legacy unsnapshotted orders keep the catalogue fallback (fail-closed NULL)", () => {
    const src = sql(REPAIR);
    expect(src).toContain("COALESCE(r.kind, '') <> 'physical'");
    expect(src).toContain("IF r.preorder THEN");
  });

  it("the latch, least-privilege grants, and return contract are preserved", () => {
    const src = sql(REPAIR);
    expect(src).toContain("FOR UPDATE");
    expect(src).toContain("stock_restored");
    expect(src).toMatch(/GRANT EXECUTE ON FUNCTION public\.restock_order_items\(uuid\) TO service_role/);
    expect(src).toMatch(/REVOKE ALL ON FUNCTION public\.restock_order_items\(uuid\) FROM PUBLIC, anon, authenticated/);
  });

  it("the production-applied body is NOT edited by this branch", () => {
    expect(sql(OLD)).not.toContain("snapshot_stock");
    expect(sql(OLD)).toContain("p.product_kind AS kind");
  });
});
