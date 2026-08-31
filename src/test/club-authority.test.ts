/**
 * Authority comes from the owning record, not from a denormalized join row.
 *
 * The defect this guards: `meRole` was derived solely from `club_members`, so
 * an owner whose membership row was missing — or whose read of it was blocked
 * by RLS — was shown "Join free" on the club they own. Constitution v1.1.0
 * Principle VIII.
 */
import { describe, it, expect } from "vitest";
import {
  clubAuthority,
  canManageClub,
  isClubMember,
  canCreateInClub,
  type Authority,
} from "@/lib/club-authority";

const OWNER = "11111111-1111-1111-1111-111111111111";
const STRANGER = "22222222-2222-2222-2222-222222222222";

const community = { owner_id: OWNER, listing_kind: "community" };
const directory = { owner_id: OWNER, listing_kind: "directory" };
/** Historic rows predate the column; the read helpers treat NULL as directory. */
const legacyNull = { owner_id: OWNER, listing_kind: null };

const ok = { clubReadOk: true, membershipReadOk: true };

describe("clubAuthority — the owning record", () => {
  it("recognises the owner with no club_members row at all", () => {
    expect(
      clubAuthority({ club: community, viewerId: OWNER, meRole: null, ...ok }),
    ).toBe("owner");
  });

  it("recognises the owner when the membership row exists too", () => {
    expect(
      clubAuthority({ club: community, viewerId: OWNER, meRole: "owner", ...ok }),
    ).toBe("owner");
  });

  it("does not promote a stranger on someone else's club", () => {
    expect(
      clubAuthority({ club: community, viewerId: STRANGER, meRole: null, ...ok }),
    ).toBe("visitor");
  });
});

describe("clubAuthority — a directory hub is nobody's club", () => {
  it("never promotes a seeded owner_id on a directory row", () => {
    expect(
      clubAuthority({ club: directory, viewerId: OWNER, meRole: null, ...ok }),
    ).toBe("visitor");
  });

  it("treats a legacy NULL listing_kind as directory", () => {
    expect(
      clubAuthority({ club: legacyNull, viewerId: OWNER, meRole: null, ...ok }),
    ).toBe("visitor");
  });

  it("downgrades even an explicit owner ROLE on a directory row to member", () => {
    expect(
      clubAuthority({ club: directory, viewerId: OWNER, meRole: "owner", ...ok }),
    ).toBe("member");
  });
});

describe("clubAuthority — membership enriches, it does not decide", () => {
  it("reads admin from the membership row", () => {
    expect(
      clubAuthority({ club: community, viewerId: STRANGER, meRole: "admin", ...ok }),
    ).toBe("admin");
  });

  it("reads a plain member from the membership row", () => {
    expect(
      clubAuthority({ club: community, viewerId: STRANGER, meRole: "member", ...ok }),
    ).toBe("member");
  });

  it("still honours an owner role when owner_id is unset", () => {
    expect(
      clubAuthority({
        club: { owner_id: null, listing_kind: "community" },
        viewerId: STRANGER,
        meRole: "owner",
        ...ok,
      }),
    ).toBe("owner");
  });
});

describe("clubAuthority — a failed read never downgrades anyone", () => {
  it("is indeterminate when the club read failed", () => {
    expect(
      clubAuthority({
        club: community,
        viewerId: OWNER,
        meRole: "owner",
        clubReadOk: false,
        membershipReadOk: true,
      }),
    ).toBe("indeterminate");
  });

  it("is indeterminate when the membership read failed", () => {
    expect(
      clubAuthority({
        club: community,
        viewerId: STRANGER,
        meRole: null,
        clubReadOk: true,
        membershipReadOk: false,
      }),
    ).toBe("indeterminate");
  });

  it("is indeterminate when the club is missing entirely", () => {
    expect(
      clubAuthority({ club: null, viewerId: OWNER, meRole: null, ...ok }),
    ).toBe("indeterminate");
  });

  it("does NOT fall back to visitor on a failed read", () => {
    const result = clubAuthority({
      club: community,
      viewerId: OWNER,
      meRole: null,
      clubReadOk: false,
      membershipReadOk: true,
    });
    expect(result).not.toBe("visitor");
  });
});

describe("clubAuthority — signed out is a visitor, not a failure", () => {
  it("returns visitor for a signed-out viewer on a healthy read", () => {
    expect(
      clubAuthority({ club: community, viewerId: null, meRole: null, ...ok }),
    ).toBe("visitor");
  });
});

describe("authority predicates", () => {
  it("indeterminate grants nothing", () => {
    expect(canManageClub("indeterminate")).toBe(false);
    expect(isClubMember("indeterminate")).toBe(false);
    expect(canCreateInClub("indeterminate")).toBe(false);
  });

  it("visitor grants nothing", () => {
    expect(canManageClub("visitor")).toBe(false);
    expect(isClubMember("visitor")).toBe(false);
    expect(canCreateInClub("visitor")).toBe(false);
  });

  it("owner and admin may manage and create", () => {
    for (const a of ["owner", "admin"] as Authority[]) {
      expect(canManageClub(a)).toBe(true);
      expect(canCreateInClub(a)).toBe(true);
      expect(isClubMember(a)).toBe(true);
    }
  });

  it("a plain member belongs but may not manage", () => {
    expect(isClubMember("member")).toBe(true);
    expect(canManageClub("member")).toBe(false);
  });
});
