/**
 * SC-003, SC-004, SC-008, FR-014, FR-015, FR-016, FR-017.
 * Proves that empty-state actions on an owner-viewed club resolve to routes that exist.
 */
import { describe, it, expect } from "vitest";
import { emptyAction } from "@/lib/club-sections";
import type { ClubSection } from "@/lib/club-sections";

describe("US4 — Club empty states & actionable creation links", () => {
  const CLUB_ID = "c0000000-0000-0000-0000-000000000001";

  const KNOWN_ROUTES = [
    `/clubs/${CLUB_ID}/manage`,
    `/clubs/${CLUB_ID}/announcements/new`,
    // T132: the team wizard route ships with the wizard package (BLOCKED on
    // M4); updated in the same change as emptyAction so they cannot drift.
    `/clubs/${CLUB_ID}/teams/new`,
    "/leagues/new",
    "/leagues",
    "/tournaments/new",
  ];

  const CREATABLE_SECTIONS: ClubSection[] = [
    "sessions",
    "competitions",
    "teams",
    "roster",
    "announcements",
  ];

  it("returns actionable targets for every creatable section for owner and admin", () => {
    for (const section of CREATABLE_SECTIONS) {
      const ownerAction = emptyAction(section, "owner", CLUB_ID);
      expect(ownerAction, `Owner must have action for ${section}`).not.toBeNull();
      expect(KNOWN_ROUTES).toContain(ownerAction!.to);
      expect(ownerAction!.label).toBeTruthy();

      const adminAction = emptyAction(section, "admin", CLUB_ID);
      expect(adminAction, `Admin must have action for ${section}`).not.toBeNull();
      expect(KNOWN_ROUTES).toContain(adminAction!.to);
    }
  });

  it("returns null for non-creators (visitor, member) so they see honest empty state without creator links", () => {
    for (const section of CREATABLE_SECTIONS) {
      expect(emptyAction(section, "visitor", CLUB_ID)).toBeNull();
      expect(emptyAction(section, "member", CLUB_ID)).toBeNull();
      expect(emptyAction(section, "indeterminate", CLUB_ID)).toBeNull();
    }
  });

  it("rankings section returns null because rankings are earned, not created directly", () => {
    expect(emptyAction("rankings", "owner", CLUB_ID)).toBeNull();
    expect(emptyAction("rankings", "admin", CLUB_ID)).toBeNull();
  });
});
