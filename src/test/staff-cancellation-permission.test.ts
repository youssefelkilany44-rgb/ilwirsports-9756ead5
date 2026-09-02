import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { derivePermissions } from "../lib/staff-lens.functions";

describe("T003-020 / FR-003-020: purpose-specific session cancellation permission", () => {
  const lensSrc = readFileSync("src/lib/staff-lens.functions.ts", "utf8");
  const surfacesSrc = readFileSync("src/lib/staff-surfaces.functions.ts", "utf8");

  it("StaffPermissions defines purpose-specific canCancelSession capability", () => {
    expect(lensSrc).toContain("canCancelSession: boolean;");
  });

  it("cancelStaffSession enforces canCancelSession instead of canSuspend", () => {
    const cancelStart = surfacesSrc.indexOf("export const cancelStaffSession =");
    const cancelEnd = surfacesSrc.indexOf("export const kickStaffSessionParticipant =");
    const cancelFnBody = surfacesSrc.slice(cancelStart, cancelEnd);

    expect(cancelFnBody).toContain('assertPermission(supabase, userId, "canCancelSession")');
    expect(cancelFnBody).not.toContain('assertPermission(supabase, userId, "canSuspend")');
  });

  it("derivePermissions grants canCancelSession to admins and tournament managers, not non-staff", () => {
    const adminPerms = derivePermissions(true, false, []);
    expect(adminPerms.canCancelSession).toBe(true);

    const tmPerms = derivePermissions(false, false, ["tournament_manager"]);
    expect(tmPerms.canCancelSession).toBe(true);

    const nonStaffPerms = derivePermissions(false, false, []);
    expect(nonStaffPerms.canCancelSession).toBe(false);

    const modPerms = derivePermissions(false, true, []);
    expect(modPerms.canCancelSession).toBe(false);
  });
});
