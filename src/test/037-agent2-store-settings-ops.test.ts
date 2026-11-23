import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const read = (file: string) => readFileSync(join(process.cwd(), file), "utf8");

describe("Spec037 A01 admin Store settings honest operations entry points", () => {
  it("links only to existing named management surfaces, no tax-ready fiction", () => {
    const src = read("src/components/admin/StoreSettingsOperations.tsx");
    for (const route of [
      "/admin/shipping",
      "/admin/store/products",
      "/admin/store/offers",
      "/admin/store/versions",
      "/admin/payments-health",
      "/admin/notifications",
      "/admin/notifications/campaigns",
      "/admin/store/health",
    ]) {
      expect(src).toContain(route);
    }
    expect(src).toContain("no verified standalone tax editor");
    expect(src).toContain("checkingRoles");
  });
  it("does not present admin-only monitoring without verified admin membership", () => {
    const src = read("src/components/admin/StoreSettingsOperations.tsx");
    expect(src).toMatch(/admin\s*&&\s*adminLinks\.map/);
    expect(src).toMatch(/merchant\s*&&\s*common\.map/);
    expect(src).toContain("focus-visible:outline");
    expect(src).toContain("min-h-16");
  });
  it("uses the centralized staff read from authenticated Settings", () => {
    const src = read("src/routes/admin.store.settings.tsx");
    expect(src).toContain("getStaffRole");
    expect(src).toContain("<StoreSettingsOperations");
  });
});
