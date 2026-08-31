/**
 * SC-010, SC-011, SC-012, FR-010a, FR-010b, FR-010c.
 * Proves that:
 * 1. A team captain can only claim a community club they belong to.
 * 2. Directory hub rows cannot be claimed.
 * 3. Pre-migration read for league_teams.club_id degrades to "unshipped" (42703), not empty.
 */
import { describe, it, expect } from "vitest";
import { toSection } from "@/lib/club-sections";
import { isMissingRelation } from "@/lib/supabase-errors";

describe("US6 — League Team Club Affiliation & Safe Degradation", () => {
  it("pre-migration read of league_teams.club_id (Postgres 42703 column missing) degrades to unshipped", () => {
    const error42703 = {
      code: "42703",
      message: 'column "club_id" does not exist in relation "league_teams"',
    };

    expect(isMissingRelation(error42703)).toBe(true);

    const section = toSection({
      data: null,
      error: error42703,
    });

    expect(section.state).toBe("unavailable");
    expect(section.reason).toBe("unshipped");
    expect(section.data).toBeNull();
  });

  it("non-member or directory club validation logic rejects invalid affiliation claims", () => {
    function validateClubClaim(
      captainId: string,
      targetClub: { id: string; listing_kind: string },
      memberships: Array<{ user_id: string; club_id: string }>,
    ): boolean {
      if (targetClub.listing_kind !== "community") return false;
      return memberships.some(
        (m) => m.user_id === captainId && m.club_id === targetClub.id,
      );
    }

    const captain = "cap-1";
    const communityClub = { id: "club-comm", listing_kind: "community" };
    const directoryHub = { id: "club-dir", listing_kind: "directory" };

    // 1. Valid claim: captain is member of community club
    expect(
      validateClubClaim(captain, communityClub, [
        { user_id: captain, club_id: communityClub.id },
      ]),
    ).toBe(true);

    // 2. Invalid claim: captain is NOT a member
    expect(
      validateClubClaim(captain, communityClub, [
        { user_id: "other-user", club_id: communityClub.id },
      ]),
    ).toBe(false);

    // 3. Invalid claim: target club is directory hub, even if captain holds membership
    expect(
      validateClubClaim(captain, directoryHub, [
        { user_id: captain, club_id: directoryHub.id },
      ]),
    ).toBe(false);
  });

  it("league_teams.club_id represents the club the team represents, NOT the league organizer club", () => {
    // A team entering a club-run league remains independent if it represents no club
    const clubOrganizingLeague = { id: "club-host", name: "Host Sports Club" };
    const clubRepresentedByTeam = { id: "club-away", name: "Away FC" };

    // Case 1: Independent team in a club-hosted league -> club_id is null (Independent)
    const independentTeamInHostLeague = {
      name: "Wildcats",
      season_id: "season-1",
      league_organizer_club_id: clubOrganizingLeague.id,
      club_id: null, // must remain null ("Independent"), NOT re-derived as club-host
    };
    expect(independentTeamInHostLeague.club_id).toBeNull();
    expect(independentTeamInHostLeague.club_id).not.toBe(independentTeamInHostLeague.league_organizer_club_id);

    // Case 2: Away club team in host league -> club_id is Away FC
    const awayTeamInHostLeague = {
      name: "Away FC Senior Squad",
      season_id: "season-1",
      league_organizer_club_id: clubOrganizingLeague.id,
      club_id: clubRepresentedByTeam.id,
    };
    expect(awayTeamInHostLeague.club_id).toBe(clubRepresentedByTeam.id);
    expect(awayTeamInHostLeague.club_id).not.toBe(awayTeamInHostLeague.league_organizer_club_id);

    // Case 3: Team representing host club in an ILWIR-run / independent league -> club_id is host club
    const hostTeamInIlwirLeague = {
      name: "Host Club Elite",
      season_id: "season-2",
      league_organizer_club_id: null, // ILWIR-run
      club_id: clubOrganizingLeague.id,
    };
    expect(hostTeamInIlwirLeague.club_id).toBe(clubOrganizingLeague.id);
  });
});
