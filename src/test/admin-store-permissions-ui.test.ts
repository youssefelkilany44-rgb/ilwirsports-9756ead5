import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { storePermissionsForRoles } from "@/lib/store-admin-permissions";

const products = readFileSync(join(process.cwd(), "src/routes/admin.store.products.tsx"), "utf8");
const collections = readFileSync(join(process.cwd(), "src/routes/admin.store.collections.tsx"), "utf8");
const server = readFileSync(join(process.cwd(), "src/lib/admin.functions.ts"), "utf8");

describe("store permission UI and server authority", () => {
  it("keeps the role matrix unchanged", () => {
    expect(storePermissionsForRoles(["moderator"])).toEqual({
      view: true,
      edit: false,
      deploy: false,
      rollback: false,
    });
    expect(storePermissionsForRoles(["store_manager"]).edit).toBe(true);
    expect(storePermissionsForRoles(["admin"]).deploy).toBe(true);
  });

  it("loads the canonical permission source in both product and collection UIs", () => {
    expect(products).toContain("getMyStorePerms");
    expect(collections).toContain("getMyStorePerms");
    expect(products).toContain('permsQ.data?.perms.edit === true');
    expect(collections).toContain('permsQ.data?.perms.edit === true');
  });

  it("does not expose product mutations to view-only roles", () => {
    expect(products).toMatch(/\{canEdit\s*&&\s*\(\s*<ImportSourcesPanel/);
    expect(products).toMatch(/\{canEdit\s*&&[\s\S]{0,900}New product/);
  });

  it("does not expose collection mutations to view-only roles", () => {
    expect(collections).toMatch(/\{canEdit\s*&&\s*\(\s*<button[\s\S]{0,500}New collection/);
  });

  it("allows moderators to read products while write functions remain manager/admin only", () => {
    const listBlock = server.match(/export const listProducts[\s\S]*?handler\([\s\S]*?assertStaff\([^;]+;/);
    expect(listBlock?.[0]).toContain('"moderator"');
    const writeBlock = server.match(/export const upsertProduct[\s\S]*?assertStaff\([^;]+;/);
    expect(writeBlock?.[0]).not.toContain('"moderator"');
  });
});
