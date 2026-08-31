/**
 * SC-013, SC-014, FR-011a, FR-011b, FR-011c.
 * Proves that:
 * 1. A signed-out or non-member viewer sees only leaders (captain, vice-captain, owner, admin).
 * 2. Regular member identities are withheld from the reduced view.
 * 3. The count displayed is the true total member count from the club record, not the count of visible leaders.
 * 4. A member/owner/admin sees the full roster.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { Roster } from "@/components/clubs/detail/Roster";
import { rosterView, rosterRoleFilter } from "@/lib/club-roster";
import type { RosterMember } from "@/lib/club-roster";

afterEach(() => {
  cleanup();
});

describe("US5 — Club Roster Visibility & Reduced View", () => {
  const membersFixture: RosterMember[] = [
    {
      user_id: "user-owner",
      role: "owner",
      profiles: { display_name: "Boss Captain", avatar_url: null },
    },
    {
      user_id: "user-vc",
      role: "vice_captain",
      profiles: { display_name: "Vice Leader", avatar_url: null },
    },
    {
      user_id: "user-regular-1",
      role: "member",
      profiles: { display_name: "Private Member Alice", avatar_url: null },
    },
    {
      user_id: "user-regular-2",
      role: "member",
      profiles: { display_name: "Private Member Bob", avatar_url: null },
    },
  ];

  it("rosterRoleFilter restricts query to LEADER_ROLES for visitors", () => {
    const filter = rosterRoleFilter("visitor");
    expect(filter).toEqual(["owner", "admin", "captain", "vice_captain"]);

    const memberFilter = rosterRoleFilter("member");
    expect(memberFilter).toBeNull();
  });

  it("rosterView produces reduced leaders-only view for visitors with true total count", () => {
    const view = rosterView({
      members: membersFixture,
      count: 42,
      authority: "visitor",
    });

    expect(view.kind).toBe("leaders");
    expect(view.reduced).toBe(true);
    expect(view.count).toBe(42);
    // Only owner & vice_captain are in members
    expect(view.members.map((m) => m.profiles?.display_name)).toEqual([
      "Boss Captain",
      "Vice Leader",
    ]);
  });

  it("rosterView produces full roster view for members and staff", () => {
    const view = rosterView({
      members: membersFixture,
      count: 4,
      authority: "member",
    });

    expect(view.kind).toBe("full");
    expect(view.reduced).toBe(false);
    expect(view.count).toBe(4);
    expect(view.members.length).toBe(4);
    expect(view.members.map((m) => m.profiles?.display_name)).toContain("Private Member Alice");
  });

  it("renders reduced roster UI with leader indicators and total count badge", () => {
    render(
      <Roster
        clubId="c1"
        members={membersFixture}
        memberCount={42}
        state="ready"
        authority="visitor"
      />
    );

    expect(screen.getByText(/showing club leaders/i)).toBeInTheDocument();
    expect(screen.getByText(/42 total members/i)).toBeInTheDocument();
    expect(screen.getByText("Boss Captain")).toBeInTheDocument();
    expect(screen.getByText("Vice Leader")).toBeInTheDocument();
    expect(screen.queryByText("Private Member Alice")).not.toBeInTheDocument();
    expect(screen.queryByText("Private Member Bob")).not.toBeInTheDocument();
  });
});
