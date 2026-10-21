import { describe, expect, it } from "vitest";
import { resolveAdminRoute } from "@/lib/admin-operations-registry";

// T015 / FR-003 — a `sheet` parameter with no valid `userId` must fall back to a
// safe parent and must never resolve to a PCC detail guide. T016 implements it.
describe("T015 / FR-003: sheet without a valid userId falls back to the parent", () => {
  it("resolves /admin/users?sheet=overview to the parent /admin/users entry", () => {
    const entry = resolveAdminRoute("/admin/users?sheet=overview");

    expect(entry).not.toBeNull();
    expect(entry?.routePattern).toBe("/admin/users");
    expect(entry?.id.startsWith("pcc-")).toBe(false);
  });

  it("negative control: every sheet value without a userId resolves to no PCC sheet entry", () => {
    for (const sheet of ["overview", "activity", "sessions", "payments", "support", "errors", "safety", "roles", "lifecycle"]) {
      const entry = resolveAdminRoute(`/admin/users?sheet=${sheet}`);

      expect(entry?.id.startsWith("pcc-"), `sheet=${sheet}`).toBe(false);
    }
  });

  it("negative control: a nonsense admin path resolves to no entry at all", () => {
    expect(resolveAdminRoute("/admin/__no_such_surface__/x")).toBeNull();
    expect(resolveAdminRoute("/admin/users/__no_such_child__")).toBeNull();
  });
});
