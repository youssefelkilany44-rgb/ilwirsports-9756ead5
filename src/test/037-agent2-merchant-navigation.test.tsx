import { describe, expect, it } from "vitest";
import { STORE_NAV_GROUPS, merchantNavLocation, permittedMerchantGroups } from "@/components/admin/StoreMerchantNav";

describe("Spec037 A01 merchant navigation", () => {
  it("has exactly eight merchant workspaces and 25 distinct destinations", () => {
    expect(STORE_NAV_GROUPS.map((group) => group.group)).toEqual([
      "Today", "Catalog", "Orders", "Customers",
      "Discounts", "Marketing", "Analytics", "Settings",
    ]);
    const destinations = STORE_NAV_GROUPS.flatMap((group) => group.items.map((item) => item.to));
    expect(destinations).toHaveLength(25);
    expect(new Set(destinations).size).toBe(destinations.length);
    for (const path of [
      "/admin/store/products", "/admin/store/collections", "/admin/store/bundles",
      "/admin/store/boosts", "/admin/store/import", "/admin/store/versions",
      "/admin/orders", "/admin/users", "/admin/store/offers",
      "/admin/store/analytics", "/admin/store/settings", "/admin/store/mcp-audit",
    ]) expect(destinations).toContain(path);
  });

  it("keeps deep pages in the owning workspace and breadcrumb", () => {
    expect(merchantNavLocation("/admin/store/products").group.group).toBe("Catalog");
    expect(merchantNavLocation("/admin/store/versions").item.label).toBe("Catalog versions");
    expect(merchantNavLocation("/admin/store/preview/product/obsidian-energy").group.group).toBe("Catalog");
    expect(merchantNavLocation("/admin/orders/62128b1b-fbcf-4083-9519-fd67af6777f2").group.group).toBe("Orders");
    expect(merchantNavLocation("/admin/store/mcp-audit").group.group).toBe("Settings");
    expect(merchantNavLocation("/admin/store").group.group).toBe("Today");
  });

  it("does not show privileged workspaces before server rights are known", () => {
    expect(permittedMerchantGroups([], false, false)).toEqual([]);
    const manager = permittedMerchantGroups(["store_manager"], true, true);
    expect(manager.map((group) => group.group)).not.toContain("Customers");
    expect(manager.find((group) => group.group === "Settings")?.items.some((item) => item.to.includes("mcp"))).toBe(false);
    expect(manager.find((group) => group.group === "Orders")).toBeDefined();
    const moderator = permittedMerchantGroups(["moderator"], true, false);
    expect(moderator.map((group) => group.group)).not.toContain("Orders");
    expect(moderator.find((group) => group.group === "Catalog")?.items.some((item) => item.to.endsWith("/import"))).toBe(false);
    const owner = permittedMerchantGroups(["admin"], true, true);
    expect(owner.flatMap((group) => group.items)).toHaveLength(25);
  });

  it("retains fully labeled actual link destinations", () => {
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
