// Regression: guest storefront must never silently go empty again.
// Migration 20260815072840 narrowed "products read" to authenticated-only while
// the public storefront reads via the anon key — /store rendered its shell with
// zero products and zero errors (RLS filters silently). This test locks the fix:
// the anon policy exists and its USING clause matches the listProducts filters.
import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const migration = join(root, "supabase", "migrations", "20260907040000_products_public_read_anon.sql");
const storeFns = readFileSync(join(root, "src", "lib", "store.functions.ts"), "utf8");

describe("guest storefront product visibility", () => {
  it("ships an anon SELECT policy for published catalogue rows", () => {
    expect(existsSync(migration)).toBe(true);
    const sql = readFileSync(migration, "utf8");
    expect(sql).toMatch(/for select to anon/i);
    expect(sql).toMatch(/is_active\s*=\s*true/i);
    expect(sql).toMatch(/status\s*=\s*'published'/i);
    expect(sql).toMatch(/archived_at is null/i);
    expect(sql).toMatch(/draft_of is null/i);
    expect(sql).toMatch(/catalog_visible/i);
    expect(sql).toMatch(/power_up/i);
  });

  it("policy USING matches the listProducts server filters (no UI/DB drift)", () => {
    const sql = readFileSync(migration, "utf8").toLowerCase();
    // Every filter the server query applies must have a counterpart in the policy.
    const pairs: Array<[string, string]> = [
      ['.eq("is_active", true)', "is_active = true"],
      ['.eq("status", "published")', "status = 'published'"],
      ['.is("archived_at", null)', "archived_at is null"],
      ['.is("draft_of", null)', "draft_of is null"],
      ["catalog_visible", "catalog_visible"],
      ["power_up", "power_up"],
    ];
    for (const [serverFilter, policyFragment] of pairs) {
      expect(storeFns, `server must filter ${serverFilter}`).toContain(serverFilter);
      expect(sql, `policy must allow ${policyFragment}`).toContain(policyFragment);
    }
  });

  it("does not grant anon any write path on products", () => {
    const sql = readFileSync(migration, "utf8").toLowerCase();
    expect(sql).not.toMatch(/for (insert|update|delete)/);
    expect(sql).not.toMatch(/grant (insert|update|delete)/);
  });
});
