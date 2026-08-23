import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { classifyGrantOutcome, grantOutcomeMessage } from "@/lib/role-grant";

/**
 * `user_roles` is unique on (user_id, role). Granting a role an account already
 * holds used to raise Postgres 23505, and admin.roles.tsx renders `e.message`
 * directly — so the admin saw the raw constraint text. Re-granting must be a
 * clean no-op instead.
 */
describe("classifyGrantOutcome", () => {
  it("reports a real insert as granted", () => {
    expect(classifyGrantOutcome([{ id: "row-1" }])).toBe("granted");
  });

  it("treats an empty result (ON CONFLICT DO NOTHING) as already held", () => {
    expect(classifyGrantOutcome([])).toBe("already_had_role");
  });

  it("treats null/undefined as already held rather than throwing", () => {
    expect(classifyGrantOutcome(null)).toBe("already_had_role");
    expect(classifyGrantOutcome(undefined)).toBe("already_had_role");
  });
});

describe("grantOutcomeMessage", () => {
  it("names the role in both outcomes", () => {
    expect(grantOutcomeMessage("granted", "moderator")).toBe("moderator role granted");
    expect(grantOutcomeMessage("already_had_role", "moderator")).toBe(
      "That account already has the moderator role",
    );
  });

  it("never leaks database constraint text", () => {
    for (const outcome of ["granted", "already_had_role"] as const) {
      const msg = grantOutcomeMessage(outcome, "admin");
      expect(msg).not.toMatch(/duplicate key|constraint|user_roles_/i);
    }
  });
});

describe("admin.functions.ts — role writes are checked and idempotent", () => {
  const src = readFileSync("src/lib/admin.functions.ts", "utf8");

  it("grantAdminByEmail upserts with ON CONFLICT DO NOTHING, not a bare insert", () => {
    const fn = src.slice(src.indexOf("export const grantAdminByEmail"));
    expect(fn).toContain('onConflict: "user_id,role"');
    expect(fn).toContain("ignoreDuplicates: true");
    expect(fn).toContain("classifyGrantOutcome(inserted)");
  });

  it("setUserRole checks BOTH the grant and revoke write errors", () => {
    const fn = src.slice(src.indexOf("export const setUserRole"), src.indexOf("export const suspendUser"));
    // the silent-failure regression: awaiting the write without reading `error`
    expect(fn).toContain("if (insErr) throw new Error(insErr.message)");
    expect(fn).toContain("if (delErr) throw new Error(delErr.message)");
  });

  it("setUserRole refuses to let an admin revoke their own admin role", () => {
    const fn = src.slice(src.indexOf("export const setUserRole"), src.indexOf("export const suspendUser"));
    expect(fn).toContain('data.role === "admin" && data.user_id === userId');
  });
});
