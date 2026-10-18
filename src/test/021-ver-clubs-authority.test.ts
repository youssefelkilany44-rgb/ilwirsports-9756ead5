// 021 T061 / FR-047 (CLB-FR-01..07) — characterization of club authority. Authority comes from the owning record,
// the membership row may add a role, and a failed read is "indeterminate", never a downgrade. These tests pin
// current behaviour. A failing assertion is a defect for the named deferred spec, recorded in evidence/lane-ver.md.
import { describe, expect, it } from "vitest";
import {
  canCreateInClub,
  canManageClub,
  clubAuthority,
  isClubMember,
  type ClubAuthorityInput,
} from "@/lib/club-authority";

const OWNER = "00000000-0000-4000-8000-0000000000a1";
const VIEWER = "00000000-0000-4000-8000-0000000000a2";
const community = { owner_id: OWNER, listing_kind: "community" };
const directoryHub = { owner_id: OWNER, listing_kind: "directory" };

function input(over: Partial<ClubAuthorityInput>): ClubAuthorityInput {
  return { club: community, viewerId: VIEWER, meRole: null, clubReadOk: true, membershipReadOk: true, ...over };
}

describe("VER clubs — authority comes from the owning record, with honest failures", () => {
  it("a failed club read is indeterminate, even for the named owner", () => {
    expect(clubAuthority(input({ club: null, viewerId: OWNER, clubReadOk: false }))).toBe("indeterminate");
    expect(clubAuthority(input({ club: community, viewerId: OWNER, clubReadOk: false }))).toBe("indeterminate");
  });

  it("a failed membership read is indeterminate, so it is never confused with holding no row", () => {
    expect(clubAuthority(input({ viewerId: OWNER, membershipReadOk: false }))).toBe("indeterminate");
    expect(clubAuthority(input({ meRole: null, membershipReadOk: false }))).toBe("indeterminate");
  });

  it("a signed-out viewer is a visitor, not indeterminate", () => {
    expect(clubAuthority(input({ viewerId: null }))).toBe("visitor");
  });
});

describe("VER clubs — the owning record wins on a community club", () => {
  it("the owner_id match on a community club is owner, even with no membership row", () => {
    expect(clubAuthority(input({ viewerId: OWNER, meRole: null }))).toBe("owner");
  });

  it("an owner_id on a directory hub never makes its viewer an owner", () => {
    expect(clubAuthority(input({ club: directoryHub, viewerId: OWNER, meRole: null }))).toBe("visitor");
  });

  it("a NULL listing_kind reads as a directory hub, so it cannot grant ownership", () => {
    expect(clubAuthority(input({ club: { owner_id: OWNER, listing_kind: null }, viewerId: OWNER }))).toBe("visitor");
  });

  it("an owner role row on a directory hub is a member, not an owner", () => {
    expect(clubAuthority(input({ club: directoryHub, meRole: "owner" }))).toBe("member");
  });

  it("an owner role row on a community club is an owner even if owner_id is unset", () => {
    expect(clubAuthority(input({ club: { owner_id: null, listing_kind: "community" }, meRole: "owner" }))).toBe("owner");
  });
});

describe("VER clubs — membership adds a role", () => {
  it("an admin row is admin, a member row is member, and no row is visitor", () => {
    expect(clubAuthority(input({ meRole: "admin" }))).toBe("admin");
    expect(clubAuthority(input({ meRole: "member" }))).toBe("member");
    expect(clubAuthority(input({ meRole: null }))).toBe("visitor");
  });
});

describe("VER clubs — the capability gates", () => {
  it("only owner and admin manage the club, and create in it", () => {
    expect(canManageClub("owner")).toBe(true);
    expect(canManageClub("admin")).toBe(true);
    expect(canManageClub("member")).toBe(false);
    expect(canManageClub("visitor")).toBe(false);
    expect(canManageClub("indeterminate")).toBe(false);
    expect(canCreateInClub("admin")).toBe(true);
    expect(canCreateInClub("member")).toBe(false);
  });

  it("indeterminate is never a member, so no join door or member surface is offered on a failed read", () => {
    expect(isClubMember("owner")).toBe(true);
    expect(isClubMember("admin")).toBe(true);
    expect(isClubMember("member")).toBe(true);
    expect(isClubMember("visitor")).toBe(false);
    expect(isClubMember("indeterminate")).toBe(false);
  });
});
