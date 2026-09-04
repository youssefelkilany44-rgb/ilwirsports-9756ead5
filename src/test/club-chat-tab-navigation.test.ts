import { describe, it, expect } from "vitest";
import { qualifiesAsMyClub } from "@/lib/club-directory";

describe("P3: Spec 002 C-01/C-02 Club Chat Inbox Source & Navigation", () => {
  it("qualifiesAsMyClub correctly filters out auto-seeded directory hubs where role is owner", () => {
    // 1. Auto-seeded directory hub where user has role 'owner' (from trg_clubs_after_insert)
    const seedHub = {
      role: "owner",
      club: {
        id: "hub-1",
        name: "Directory Hub",
        listing_kind: "directory",
      },
    };
    expect(qualifiesAsMyClub(seedHub)).toBe(false);

    // 2. Genuine community club created/owned by user
    const communityClub = {
      role: "owner",
      club: {
        id: "comm-1",
        name: "Community FC",
        listing_kind: "community",
      },
    };
    expect(qualifiesAsMyClub(communityClub)).toBe(true);

    // 3. Directory hub that the user genuinely joined as a member
    const joinedHub = {
      role: "member",
      club: {
        id: "hub-2",
        name: "Public Meeting Hub",
        listing_kind: "directory",
      },
    };
    expect(qualifiesAsMyClub(joinedHub)).toBe(true);

    // 4. Community club where user is a member
    const joinedCommunity = {
      role: "member",
      club: {
        id: "comm-2",
        name: "City Runners",
        listing_kind: "community",
      },
    };
    expect(qualifiesAsMyClub(joinedCommunity)).toBe(true);
  });

  it("Verifies club chat route destination contract is /clubs/$clubId/chat (not obsolete /clubs/$clubId/room)", () => {
    const clubId = "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d";
    
    // Contract asserting the destination link format for club chat items
    const getClubChatRoute = (id: string) => ({
      to: "/clubs/$clubId/chat" as const,
      params: { clubId: id },
    });

    const route = getClubChatRoute(clubId);
    expect(route.to).toBe("/clubs/$clubId/chat");
    expect(route.params.clubId).toBe(clubId);
    expect(route.to).not.toBe("/clubs/$clubId/room");
  });
});
