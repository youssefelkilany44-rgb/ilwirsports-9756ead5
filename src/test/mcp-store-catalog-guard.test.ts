import { describe, expect, it } from "vitest";
import { isProtectedStoreTable } from "@/lib/mcp/tools/_store-catalog-guard";

describe("MCP Store catalog guard", () => {
  it.each([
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
  ])("blocks generic mutation of %s", (table) => {
    expect(isProtectedStoreTable(table)).toBe(true);
  });

  it("preserves generic admin access to unrelated tables", () => {
    expect(isProtectedStoreTable("notifications")).toBe(false);
    expect(isProtectedStoreTable("profiles")).toBe(false);
  });
});
