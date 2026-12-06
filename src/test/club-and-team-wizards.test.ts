/**
 * Unit tests for Club and Team Wizards (T123–T131).
 *
 * Covers:
 *  - Club wizard 11 steps structure and validations (FR-110, T123)
 *  - Team wizard 8 steps structure (FR-117, T127)
 *  - T128 / FR-119c: No eligible season produces an honest error in step 1 validation
 *  - T130 / FR-050 / FR-119: Per-sport roster rules validate min/max player counts correctly
 *  - T131 / FR-119a: FeeBreakdown integration with member tier discount
 */

import { describe, it, expect } from "vitest";
import { createClubWizardSteps } from "@/components/clubs/club-wizard-steps";
import { translate } from "@/lib/i18n";

const enT = (key: string) => translate("en", key);
import { createTeamWizardSteps, type EligibleSeason } from "@/components/clubs/team-wizard-steps";
import { rosterRule, validateRosterSize } from "@/lib/roster-rules";
import { autoSlug, extractCreateClubPayload } from "@/lib/club-wizard.schema";
import { competitionFee } from "@/lib/competition-pricing";

describe("T123 — Club Wizard Steps (FR-110)", () => {
  const mockSports = [
    { id: "s1", name: "Football", slug: "football" },
    { id: "s2", name: "Badminton", slug: "badminton" },
  ];

  it("produces exactly eleven steps matching FR-110", () => {
    const steps = createClubWizardSteps({ sports: mockSports, t: enT });
    expect(steps.length).toBe(11);
    expect(steps[0].title).toBe("Club Purpose");
    expect(steps[1].title).toBe("Club Identity");
    expect(steps[2].title).toBe("Primary Sport");
    expect(steps[3].title).toBe("Home Base & Location");
    expect(steps[4].title).toBe("Visibility & Joining Policy");
    expect(steps[5].title).toBe("Club Leadership");
    expect(steps[6].title).toBe("Activities & Sessions");
    expect(steps[7].title).toBe("Community & Channels");
    expect(steps[8].title).toBe("Competition Affiliation");
    expect(steps[9].title).toBe("Membership Model");
    expect(steps[10].title).toBe("Review & Founding Summary");
  });

  it("validates identity step requiring name >= 2 chars", () => {
    const steps = createClubWizardSteps({ sports: mockSports, t: enT });
    const identityStep = steps[1];
    expect(identityStep.validate?.({})).toBe("Club name must be at least 2 characters.");
    expect(identityStep.validate?.({ name: "A" })).toBe("Club name must be at least 2 characters.");
    expect(identityStep.validate?.({ name: "Al-Madinah FC" })).toBeNull();
  });

  it("autoSlug sanitizes club names correctly", () => {
    expect(autoSlug("Al-Madinah FC")).toBe("al-madinah-fc");
    expect(autoSlug("  KL Smashers (Pro)!! ")).toBe("kl-smashers-pro");
  });

  it("extractCreateClubPayload picks only supported server fn fields", () => {
    const payload = extractCreateClubPayload({
      name: "Al-Madinah FC",
      slug: "al-madinah-fc",
      sport_id: "s1" as any,
      region: "Kuala Lumpur",
      description: "Elite brotherhood club",
      purpose: "competitive",
      is_paid: false,
    });
    expect(payload).toEqual({
      name: "Al-Madinah FC",
      slug: "al-madinah-fc",
      sport_id: "s1",
      description: "Elite brotherhood club",
      region: "Kuala Lumpur",
      logo_url: undefined,
      banner_url: undefined,
    });
  });
});

describe("T127–T131 — Team Wizard & Roster Rules (FR-117–FR-119c)", () => {
  const mockClub = {
    id: "club-123",
    name: "Al-Madinah FC",
    slug: "al-madinah-fc",
    region: "Kuala Lumpur",
  };

  const mockSeasons: EligibleSeason[] = [
    {
      id: "season-1",
      name: "Season 1",
      status: "open",
      entry_fee_cents: 10000,
      max_teams: 16,
      currency: "MYR",
      league: {
        id: "league-1",
        name: "KL Premier Football",
        sport: "football",
        format: "team",
        city: "Kuala Lumpur",
        currency: "MYR",
      },
    },
  ];

  it("produces exactly 8 steps per FR-117", () => {
    const steps = createTeamWizardSteps({
      club: mockClub,
      seasons: mockSeasons,
      rosterCandidates: [],
      userTier: "free",
      currentUserId: "user-1",
      currentUserName: "Captain Yusuf",
      t: enT,
    });
    expect(steps.length).toBe(8);
    expect(steps[0].title).toBe("Select Season");
    expect(steps[1].title).toBe("Sport & Format");
    expect(steps[2].title).toBe("Team Name");
    expect(steps[3].title).toBe("Club Affiliation");
    expect(steps[4].title).toBe("Captain & Manager");
    expect(steps[5].title).toBe("Roster Validation");
    expect(steps[6].title).toBe("Fee Breakdown & Entitlements");
    expect(steps[7].title).toBe("Submit Registration");
  });

  it("T128 / FR-119c: step 1 fails validation with honest error when no seasons exist", () => {
    const steps = createTeamWizardSteps({
      club: mockClub,
      seasons: [], // Empty seasons
      rosterCandidates: [],
      userTier: "free",
      currentUserId: "user-1",
      currentUserName: "Captain Yusuf",
      t: enT,
    });
    expect(steps[0].validate?.({})).toBe(
      "No open seasons available. Cannot create team without season registration.",
    );
  });

  it("T130 / FR-050: validates roster size per sport rules", () => {
    // Football: min 11, max 23
    expect(rosterRule("football").min).toBe(11);
    expect(rosterRule("football").max).toBe(23);
    expect(validateRosterSize("football", 5)).toContain("Football requires at least 11 players");
    expect(validateRosterSize("football", 11)).toBeNull();
    expect(validateRosterSize("football", 18)).toBeNull();
    expect(validateRosterSize("football", 25)).toContain("Football allows at most 23 players");

    // Futsal: min 5, max 14
    expect(rosterRule("futsal").min).toBe(5);
    expect(rosterRule("futsal").max).toBe(14);
    expect(validateRosterSize("futsal", 3)).toContain("Futsal requires at least 5 players");
    expect(validateRosterSize("futsal", 8)).toBeNull();
    expect(validateRosterSize("futsal", 16)).toContain("Futsal allows at most 14 players");

    // Badminton doubles
    expect(rosterRule("badminton").min).toBe(2);
    expect(validateRosterSize("badminton", 1)).toContain("Badminton requires at least 2 players");
    expect(validateRosterSize("badminton", 2)).toBeNull();
  });

  it("T131 / FR-119a: FeeBreakdown computes member discounts properly", () => {
    const feeElite = competitionFee({
      item: "Team Entry · Al-Madinah First XI",
      context: "KL Premier Football · Season 1",
      basePriceCents: 10000,
      tier: "elite",
      recipient: "ILWIR",
      currency: "MYR",
    });
    // League perk table (MEM-07): Elite 25%, same as the server charge.
    expect(feeElite.memberDiscountPct).toBe(25);
    expect(feeElite.memberDiscountCents).toBe(2500);
    expect(feeElite.finalCents).toBe(7500);

    const feePro = competitionFee({
      item: "Team Entry · Al-Madinah First XI",
      context: "KL Premier Football · Season 1",
      basePriceCents: 10000,
      tier: "pro",
      recipient: "ILWIR",
      currency: "MYR",
    });
    expect(feePro.memberDiscountPct).toBe(10);
    expect(feePro.memberDiscountCents).toBe(1000);
    expect(feePro.finalCents).toBe(9000);
  });
});
