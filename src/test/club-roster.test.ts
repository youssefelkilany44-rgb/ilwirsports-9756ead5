/**
 * A stranger sees how large a club is and who leads it — not a member list.
 *
 * The reduction must come from reading less, never from filtering a full read:
 * the roster joins `profiles`, whose columns are granted individually
 * (Principle III), and shipping identities to a viewer who must not have them
 * is a leak whether or not the UI draws them.
 */
import { describe, it, expect } from "vitest";
import {
  rosterView,
  rosterRoleFilter,
  isLeaderRole,
  LEADER_ROLES,
  type RosterMember,
} from "@/lib/club-roster";

const members: RosterMember[] = [
  { user_id: "u1", role: "member", profiles: { display_name: "Ordinary One" } },
  { user_id: "u2", role: "captain", profiles: { display_name: "The Captain" } },
  { user_id: "u3", role: "member", profiles: { display_name: "Ordinary Two" } },
  { user_id: "u4", role: "vice_captain", profiles: { display_name: "The Vice" } },
  { user_id: "u5", role: "owner", profiles: { display_name: "The Owner" } },
];

describe("rosterView — members see everyone", () => {
  it("gives an owner the full list", () => {
    const v = rosterView({ members, count: 5, authority: "owner" });
    expect(v.kind).toBe("full");
    expect(v.members).toHaveLength(5);
    expect(v.reduced).toBe(false);
  });

  it("gives a plain member the full list", () => {
    expect(rosterView({ members, count: 5, authority: "member" }).members).toHaveLength(5);
  });

  it("orders leaders first so a list reads sensibly", () => {
    const v = rosterView({ members, count: 5, authority: "member" });
    expect(v.members[0].role).toBe("owner");
    expect(v.members.at(-1)?.role).toBe("member");
  });
});

describe("rosterView — a visitor sees leaders and a count", () => {
  it("withholds ordinary members", () => {
    const v = rosterView({ members, count: 5, authority: "visitor" });
    expect(v.kind).toBe("leaders");
    expect(v.members.every((m) => isLeaderRole(m.role))).toBe(true);
  });

  it("leaks no ordinary member's identity", () => {
    const v = rosterView({ members, count: 5, authority: "visitor" });
    const names = v.members.map((m) => m.profiles?.display_name);
    expect(names).not.toContain("Ordinary One");
    expect(names).not.toContain("Ordinary Two");
  });

  it("still shows the captain and vice-captain", () => {
    const roles = rosterView({ members, count: 5, authority: "visitor" }).members.map(
      (m) => m.role,
    );
    expect(roles).toContain("captain");
    expect(roles).toContain("vice_captain");
  });

  it("reports the TRUE member count, not the length of the trimmed list", () => {
    const v = rosterView({ members, count: 113, authority: "visitor" });
    expect(v.count).toBe(113);
    expect(v.count).not.toBe(v.members.length);
  });

  it("marks itself reduced, which is a normal state and not a failure", () => {
    expect(rosterView({ members, count: 5, authority: "visitor" }).reduced).toBe(true);
  });

  it("withholds from indeterminate too, never widening on an unknown", () => {
    expect(rosterView({ members, count: 5, authority: "indeterminate" }).kind).toBe("leaders");
  });
});

describe("rosterRoleFilter — the reduction is a narrower READ", () => {
  it("asks the database for leaders only when the viewer is not a member", () => {
    expect(rosterRoleFilter("visitor")).toEqual(LEADER_ROLES);
    expect(rosterRoleFilter("indeterminate")).toEqual(LEADER_ROLES);
  });

  it("asks for every member when the viewer belongs", () => {
    expect(rosterRoleFilter("owner")).toBeNull();
    expect(rosterRoleFilter("admin")).toBeNull();
    expect(rosterRoleFilter("member")).toBeNull();
  });

  it("never returns an empty filter, which would read nothing at all", () => {
    expect(rosterRoleFilter("visitor")).not.toHaveLength(0);
  });
});

describe("isLeaderRole", () => {
  it("recognises the four leadership roles", () => {
    for (const r of LEADER_ROLES) expect(isLeaderRole(r)).toBe(true);
  });

  it("rejects an ordinary member, and null or undefined", () => {
    expect(isLeaderRole("member")).toBe(false);
    expect(isLeaderRole(null)).toBe(false);
    expect(isLeaderRole(undefined)).toBe(false);
  });
});

describe("an empty club is not a reduced one", () => {
  it("reports zero honestly for a member", () => {
    const v = rosterView({ members: [], count: 0, authority: "member" });
    expect(v.kind).toBe("full");
    expect(v.reduced).toBe(false);
    expect(v.count).toBe(0);
  });
});
