/**
 * The two additions the club page was missing next to Strava/Reclub:
 * the price of a spot, and the name of the person who runs the club.
 */
import { describe, expect, it } from "vitest";
import { sessionFeeLine, totalMembersLabel, formatMoney } from "@/lib/club-session-fee";

describe("a club session card says what a spot costs", () => {
  it("free is one word", () => {
    expect(sessionFeeLine(0, "MYR")).toBe("Free");
    expect(sessionFeeLine(null, null)).toBe("Free");
  });

  it("paid says the price and what paying does", () => {
    // The Reclub shape: RM13 a head, and paying is what confirms the spot.
    expect(sessionFeeLine(1300, "MYR")).toBe("RM 13.00 · paying confirms your spot");
  });

  it("does not invent a currency", () => {
    expect(formatMoney(1300, null)).toBe("RM 13.00");
    expect(formatMoney(1300, "SGD")).toBe("SGD 13.00");
  });
});

describe("the crew count strip reads like English", () => {
  it("one member is singular", () => {
    expect(totalMembersLabel(1)).toBe("1 total member");
  });

  it("everything else is plural", () => {
    expect(totalMembersLabel(0)).toBe("0 total members");
    expect(totalMembersLabel(2)).toBe("2 total members");
    expect(totalMembersLabel(338)).toBe("338 total members");
  });
});
