import { describe, expect, it } from "vitest";
import { STORE_NAV_GROUPS, merchantNavLocation } from "@/components/admin/StoreMerchantNav";

describe("Spec037 A01 merchant navigation", () => {
  it("has exactly eight clear merchant workspaces", () => {
    expect(STORE_NAV_GROUPS.map((group) => group.group)).toEqual([
      "Today", "Catalog", "Orders", "Customers",
      "Discounts", "Marketing", "Analytics", "Settings",
    ]);
  });

  it("preserves unique real route destinations", () => {
    const destinations = STORE_NAV_GROUPS.flatMap((group) => group.items.map((item) => item.to));
    expect(new Set(destinations).size).toBe(destinations.length);
    for (const path of [
      "/admin/store/products", "/admin/store/collections", "/admin/store/bundles",
      "/admin/store/boosts", "/admin/store/import", "/admin/store/versions",
      "/admin/orders", "/admin/users", "/admin/store/offers",
      "/admin/store/analytics", "/admin/store/settings", "/admin/store/mcp-audit",
    ]) {
      expect(destinations).toContain(path);
    }
  });

  it("keeps deep pages in the owning workspace and breadcrumb", () => {
    expect(merchantNavLocation("/admin/store/products").group.group).toBe("Catalog");
    expect(merchantNavLocation("/admin/store/versions").item.label).toBe("Catalog versions");
    expect(merchantNavLocation("/admin/store/preview/product/obsidian-energy").group.group).toBe("Catalog");
    expect(merchantNavLocation("/admin/orders/62128b1b-fbcf-4083-9519-fd67af6777f2").group.group).toBe("Orders");
    expect(merchantNavLocation("/admin/store/mcp-audit").group.group).toBe("Settings");
    expect(merchantNavLocation("/admin/store").group.group).toBe("Today");
  });

  it("retains full keyboard-accessible link routes, with no placeholder actions", () => {
    for (const group of STORE_NAV_GROUPS) {
      expect(group.to).toMatch(/^\/admin\//);
      expect(group.items).not.toHaveLength(0);
      for (const item of group.items) {
        expect(item.to).toMatch(/^\/admin\//);
        expect(item.label.trim()).not.toBe("");
      }
    }
  });
});
