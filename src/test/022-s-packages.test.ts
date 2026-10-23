/**
 * T012 — PD D3-F3: "omitting `package_id` unlinks every variant".
 *
 * The confirm RPC reads `nullif(item->>'package_id', '')::uuid`, and `->>` on a
 * key that is not there yields NULL — the same value an explicit `null`
 * produces. So in SQL "omitted" and "unlink" are indistinguishable, and
 * `normalizeVariantInput` folds `undefined` to `null` before it even gets
 * there. Phase D's own words: a 30-row diff hid a mass unlink.
 *
 * The fix does not need a migration. `confirmVariants` in
 * `src/lib/store/product-authority.server.ts` already holds `before` — the set
 * it read for the stale-preview check — so an omitted `package_id` can be
 * resolved to that variant's current value before it reaches either the diff
 * hash or the RPC. "Unchanged" then travels as an explicit value, and only an
 * explicit `null` can still unlink.
 *
 * The other half of T012 (D3-F2, a specific collision error instead of the
 * generic `packages_update_failed`) is thrown from
 * `src/lib/mcp/tools/store-manage-product-packages.ts`, which lane SM owns —
 * the tool's own catch maps an unrecognised message back to the generic code,
 * so it cannot be fixed from here. That stays a REQUEST.
 */
import { describe, it, expect } from "vitest";
import { resolveVariantPackageIds } from "@/lib/store/product-authority.server";

const existing = [
  { id: "v1", sku: "A", size: "M", color: "Black", stock: 3, price_cents: 1000, package_id: "pkg-1" },
  { id: "v2", sku: "B", size: "L", color: "Black", stock: 1, price_cents: 1000, package_id: null },
];

const base = { stock: 3, price_cents: 1000 };

describe("T012 — an omitted package_id means 'unchanged', never 'unlink'", () => {
  it("keeps the current package for a variant that omits the field", () => {
    const resolved = resolveVariantPackageIds(
      [{ id: "v1", sku: "A", size: "M", color: "Black", ...base }],
      existing,
    );
    expect(resolved[0].package_id).toBe("pkg-1");
  });

  it("keeps a variant that is currently unassigned unassigned", () => {
    const resolved = resolveVariantPackageIds(
      [{ id: "v2", sku: "B", size: "L", color: "Black", ...base }],
      existing,
    );
    // null here is "it was null and stays null", not "unlink it".
    expect(resolved[0].package_id).toBeNull();
  });

  it("still honours an explicit null as an unlink", () => {
    const resolved = resolveVariantPackageIds(
      [{ id: "v1", sku: "A", size: "M", color: "Black", ...base, package_id: null }],
      existing,
    );
    expect(resolved[0].package_id).toBeNull();
  });

  it("still honours an explicit package change", () => {
    const resolved = resolveVariantPackageIds(
      [{ id: "v1", sku: "A", size: "M", color: "Black", ...base, package_id: "pkg-2" }],
      existing,
    );
    expect(resolved[0].package_id).toBe("pkg-2");
  });

  it("leaves a brand-new variant alone — it has nothing to preserve", () => {
    const resolved = resolveVariantPackageIds(
      [{ sku: "C", size: "S", color: "White", ...base }],
      existing,
    );
    expect(resolved[0].package_id).toBeUndefined();
  });

  it("does not invent a package for an id it has never seen", () => {
    const resolved = resolveVariantPackageIds(
      [{ id: "v9", sku: "D", size: "S", color: "White", ...base }],
      existing,
    );
    expect(resolved[0].package_id).toBeUndefined();
  });

  it("resolves a whole set without touching the explicit entries", () => {
    const resolved = resolveVariantPackageIds(
      [
        { id: "v1", sku: "A", size: "M", color: "Black", ...base },
        { id: "v2", sku: "B", size: "L", color: "Black", ...base, package_id: "pkg-3" },
        { sku: "E", size: "XL", color: "Grey", ...base, package_id: "pkg-4" },
      ],
      existing,
    );
    expect(resolved.map((v) => v.package_id)).toEqual(["pkg-1", "pkg-3", "pkg-4"]);
  });
});
