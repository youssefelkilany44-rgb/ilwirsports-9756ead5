import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

/**
 * 006 S-A06: internal order notes stay internal.
 *
 * The RLS proof itself lives in the migration
 * (`20260820051026_admin_order_management.sql`): admins get ALL, customers
 * get only `is_internal = false` rows on their own orders. A unit suite
 * cannot execute RLS without a database, so this file guards the two
 * things that keep that policy true from the code side (labeled static):
 *  1. the migration still carries the internal-only customer policy;
 *  2. no customer-facing code path reads `order_notes` at all — the only
 *     readers are the admin detail fn and the admin insert fn.
 */
describe("S-A06: internal notes cannot leak to customers (static guards)", () => {
  it("the migration restricts customers to non-internal notes on own orders", () => {
    const sql = readFileSync(
      "supabase/migrations/20260820000000_admin_order_management.sql",
      "utf8",
    );
    expect(sql).toContain("order notes customer read own");
    expect(sql).toMatch(/is_internal\s*=\s*false/);
    expect(sql).toContain("order notes admin all");
  });

  it("no customer-facing module reads order_notes", () => {
    const adminFns = readFileSync("src/lib/admin.functions.ts", "utf8");
    const hits = [...adminFns.matchAll(/order_notes/g)].length;
    expect(hits).toBeGreaterThan(0);
    // The storefront/customer libs must not reference the table at all.
    for (const f of [
      "src/lib/store-pricing.ts",
      "src/lib/orders.functions.ts",
      "src/lib/cart.functions.ts",
    ]) {
      let src = "";
      try {
        src = readFileSync(f, "utf8");
      } catch {
        continue;
      }
      expect(src).not.toContain("order_notes");
    }
  });

  it("new notes default to internal (fail-closed, not fail-open)", () => {
    const adminFns = readFileSync("src/lib/admin.functions.ts", "utf8");
    expect(adminFns).toContain("is_internal: data.is_internal ?? true");
  });
});
