import { describe, expect, it } from "vitest";
import { storePermissionsForRoles } from "@/lib/store-admin-permissions";

describe("Store admin permission contract", () => {
  it("gives admin and super_admin the full Store capability set", () => {
    const expected = { view: true, edit: true, deploy: true, rollback: true };
    expect(storePermissionsForRoles(["admin"])).toEqual(expected);
    expect(storePermissionsForRoles(["super_admin"])).toEqual(expected);
  });

  it("keeps store_manager editable but unable to deploy or roll back", () => {
    expect(storePermissionsForRoles(["store_manager"])).toEqual({
      view: true,
      edit: true,
      deploy: false,
      rollback: false,
    });
  });

  it("keeps moderator read-only", () => {
    expect(storePermissionsForRoles(["moderator"])).toEqual({
      view: true,
      edit: false,
      deploy: false,
      rollback: false,
    });
  });

  it("does not grant Store access to unknown or ordinary roles", () => {
    expect(storePermissionsForRoles(["user", "unknown"])).toEqual({
      view: false,
      edit: false,
      deploy: false,
      rollback: false,
    });
  });
});
