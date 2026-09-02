/**
 * Staff Lens must know about every staff role the platform grants.
 *
 * `app_role` has carried super_admin, store_manager and tournament_manager
 * since migration 20260510163628, and admin.functions.ts grants them real
 * capabilities via ROLE_PERMISSIONS. Staff Lens asked exactly two questions —
 * has_role(admin) and has_role(moderator) — so all three came back
 * `isStaff: false`. The chip never rendered on any surface, and every action
 * they had a role for was refused with "Your staff role can't do this".
 * A super_admin, the highest role in the enum, was a member of the public.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { derivePermissions, EXTRA_STAFF_ROLES } from "@/lib/staff-lens.functions";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");

describe("the roles exist in the database", () => {
  it("all three were added to app_role", () => {
    const m = read("supabase/migrations/20260510163628_8d9547c9-33c1-4df8-b2ff-5f39f57ec306.sql");
    for (const role of EXTRA_STAFF_ROLES) {
      expect(m).toContain(`ADD VALUE IF NOT EXISTS '${role}'`);
    }
  });
});

describe("derivePermissions — unchanged behaviour", () => {
  it("admin still gets everything", () => {
    const p = derivePermissions(true, false);
    expect(Object.values(p).every(Boolean)).toBe(true);
  });

  it("moderator still gets exactly the soft-moderation set", () => {
    const p = derivePermissions(false, true);
    expect(p).toEqual({
      canSuspend: true,
      canChangeTier: false,
      canEditLeague: false,
      canRefund: false,
      canForceConfirm: true,
      canVoidMatch: false,
      canCloseSeason: false,
      canCancelSession: false,
      canDeleteContent: true,
      canFeatureContent: false,
      canTransferOwnership: false,
    });
  });

  it("nobody still gets nothing", () => {
    expect(Object.values(derivePermissions(false, false)).some(Boolean)).toBe(false);
  });
});

describe("derivePermissions — the roles that used to grant nothing", () => {
  it("super_admin is admin's superset, not a member of the public", () => {
    const p = derivePermissions(false, false, ["super_admin"]);
    expect(Object.values(p).every(Boolean)).toBe(true);
  });

  it("store_manager gets refunds — mirroring its orders.write grant", () => {
    const p = derivePermissions(false, false, ["store_manager"]);
    expect(p.canRefund).toBe(true);
    expect(p.canSuspend).toBe(false);
    expect(p.canTransferOwnership).toBe(false);
  });

  it("tournament_manager gets the competition actions — mirroring tournaments.write", () => {
    const p = derivePermissions(false, false, ["tournament_manager"]);
    expect(p.canEditLeague).toBe(true);
    expect(p.canForceConfirm).toBe(true);
    expect(p.canVoidMatch).toBe(true);
    expect(p.canCloseSeason).toBe(true);
    expect(p.canCancelSession).toBe(true);
    expect(p.canRefund).toBe(false);
    expect(p.canDeleteContent).toBe(false);
  });

  it("grants union rather than cancel — a moderator who also runs the store gets both", () => {
    const p = derivePermissions(false, true, ["store_manager"]);
    expect(p.canSuspend).toBe(true); // from moderator
    expect(p.canDeleteContent).toBe(true); // from moderator
    expect(p.canRefund).toBe(true); // from store_manager
    expect(p.canTransferOwnership).toBe(false); // from neither
  });

  it("mirrors ROLE_PERMISSIONS in admin.functions.ts — one rule, two surfaces", () => {
    const admin = read("src/lib/admin.functions.ts");
    expect(admin).toContain('store_manager: ["store.write", "orders.write"]');
    expect(admin).toContain('tournament_manager: ["tournaments.write"]');
  });
});

describe("both staff gates ask the same questions", () => {
  it.each([
    ["staff-lens.functions.ts", "src/lib/staff-lens.functions.ts"],
    ["staff-surfaces.functions.ts", "src/lib/staff-surfaces.functions.ts"],
  ])("%s queries the extra roles too", (_n, path) => {
    const src = read(path);
    expect(src).toContain("EXTRA_STAFF_ROLES");
    expect(src).toContain('extraRoles.includes("super_admin")');
  });

  it("staff-surfaces counts an extra role as staff, so the chip renders", () => {
    expect(read("src/lib/staff-surfaces.functions.ts")).toContain(
      "return isAdmin || isModerator || extraRoles.length > 0;",
    );
  });

  it("staff-lens passes the roles into the permission matrix", () => {
    expect(read("src/lib/staff-lens.functions.ts")).toContain(
      "derivePermissions(isAdmin, isModerator, extraRoles)",
    );
  });
});
