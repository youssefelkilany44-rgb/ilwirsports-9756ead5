import { describe, expect, it } from "vitest";
import { resolveAdminRoute } from "@/lib/admin-operations-registry";

// T013 / FR-002 — a contextual URL must resolve to its contextual child entry,
// never to the parent it was opened from. T014 implements the priority rule.
const USER_ID = "11111111-2222-4333-8444-555555555555";

describe("T013 / FR-002: contextual admin URL resolves to the contextual entry", () => {
  it("resolves /admin/users?tab=directory&userId=<uuid>&sheet=safety to the Safety sheet entry", () => {
    const entry = resolveAdminRoute(
      `/admin/users?tab=directory&userId=${USER_ID}&sheet=safety`,
    );

    expect(entry?.id).toBe("pcc-safety");
    expect(entry?.routePattern).toBe("/admin/users?sheet=safety");
  });

  it("negative control: the parent URL alone does NOT resolve to the contextual entry", () => {
    const entry = resolveAdminRoute("/admin/users");

    expect(entry).not.toBeNull();
    expect(entry?.id).not.toBe("pcc-safety");
    expect(entry?.routePattern).toBe("/admin/users");
  });

  it("negative control: a malformed userId does NOT resolve to the sheet entry", () => {
    const entry = resolveAdminRoute("/admin/users?userId=not-a-uuid&sheet=safety");

    expect(entry?.id).not.toBe("pcc-safety");
  });
});
