import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const bundles = readFileSync("src/lib/store-bundles.functions.ts", "utf8");
const page = readFileSync("src/routes/admin.store.bundles.tsx", "utf8");
const storeShell = readFileSync("src/routes/admin.store.tsx", "utf8");
const routeTree = readFileSync("src/routeTree.gen.ts", "utf8");

function serverFunction(name: string, nextName?: string) {
  const start = bundles.indexOf(`export const ${name}`);
  const end = nextName ? bundles.indexOf(`export const ${nextName}`, start) : bundles.length;
  expect(start, `${name} must exist`).toBeGreaterThanOrEqual(0);
  return bundles.slice(start, end);
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

describe("Store bundle admin contract", () => {
  it("uses the central Store role policy instead of an admin-only check", () => {
    expect(bundles).toContain('import { storePermissionsForRoles } from "@/lib/store-admin-permissions"');
    expect(bundles).toContain("async function assertStorePermission(");
    expect(bundles).not.toContain('rpc("has_role"');
  });

  it("allows Store viewers to read and requires Store editors to mutate", () => {
    expect(serverFunction("listAllBundles", "listBundleProductOptions")).toContain(
      'await assertStorePermission(supabase, userId, "view")',
    );
    expect(serverFunction("listBundleProductOptions", "upsertBundle")).toContain(
      'await assertStorePermission(supabase, userId, "view")',
    );
    expect(serverFunction("upsertBundle", "deleteBundle")).toContain(
      'await assertStorePermission(supabase, userId, "edit")',
    );
    expect(serverFunction("deleteBundle")).toContain(
      'await assertStorePermission(supabase, userId, "edit")',
    );
  });

  it("records every successful bundle mutation with before and after state", () => {
    const upsert = serverFunction("upsertBundle", "deleteBundle");
    const remove = serverFunction("deleteBundle");
    expect(upsert).toContain('action: "store.bundle_update"');
    expect(upsert).toContain('action: "store.bundle_create"');
    expect(upsert).toContain("before,");
    expect(upsert).toContain("after: row,");
    expect(remove).toContain('action: "store.bundle_delete"');
    expect(remove).toContain("after: null,");
  });

  it("is a child of the Store admin route and removes unusable edit controls for read-only staff", () => {
    expect(page).toContain('createFileRoute("/admin/store/bundles")');
    expect(page).toContain("const canEdit = permissions.data?.perms.edit ?? false;");
    expect(page).toContain("data-testid=\"admin-store-bundles-read-only\"");
    expect(page).toContain("{canEdit && (");
    expect(page).toContain("disabled={!canEdit}");
  });

  it("keeps every Store shell tab inside the Store admin route", () => {
    const destinations = [...storeShell.matchAll(/to:\s*"([^"]+)"/g)]
      .map((match) => match[1])
      .filter((path) => path.startsWith("/admin/store/"));
    expect(destinations.length, "the scan needs enough Store tabs to be meaningful").toBeGreaterThan(20);

    for (const path of destinations) {
      const route = routeTree.match(
        new RegExp(`'${escapeRegExp(path)}': \\{[\\s\\S]{0,450}?parentRoute: typeof ([A-Za-z0-9_]+)`),
      );
      expect(route, `${path} must be a generated route`).not.toBeNull();
      expect(route?.[1], `${path} must inherit the Store admin shell`).toBe("AdminStoreRoute");
    }
  });
});
