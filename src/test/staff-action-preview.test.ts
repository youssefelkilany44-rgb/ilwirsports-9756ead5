import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

describe("T003-021 / FR-003-021: pre-action preview of affected records and notification impact", () => {
  const surfacesSrc = readFileSync("src/lib/staff-surfaces.functions.ts", "utf8");

  it("exports previewCancelStaffSession providing affected records and notification counts", () => {
    expect(surfacesSrc).toContain("export const previewCancelStaffSession =");
    expect(surfacesSrc).toContain("affectedCount");
    expect(surfacesSrc).toContain("notificationCount");
    expect(surfacesSrc).toContain('assertPermission(supabase, userId, "canCancelSession")');
  });

  it("exports previewStaffOrderRefund providing affected items and notification impact", () => {
    expect(surfacesSrc).toContain("export const previewStaffOrderRefund =");
    expect(surfacesSrc).toContain("affectedItems");
    expect(surfacesSrc).toContain("notificationCount");
    expect(surfacesSrc).toContain('assertPermission(supabase, userId, "canRefund")');
  });
});
