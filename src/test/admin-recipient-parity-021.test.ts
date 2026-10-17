// 021 T027 / FR-013 — admin recipients are admin ∪ super_admin, once per user, scoped roles excluded.
import { describe, expect, it } from "vitest";
import { dedupeAdminRecipients, ADMIN_AUTHORITY_ROLES } from "@/lib/admin-recipients";

describe("021 T027 admin recipient parity", () => {
  it("authority set is exactly admin and super_admin", () => {
    expect([...ADMIN_AUTHORITY_ROLES].sort()).toEqual(["admin", "super_admin"]);
  });

  it("a user holding both roles is notified once", () => {
    const ids = dedupeAdminRecipients([
      { user_id: "u1", role: "admin" },
      { user_id: "u1", role: "super_admin" },
      { user_id: "u2", role: "super_admin" },
    ]);
    expect(ids.sort()).toEqual(["u1", "u2"]);
  });

  it("scoped staff are never admin recipients", () => {
    const ids = dedupeAdminRecipients([
      { user_id: "s1", role: "store_manager" },
      { user_id: "t1", role: "tournament_manager" },
      { user_id: "m1", role: "moderator" },
      { user_id: "a1", role: "admin" },
    ]);
    expect(ids).toEqual(["a1"]);
  });

  it("an empty role table yields no recipients rather than everyone", () => {
    expect(dedupeAdminRecipients([])).toEqual([]);
  });
});
