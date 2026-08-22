/**
 * Club captain role-management row (ClubMemberRow) — verifies the promote /
 * demote wiring and the guards that keep the owner and the caller themselves
 * un-re-rollable through the UI. Pure presentational unit: no route, no auth,
 * no server fn. The backend guard (owner immutable, admin<->member only) is
 * enforced separately in updateMemberRole.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { ClubMemberRow, type ClubMemberRowData } from "@/components/clubs/ClubMemberRow";

afterEach(() => cleanup());

const owner: ClubMemberRowData = {
  user_id: "owner-1",
  role: "owner",
  profiles: { display_name: "Cap Ahmad" },
};
const admin: ClubMemberRowData = {
  user_id: "admin-1",
  role: "admin",
  profiles: { display_name: "Vice Bilal" },
};
const member: ClubMemberRowData = {
  user_id: "member-1",
  role: "member",
  profiles: { display_name: "Rookie Zaid" },
};

function renderRow(m: ClubMemberRowData, over: Partial<React.ComponentProps<typeof ClubMemberRow>> = {}) {
  const onPromote = vi.fn();
  const onDemote = vi.fn();
  render(
    <ClubMemberRow
      m={m}
      canManage
      isSelf={false}
      onPromote={onPromote}
      onDemote={onDemote}
      {...over}
    />,
  );
  return { onPromote, onDemote };
}

describe("ClubMemberRow — captain role management", () => {
  it("labels roles: owner=Captain, admin=Vice-captain, member=Member", () => {
    renderRow(owner);
    expect(screen.getByTestId("club-member-role-owner-1").textContent).toContain("Captain");
    cleanup();
    renderRow(admin);
    expect(screen.getByTestId("club-member-role-admin-1").textContent).toContain("Vice-captain");
    cleanup();
    renderRow(member);
    expect(screen.getByTestId("club-member-role-member-1").textContent).toContain("Member");
  });

  it("member + canManage → promote button calls onPromote with the user id", () => {
    const { onPromote, onDemote } = renderRow(member);
    const btn = screen.getByTestId("club-member-promote-member-1");
    fireEvent.click(btn);
    expect(onPromote).toHaveBeenCalledWith("member-1");
    expect(onDemote).not.toHaveBeenCalled();
  });

  it("admin + canManage → demote button calls onDemote with the user id", () => {
    const { onPromote, onDemote } = renderRow(admin);
    const btn = screen.getByTestId("club-member-demote-admin-1");
    fireEvent.click(btn);
    expect(onDemote).toHaveBeenCalledWith("admin-1");
    expect(onPromote).not.toHaveBeenCalled();
  });

  it("owner row never shows actions, even for a manager", () => {
    renderRow(owner);
    expect(screen.queryByTestId("club-member-promote-owner-1")).toBeNull();
    expect(screen.queryByTestId("club-member-demote-owner-1")).toBeNull();
  });

  it("own row shows no actions (isSelf)", () => {
    renderRow(admin, { isSelf: true });
    expect(screen.queryByTestId("club-member-demote-admin-1")).toBeNull();
  });

  it("non-manager sees no actions on any row", () => {
    renderRow(member, { canManage: false });
    expect(screen.queryByTestId("club-member-promote-member-1")).toBeNull();
    cleanup();
    renderRow(admin, { canManage: false });
    expect(screen.queryByTestId("club-member-demote-admin-1")).toBeNull();
  });

  it("pending disables the action button (no double-fire)", () => {
    const { onPromote } = renderRow(member, { pending: true });
    const btn = screen.getByTestId("club-member-promote-member-1") as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    fireEvent.click(btn);
    expect(onPromote).not.toHaveBeenCalled();
  });

  it("falls back to 'Player' when display_name is missing", () => {
    renderRow({ user_id: "x", role: "member", profiles: null });
    expect(screen.getByTestId("club-member-x").textContent).toContain("Player");
  });
});
