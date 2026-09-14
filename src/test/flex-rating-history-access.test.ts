import { describe, expect, it } from "vitest";
import {
  flexProfileQueryKey,
  formatBoundedMatchCount,
  resolveFlexRatingAccess,
} from "@/lib/flex-rating-history";

const authenticated = {
  hasViewer: true,
  isResolved: false,
  isError: false,
  isLoading: true,
  isReady: false,
  tier: null,
} as const;

describe("Flex rating history membership transitions", () => {
  it("keeps an unresolved authenticated membership out of both Free and premium history", () => {
    expect(resolveFlexRatingAccess(authenticated)).toEqual({
      state: "unknown",
      canViewHistory: false,
      showUnavailable: true,
    });
  });

  it.each(["free", "plus"] as const)("loads only the bounded count for %s", (tier) => {
    expect(
      resolveFlexRatingAccess({
        ...authenticated,
        isResolved: true,
        isLoading: false,
        isReady: true,
        tier,
      }),
    ).toEqual({ state: tier, canViewHistory: false, showUnavailable: false });
  });

  it.each(["pro", "elite"] as const)("enables full history after %s resolves", (tier) => {
    expect(
      resolveFlexRatingAccess({
        ...authenticated,
        isResolved: true,
        isLoading: false,
        isReady: true,
        tier,
      }),
    ).toEqual({ state: tier, canViewHistory: true, showUnavailable: false });
  });

  it("uses a distinct query key for every membership transition", () => {
    expect(flexProfileQueryKey("u", "unknown")).not.toEqual(flexProfileQueryKey("u", "free"));
    expect(flexProfileQueryKey("u", "free")).not.toEqual(flexProfileQueryKey("u", "pro"));
  });

  it("formats the bounded teaser count without inventing an exact total", () => {
    expect(formatBoundedMatchCount(7, false)).toBe("7");
    expect(formatBoundedMatchCount(200, true)).toBe("200+");
  });
});
