import { describe, it, expect } from "vitest";
import {
  isCommunityClub,
  isDirectoryHub,
  belongsInMyClubs,
  qualifiesAsMyClub,
} from "@/lib/club-directory";

describe("S-X21 & S-X23: Three surfaces club unification contract", () => {
  describe("Surface 1 (compete.tsx my-club-brief rail)", () => {
    it("rejects a directory hub where the user is merely the seeded owner", () => {
      const membership = {
        role: "owner",
        club: { id: "hub-1", name: "Kuala Lumpur Harps", listing_kind: "directory" },
      };
      expect(qualifiesAsMyClub(membership)).toBe(false);
    });

    it("rejects a legacy directory hub with null listing_kind where user is owner", () => {
      const membership = {
        role: "owner",
        club: { id: "hub-2", name: "Bangsar FC", listing_kind: null },
      };
      expect(qualifiesAsMyClub(membership)).toBe(false);
    });

    it("accepts a real community club for an owner", () => {
      const membership = {
        role: "owner",
        club: { id: "comm-1", name: "Subang Smashers", listing_kind: "community" },
      };
      expect(qualifiesAsMyClub(membership)).toBe(true);
    });

    it("accepts a real community club for a regular member", () => {
      const membership = {
        role: "member",
        club: { id: "comm-2", name: "PJ Strikers", listing_kind: "community" },
      };
      expect(qualifiesAsMyClub(membership)).toBe(true);
    });
  });

  describe("Surface 2 (listMyClubs server function)", () => {
    it("filters out directory hubs with role 'owner'", () => {
      const row = { role: "owner", listing_kind: "directory" };
      expect(belongsInMyClubs(row)).toBe(false);
    });

    it("filters out legacy null listing_kind rows with role 'owner'", () => {
      const row = { role: "owner", listing_kind: null };
      expect(belongsInMyClubs(row)).toBe(false);
    });

    it("keeps community clubs for both owner and members", () => {
      expect(belongsInMyClubs({ role: "owner", listing_kind: "community" })).toBe(true);
      expect(belongsInMyClubs({ role: "admin", listing_kind: "community" })).toBe(true);
      expect(belongsInMyClubs({ role: "member", listing_kind: "community" })).toBe(true);
    });
  });

  describe("Surface 3 (club detail surface isHub / isCommunityClub)", () => {
    it("classifies 'directory' and null as directory hubs, not community clubs", () => {
      expect(isDirectoryHub({ listing_kind: "directory" })).toBe(true);
      expect(isCommunityClub({ listing_kind: "directory" })).toBe(false);

      expect(isDirectoryHub({ listing_kind: null })).toBe(true);
      expect(isCommunityClub({ listing_kind: null })).toBe(false);

      expect(isDirectoryHub(null)).toBe(true);
      expect(isCommunityClub(null)).toBe(false);
    });

    it("classifies 'community' as community club, not directory hub", () => {
      expect(isDirectoryHub({ listing_kind: "community" })).toBe(false);
      expect(isCommunityClub({ listing_kind: "community" })).toBe(true);
    });
  });

  describe("NEGATIVE CONTROL: Seeded OWNER of directory row across all 3 surfaces", () => {
    it("all three surfaces agree that a seeded directory row does NOT qualify as an active community club", () => {
      const seededRow = {
        id: "seed-hub-113",
        name: "National Sports Hub",
        role: "owner",
        listing_kind: "directory",
      };

      // Surface 1: compete.tsx home club selector
      const surface1Verdict = qualifiesAsMyClub({
        role: seededRow.role,
        club: { listing_kind: seededRow.listing_kind },
      });
      expect(surface1Verdict).toBe(false);

      // Surface 2: listMyClubs filter
      const surface2Verdict = belongsInMyClubs({
        role: seededRow.role,
        listing_kind: seededRow.listing_kind,
      });
      expect(surface2Verdict).toBe(false);

      // Surface 3: detail route community check
      const surface3CommunityVerdict = isCommunityClub({
        listing_kind: seededRow.listing_kind,
      });
      const surface3IsHubVerdict = isDirectoryHub({
        listing_kind: seededRow.listing_kind,
      });
      expect(surface3CommunityVerdict).toBe(false);
      expect(surface3IsHubVerdict).toBe(true);

      // Complete agreement across surfaces:
      expect(surface1Verdict).toEqual(surface2Verdict);
      expect(surface1Verdict).toBe(surface3CommunityVerdict);
    });
  });
});
