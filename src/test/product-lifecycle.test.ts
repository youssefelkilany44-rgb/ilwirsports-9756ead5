import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  archivePatch,
  refuseHardDeleteIfOrdered,
  refuseKindChangeIfOrdered,
  restorePatch,
  slugForDuplicate,
} from "@/lib/product-lifecycle";

describe("T-014-053 product lifecycle safety", () => {
  it("refuses hard-delete when the product has order lines", () => {
    const d = refuseHardDeleteIfOrdered(3);
    expect(d.ok).toBe(false);
    if (!d.ok) {
      expect(d.code).toBe("has_orders");
      expect(d.message).toMatch(/Archive it instead/);
    }
  });

  it("allows hard-delete when there are zero order lines", () => {
    expect(refuseHardDeleteIfOrdered(0)).toEqual({ ok: true });
  });

  it("the zero-order allow is not a dead switch — a single line flips it", () => {
    expect(refuseHardDeleteIfOrdered(1).ok).toBe(false);
  });

  it("blocks kind change on an ordered product and allows it otherwise", () => {
    expect(
      refuseKindChangeIfOrdered({ beforeKind: "physical", nextKind: "power_up", orderLineCount: 2 }).ok,
    ).toBe(false);
    expect(
      refuseKindChangeIfOrdered({ beforeKind: "physical", nextKind: "power_up", orderLineCount: 0 }).ok,
    ).toBe(true);
    expect(
      refuseKindChangeIfOrdered({ beforeKind: "physical", nextKind: "physical", orderLineCount: 9 }).ok,
    ).toBe(true);
  });

  it("duplicate never reuses the source slug, and avoids taken -copy names", () => {
    expect(slugForDuplicate("obsidian-energy", new Set())).toBe("obsidian-energy-copy");
    expect(slugForDuplicate("obsidian-energy", new Set(["obsidian-energy-copy"]))).toBe(
      "obsidian-energy-copy-2",
    );
    expect(slugForDuplicate("obsidian-energy-copy", new Set(["obsidian-energy-copy"]))).toBe(
      "obsidian-energy-copy-2",
    );
  });

  it("archive is not publish; restore is not publish", () => {
    const a = archivePatch("2026-09-21T00:00:00.000Z");
    expect(a.is_active).toBe(false);
    expect(a.status).toBe("archived");
    expect(a.catalog_visible).toBe(false);
    const r = restorePatch();
    expect(r.is_active).toBe(false);
    expect(r.status).toBe("draft");
    expect(r.archived_at).toBeNull();
    expect(r.catalog_visible).toBe(false);
  });

  it("deleteProduct in admin.functions.ts consults the order-line check (source shape)", () => {
    const src = readFileSync("src/lib/admin.functions.ts", "utf8");
    expect(src).toContain("refuseKindChangeIfOrdered");
    expect(src).toContain("slugForDuplicate");
    // 021 T046 disposition: the order-line check moved into the database. deleteProduct calls the shared RPC,
    // which checks every variant's order history and returns has_orders, so the TypeScript helper is no longer used here.
    const deleteFn = src.slice(src.indexOf("export const deleteProduct"));
    expect(deleteFn).toContain("delete_store_product_if_unordered");
    expect(deleteFn).toContain('outcome === "has_orders"');
  });
});
