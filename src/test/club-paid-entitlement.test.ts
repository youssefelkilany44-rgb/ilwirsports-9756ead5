import { describe, expect, it, vi } from "vitest";
import { assertClubOpenForJoin } from "@/lib/clubs.functions";

function clubRead(gate: unknown, error: unknown = null) {
  const maybeSingle = vi.fn().mockResolvedValue({ data: gate, error });
  const eq = vi.fn().mockReturnValue({ maybeSingle });
  const select = vi.fn().mockReturnValue({ eq });
  const from = vi.fn().mockReturnValue({ select });
  return { from, select, eq, maybeSingle };
}

describe("club admission uses persisted join_policy (not optional paid plans)", () => {
  it("allows an open community even if it sells optional paid memberships", async () => {
    const db = clubRead({ join_policy: "open", is_recruiting: true });
    await expect(assertClubOpenForJoin(db, "club-id")).resolves.toBeUndefined();
    expect(db.from).toHaveBeenCalledWith("clubs");
    expect(db.from).not.toHaveBeenCalledWith("club_membership_plans");
  });

  it.each(["closed", "request", "invalid"])("blocks %s policy", async (policy) => {
    await expect(assertClubOpenForJoin(clubRead({ join_policy: policy, is_recruiting: true }), "club-id"))
      .rejects.toThrow();
  });

  it("blocks a closed recruiting flag even when policy says open", async () => {
    await expect(assertClubOpenForJoin(clubRead({ join_policy: "open", is_recruiting: false }), "club-id"))
      .rejects.toThrow();
  });

  it("fails closed for missing club or rejected admission read", async () => {
    await expect(assertClubOpenForJoin(clubRead(null), "club-id")).rejects.toThrow("Club not found");
    await expect(assertClubOpenForJoin(clubRead(null, { message: "DB unavailable" }), "club-id"))
      .rejects.toThrow("DB unavailable");
  });
});

describe("manual membership activation CAS", () => {
  it("does not allow reapproval after expiry", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync("src/lib/club-fees.functions.ts", "utf8");
    const approve = src.slice(src.indexOf("export const approveClubMembership"));
    expect(approve).toContain('row.status !== "pending_payment"');
    expect(approve).toContain('.eq("status", "pending_payment")');
  });
});
