/**
 * Club captain completion — ownership transfer + member removal UI boundaries
 * (ClubMemberRow). Pure presentational assertions of who can see the
 * destructive actions. Server-side authority (owner-only transfer, owner never
 * removable, fail-closed on 0 rows) lives in transferClubOwnership /
 * removeClubMember + the transfer_club_ownership RPC and is enforced there.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { ClubMemberRow, type ClubMemberRowData } from "@/components/clubs/ClubMemberRow";

afterEach(() => cleanup());

const owner: ClubMemberRowData = { user_id: "owner-1", role: "owner", profiles: { display_name: "Cap" } };
const admin: ClubMemberRowData = { user_id: "admin-1", role: "admin", profiles: { display_name: "Vice" } };
const member: ClubMemberRowData = { user_id: "member-1", role: "member", profiles: { display_name: "Rookie" } };

function renderRow(
  m: ClubMemberRowData,
  over: Partial<React.ComponentProps<typeof ClubMemberRow>> = {},
) {
  const fns = {
    onPromote: vi.fn(),
    onDemote: vi.fn(),
    onTransferOwner: vi.fn(),
    onRemove: vi.fn(),
  };
  render(
    <ClubMemberRow m={m} canManage callerIsOwner isSelf={false} {...fns} {...over} />,
  );
  return fns;
}

describe("ClubMemberRow — ownership transfer & removal boundaries", () => {
  it("owner caller sees Make owner + Remove on a member row", () => {
    renderRow(member);
    expect(screen.getByTestId("club-member-transfer-member-1")).toBeTruthy();
    expect(screen.getByTestId("club-member-remove-member-1")).toBeTruthy();
  });

  it("admin caller (not owner) sees Remove but NOT Make owner", () => {
    renderRow(member, { callerIsOwner: false });
    expect(screen.queryByTestId("club-member-transfer-member-1")).toBeNull();
    expect(screen.getByTestId("club-member-remove-member-1")).toBeTruthy();
  });

  it("owner row never shows transfer or remove", () => {
    renderRow(owner);
    expect(screen.queryByTestId("club-member-transfer-owner-1")).toBeNull();
    expect(screen.queryByTestId("club-member-remove-owner-1")).toBeNull();
  });

  it("own row never shows transfer or remove", () => {
    renderRow(admin, { isSelf: true });
    expect(screen.queryByTestId("club-member-transfer-admin-1")).toBeNull();
    expect(screen.queryByTestId("club-member-remove-admin-1")).toBeNull();
  });

  it("non-manager sees no destructive actions", () => {
    renderRow(member, { canManage: false });
    expect(screen.queryByTestId("club-member-transfer-member-1")).toBeNull();
    expect(screen.queryByTestId("club-member-remove-member-1")).toBeNull();
  });

  it("transfer requires the onTransferOwner handler even for an owner", () => {
    renderRow(member, { onTransferOwner: undefined });
    expect(screen.queryByTestId("club-member-transfer-member-1")).toBeNull();
  });

  it("clicking Make owner fires onTransferOwner with the user id", () => {
    const fns = renderRow(admin);
    fireEvent.click(screen.getByTestId("club-member-transfer-admin-1"));
    expect(fns.onTransferOwner).toHaveBeenCalledWith("admin-1");
  });

  it("clicking Remove fires onRemove with the user id", () => {
    const fns = renderRow(member);
    fireEvent.click(screen.getByTestId("club-member-remove-member-1"));
    expect(fns.onRemove).toHaveBeenCalledWith("member-1");
  });

  it("pending disables the destructive actions (no double-fire)", () => {
    const fns = renderRow(member, { pending: true });
    const transfer = screen.getByTestId("club-member-transfer-member-1") as HTMLButtonElement;
    const remove = screen.getByTestId("club-member-remove-member-1") as HTMLButtonElement;
    expect(transfer.disabled).toBe(true);
    expect(remove.disabled).toBe(true);
    fireEvent.click(transfer);
    fireEvent.click(remove);
    expect(fns.onTransferOwner).not.toHaveBeenCalled();
    expect(fns.onRemove).not.toHaveBeenCalled();
  });
});
