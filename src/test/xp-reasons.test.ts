import { describe, it, expect, vi } from "vitest";
import { NON_XP_REASONS, isXpReason, excludeNonXpReasons } from "@/lib/scoring/xp-reasons";

describe("xp-reasons taxonomy (Contract C1)", () => {
  it("defines NON_XP_REASONS containing flex_honours", () => {
    expect(NON_XP_REASONS).toContain("flex_honours");
  });

  it("isXpReason returns false for flex_honours", () => {
    expect(isXpReason("flex_honours")).toBe(false);
  });

  it("isXpReason returns true for standard XP events", () => {
    expect(isXpReason("session_attended")).toBe(true);
    expect(isXpReason("session_mvp")).toBe(true);
    expect(isXpReason("streak_bonus")).toBe(true);
    expect(isXpReason("unknown_future_event")).toBe(true);
  });

  it("excludeNonXpReasons applies .not filter to PostgREST query", () => {
    const mockQuery = {
      not: vi.fn().mockReturnThis(),
    };
    const res = excludeNonXpReasons(mockQuery as any);
    expect(mockQuery.not).toHaveBeenCalledWith("reason", "in", "(flex_honours)");
    expect(res).toBe(mockQuery);
  });
});
