import { describe, it, expect } from "vitest";
import { canPostClubAnnouncement } from "@/lib/club-announcement-auth";

const CLUB = { owner_id: "u-owner", listing_kind: "community" };

describe("canPostClubAnnouncement — owner recognised with or without a member row", () => {
  it("authorises the owner via clubs.owner_id with no membership row", () => {
    expect(
      canPostClubAnnouncement({ club: CLUB, viewerId: "u-owner", memberRole: null }),
    ).toBe(true);
  });

  it("authorises owner and admin membership rows", () => {
    expect(
      canPostClubAnnouncement({ club: CLUB, viewerId: "u-admin", memberRole: "admin" }),
    ).toBe(true);
    expect(
      canPostClubAnnouncement({ club: CLUB, viewerId: "u-owner", memberRole: "owner" }),
    ).toBe(true);
  });

  it("denies ordinary members and strangers", () => {
    expect(
      canPostClubAnnouncement({ club: CLUB, viewerId: "u-member", memberRole: "member" }),
    ).toBe(false);
    expect(
      canPostClubAnnouncement({ club: CLUB, viewerId: "u-stranger", memberRole: null }),
    ).toBe(false);
  });

  it("denies signed-out viewers and a missing club", () => {
    expect(
      canPostClubAnnouncement({ club: CLUB, viewerId: null, memberRole: null }),
    ).toBe(false);
    expect(
      canPostClubAnnouncement({ club: null, viewerId: "u-owner", memberRole: null }),
    ).toBe(false);
  });

  it("never authorises from a directory seed owner_id (club-model §1.1)", () => {
    const hub = { owner_id: "u-seed", listing_kind: "directory" };
    expect(
      canPostClubAnnouncement({ club: hub, viewerId: "u-seed", memberRole: null }),
    ).toBe(false);
    expect(
      canPostClubAnnouncement({ club: hub, viewerId: "u-seed", memberRole: "admin" }),
    ).toBe(false);
  });

  it("treats legacy NULL listing_kind as directory", () => {
    const legacy = { owner_id: "u-seed", listing_kind: null };
    expect(
      canPostClubAnnouncement({ club: legacy, viewerId: "u-seed", memberRole: null }),
    ).toBe(false);
  });
});
