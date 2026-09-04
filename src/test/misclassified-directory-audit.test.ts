import { describe, it, expect } from "vitest";
import { findMisclassifiedClubs } from "@/lib/club-directory-audit";

describe("S-X22: Audit misclassified directory rows", () => {
  it("leaves genuine passive directory hubs untouched", () => {
    const clubs = [
      { id: "hub-1", name: "Seeded Hub 1", owner_id: "owner-sys", listing_kind: "directory" },
      { id: "hub-2", name: "Seeded Hub 2", owner_id: "owner-sys", listing_kind: null },
    ];
    const memberships = [
      { club_id: "hub-1", user_id: "owner-sys", role: "owner" },
      { club_id: "hub-2", user_id: "owner-sys", role: "owner" },
    ];
    const misclassified = findMisclassifiedClubs(clubs, memberships, [], []);
    expect(misclassified).toEqual([]);
  });

  it("does not flag real community clubs even if they have sessions and members", () => {
    const clubs = [
      { id: "comm-1", name: "Subang Smashers", owner_id: "user-1", listing_kind: "community" },
    ];
    const memberships = [
      { club_id: "comm-1", user_id: "user-1", role: "owner" },
      { club_id: "comm-1", user_id: "user-2", role: "member" },
    ];
    const sessions = [{ id: "sess-1", club_id: "comm-1" }];
    const misclassified = findMisclassifiedClubs(clubs, memberships, sessions, []);
    expect(misclassified).toEqual([]);
  });

  describe("NEGATIVE CONTROLS", () => {
    it("MUST flag a directory row if it has non-owner members", () => {
      const clubs = [
        { id: "hub-bad-1", name: "Active Badminton Hub", owner_id: "owner-sys", listing_kind: "directory" },
      ];
      const memberships = [
        { club_id: "hub-bad-1", user_id: "owner-sys", role: "owner" },
        { club_id: "hub-bad-1", user_id: "player-99", role: "member" },
      ];
      const misclassified = findMisclassifiedClubs(clubs, memberships, [], []);
      expect(misclassified.length).toBe(1);
      expect(misclassified[0].id).toBe("hub-bad-1");
      expect(misclassified[0].reasons).toContain("1 non-owner member(s)");
    });

    it("MUST flag a directory row if it has scheduled sessions", () => {
      const clubs = [
        { id: "hub-bad-2", name: "Football Hub With Games", owner_id: "owner-sys", listing_kind: "directory" },
      ];
      const sessions = [
        { id: "s-1", club_id: "hub-bad-2", title: "Friendly Match" },
        { id: "s-2", club_id: "hub-bad-2", title: "Training" },
      ];
      const misclassified = findMisclassifiedClubs(clubs, [], sessions, []);
      expect(misclassified.length).toBe(1);
      expect(misclassified[0].id).toBe("hub-bad-2");
      expect(misclassified[0].reasons).toContain("2 session(s)");
    });

    it("MUST flag a directory row if it has club announcements", () => {
      const clubs = [
        { id: "hub-bad-3", name: "Padel Hub With News", owner_id: "owner-sys", listing_kind: null },
      ];
      const announcements = [
        { id: "a-1", club_id: "hub-bad-3", title: "Court Maintenance" },
      ];
      const misclassified = findMisclassifiedClubs(clubs, [], [], announcements);
      expect(misclassified.length).toBe(1);
      expect(misclassified[0].id).toBe("hub-bad-3");
      expect(misclassified[0].reasons).toContain("1 announcement(s)");
    });
  });
});
