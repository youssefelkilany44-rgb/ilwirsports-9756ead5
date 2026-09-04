import { describe, it, expect } from "vitest";
import { clubSummarySentences } from "@/lib/club-summary";
import { isSubstantialClub, isSubstantialVenue } from "@/lib/seo-public.functions";
// @ts-expect-error measure-url-substance is an mjs script without declaration file
import { evaluateSubstance } from "../../scripts/measure-url-substance.mjs";

describe("T005, T006, T007: Substance Threshold, Grounded Summaries & Sitemap De-indexing (FR-006, FR-007, FR-009)", () => {
  describe("T005 Anti-Padding Quality Gate Control", () => {
    it("fails a page of repeated filler at twice the word count (>600 words)", () => {
      // 20 words repeated 35 times = 700 words
      const fillerPhrase = "welcome to our sports platform where you can join clubs find venues and play matches with great players every day ";
      const paddedText = fillerPhrase.repeat(35);

      const result = evaluateSubstance(paddedText, 300);
      expect(result.totalWords).toBeGreaterThan(600);
      // TTR must be tiny (< 0.05) and fail the 0.35 threshold
      expect(result.ttr).toBeLessThan(0.10);
      expect(result.substantial).toBe(false);
      expect(result.failReason).toContain("repetitive filler");
    });

    it("passes genuine diverse content with sufficient word count", () => {
      const genuineArticle = `
        Futsal tactics in 5-a-side require understanding structural transitions between diamond and box formations.
        In modern Malaysian grassroots football, rotation speed dictates defensive stability against counter-attacks.
        When playing high-intensity matches in Subang or Petaling Jaya courts, court friction and ventilation directly
        impact anaerobic stamina. Amateur hosts must plan hydration intervals, player substitutions, and tactical
        discipline to prevent second-half fatigue and muscle injuries. Proper court booking etiquette requires confirming
        rosters twenty-four hours in advance to eliminate no-show friction.
      `;
      // High vocabulary variety
      const result = evaluateSubstance(genuineArticle, 50);
      expect(result.ttr).toBeGreaterThan(0.60);
      expect(result.substantial).toBe(true);
    });
  });

  describe("T007 Grounded Summaries Control (FR-007: Nothing Fabricated)", () => {
    it("never emits a session sentence when sessionCount is 0", () => {
      const sentences = clubSummarySentences({
        name: "Bangsar Kickers",
        sport: "football",
        city: "Kuala Lumpur",
        member_count: 12,
        sessionCount: 0,
        tournamentCount: 0,
      });

      const joined = sentences.join(" ");
      expect(joined).toContain("Bangsar Kickers is a football club in Kuala Lumpur.");
      expect(joined).toContain("12 players have joined");
      expect(joined).not.toContain("session");
      expect(joined).not.toContain("tournament");
    });

    it("never emits a member sentence when member_count is 0 or null", () => {
      const sentences = clubSummarySentences({
        name: "Subang Smashers",
        sport: "badminton",
        city: "Subang Jaya",
        member_count: 0,
        sessionCount: 2,
      });

      const joined = sentences.join(" ");
      expect(joined).not.toContain("0 players");
      expect(joined).not.toContain("player has joined");
      expect(joined).toContain("2 public sessions are open to join");
    });

    it("never emits a dangling 'in ' when city and region are null", () => {
      const sentences = clubSummarySentences({
        name: "Nomad FC",
        sport: "football",
        city: null,
        region: null,
      });

      const joined = sentences.join(" ");
      expect(joined).toBe("Nomad FC is a football club on ILWIR.");
      expect(joined).not.toContain("in .");
      expect(joined).not.toContain("in null");
    });
  });

  describe("T010 Factual Venue Summaries (FR-007: Real Data Only)", () => {
    it("never emits a session sentence when sessionCount is 0", async () => {
      const { venueSummarySentences } = await import("@/lib/venue-summary");
      const sentences = venueSummarySentences({
        name: "Subang Arena",
        city: "Subang Jaya",
        area_label: "USJ 1",
        sports: ["futsal", "badminton"],
        address: "Jalan USJ 1/1",
        sessionCount: 0,
      });

      const joined = sentences.join(" ");
      expect(joined).toContain("Subang Arena is a verified sports venue located in USJ 1, Subang Jaya.");
      expect(joined).toContain("The facility supports futsal and badminton.");
      expect(joined).toContain("Located at Jalan USJ 1/1.");
      expect(joined).not.toContain("session");
    });

    it("never emits an address sentence when address is null or missing", async () => {
      const { venueSummarySentences } = await import("@/lib/venue-summary");
      const sentences = venueSummarySentences({
        name: "PJ Community Court",
        city: "Petaling Jaya",
        address: null,
        sessionCount: 3,
      });

      const joined = sentences.join(" ");
      expect(joined).toContain("3 upcoming sessions are scheduled at this venue.");
      expect(joined).not.toContain("Located at");
    });
  });

  describe("T007 Substance Gate for Sitemaps & Robots Meta", () => {
    it("de-indexes a club with 0 members, 0 sessions, and no description", () => {
      const isSubstantial = isSubstantialClub({
        member_count: 0,
        description: "",
        sessionsCount: 0,
        tournamentsCount: 0,
      });
      expect(isSubstantial).toBe(false);
    });

    it("keeps indexed a club with real members or real sessions", () => {
      expect(isSubstantialClub({ member_count: 15 })).toBe(true);
      expect(isSubstantialClub({ sessionsCount: 1 })).toBe(true);
      expect(isSubstantialClub({ tournamentsCount: 1 })).toBe(true);
      expect(isSubstantialClub({ description: "A passionate grassroots badminton community meeting every Tuesday in Petaling Jaya for competitive doubles." })).toBe(true);
    });

    it("de-indexes a venue stub with no address and no sessions", () => {
      const isSubstantial = isSubstantialVenue({
        address: null,
        lat: null,
        lng: null,
        sessionsCount: 0,
      });
      expect(isSubstantial).toBe(false);
    });

    it("keeps indexed a venue with verified street address and coordinates", () => {
      const isSubstantial = isSubstantialVenue({
        address: "Jalan USJ 1/1, Subang Jaya",
        lat: 3.0567,
        lng: 101.5982,
        sessionsCount: 0,
      });
      expect(isSubstantial).toBe(true);
    });
  });
});
