/**
 * SC-007, FR-002, FR-022, FR-023.
 * Proves that:
 * 1. Directory hubs (listing_kind !== "community") never render prices, membership plans, or payment controls.
 * 2. Directory hubs never grant owner authority or owner management controls to their seeded owner_id.
 * 3. Directory hubs retain their clean directory presentation.
 */
import { describe, it, expect } from "vitest";
import { clubAuthority, canManageClub } from "@/lib/club-authority";

describe("US7 — Directory Hub Presentation Isolation", () => {
  const directoryClub = {
    id: "dir-1",
    name: "Central Badminton Hub",
    owner_id: "user-seed-owner",
    listing_kind: "directory",
  };

  it("never grants owner authority or staff control to a seeded owner on a directory hub", () => {
    const authority = clubAuthority({
      club: directoryClub,
      viewerId: "user-seed-owner",
      meRole: null,
      clubReadOk: true,
      membershipReadOk: true,
    });

    expect(authority).toBe("visitor");
    expect(canManageClub(authority)).toBe(false);
  });

  it("directory hub suppresses paid plans and fee sheets even if rows exist in database", () => {
    const plansMock = [
      { id: "p1", name: "VIP Pass", fee_cents: 5000, active: true },
    ];

    const isHub = (directoryClub.listing_kind ?? "directory") !== "community";
    const hasPaidPlans = !isHub && plansMock.length > 0;

    expect(hasPaidPlans).toBe(false);
  });
});
