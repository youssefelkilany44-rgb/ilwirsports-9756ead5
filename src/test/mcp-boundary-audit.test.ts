import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { isProtectedStoreTable, STORE_CATALOG_GUARD_MESSAGE } from "@/lib/mcp/tools/_store-catalog-guard";

describe("MCP Boundary Audit — Spec 006 S-M01…S-M05", () => {
  const indexSrc = readFileSync("src/lib/mcp/index.ts", "utf8");
  const publishSrc = readFileSync("src/lib/mcp/tools/publish-product-with-confirmation.ts", "utf8");
  const attachSrc = readFileSync("src/lib/mcp/tools/attach-product-media-with-confirmation.ts", "utf8");
  const adminInsertSrc = readFileSync("src/lib/mcp/tools/admin-insert.ts", "utf8");
  const adminUpdateSrc = readFileSync("src/lib/mcp/tools/admin-update.ts", "utf8");
  const adminDeleteSrc = readFileSync("src/lib/mcp/tools/admin-delete.ts", "utf8");

  // ---------------- S-M01: Inventory & Reachability ----------------
  it("S-M01: 62 tools are registered in index.ts with strict helper isolation", () => {
    const allFiles = readdirSync("src/lib/mcp/tools");
    const nonHelpers = allFiles.filter((f) => !f.startsWith("_") && f.endsWith(".ts"));
    expect(nonHelpers.length).toBe(62);

    for (const file of nonHelpers) {
      const stem = file.replace(/\.ts$/, "");
      expect(indexSrc).toContain(`./tools/${stem}`);
    }
  });

  // ---------------- S-M02: Read-Only Tools Invariant ----------------
  it("S-M02: read tools contain no mutating DB calls (insert, update, delete, upsert)", () => {
    const readTools = [
      "admin-store-overview.ts",
      "admin-list-products.ts",
      "admin-get-product-detail.ts",
      "admin-diagnose-product.ts",
      "admin-get-channel-feed-status.ts",
      "admin-get-recent-store-errors.ts",
      "feed-preview-diff.ts",
      "validate-product-jsonld.ts",
      "admin-select.ts",
      "admin-list-tables.ts",
      "get-my-profile.ts",
      "find-sessions.ts",
      "find-clubs.ts",
      "find-competitions.ts",
      "get-match-day-checklist.ts",
      "get-my-progress.ts",
    ];

    for (const tool of readTools) {
      const src = readFileSync(`src/lib/mcp/tools/${tool}`, "utf8");
      // Read tools must not perform direct table mutations
      expect(src).not.toContain(".insert(");
      expect(src).not.toContain(".update(");
      expect(src).not.toContain(".delete(");
      expect(src).not.toContain(".upsert(");
    }
  });

  // ---------------- S-M03: Confirmation Gating ----------------
  it("S-M03: publish-product-with-confirmation requires explicit confirmation", () => {
    // Defaults confirm to false
    expect(publishSrc).toContain("confirm: z.boolean().default(false)");
    // Unconfirmed call returns preview with confirmation_required: true and does not update
    expect(publishSrc).toContain("confirmation_required: true");
    expect(publishSrc).toContain("if (!confirm) {");
    // Mutation occurs only after confirm check
    const confirmCheckIdx = publishSrc.indexOf("if (!confirm) {");
    const updateIdx = publishSrc.indexOf('.update({ is_active: true, status: "published" })');
    expect(updateIdx).toBeGreaterThan(confirmCheckIdx);
  });

  it("S-M03: attach-product-media-with-confirmation requires explicit confirmation", () => {
    // Defaults confirm to false
    expect(attachSrc).toContain("confirm: z.boolean().default(false)");
    // Unconfirmed call returns preview with confirmation_required: true
    expect(attachSrc).toContain("confirmation_required: true");
    expect(attachSrc).toContain("if (!confirm) {");
    // Blocked on live product or unknown rights
    expect(attachSrc).toContain("live_product_blocked");
    expect(attachSrc).toContain("rights_confirmation_required");
  });

  // ---------------- S-M04: Idempotency & Audit Trails ----------------
  it("S-M04: mutating tools write store_audit_log and rollback if audit fails", () => {
    expect(publishSrc).toContain('action: "store.product_publish"');
    expect(publishSrc).toContain('from("store_audit_log").insert');
    expect(publishSrc).toContain("Audit failed, so publication was rolled back");
  });

  // ---------------- S-M05: Catalog Guard & Service Role Protection ----------------
  it("S-M05: _store-catalog-guard protects all 10 store catalog tables", () => {
    const protectedTables = [
      "products",
      "product_variants",
      "product_images",
      "product_packages",
      "product_ai_drafts",
      "store_collections",
      "store_homepage_sections",
      "store_versions",
      "store_deployment",
      "store_audit_log",
    ];

    for (const tbl of protectedTables) {
      expect(isProtectedStoreTable(tbl)).toBe(true);
    }
    expect(isProtectedStoreTable("profiles")).toBe(false);
  });

  it("S-M05: generic admin mutation tools enforce requireAdmin and reject protected store tables", () => {
    for (const src of [adminInsertSrc, adminUpdateSrc, adminDeleteSrc]) {
      expect(src).toContain("requireAdmin(ctx)");
      expect(src).toContain("isProtectedStoreTable(input.table)");
      expect(src).toContain("STORE_CATALOG_GUARD_MESSAGE");
    }
  });
});
