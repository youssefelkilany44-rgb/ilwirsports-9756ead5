import { describe, it, expect } from "vitest";
import { isXpReason, NON_XP_REASONS } from "@/lib/scoring/xp-reasons";
import { honoursForResult } from "@/lib/scoring/honours";

describe("4-score taxonomy separation", () => {
  it("proves engagement XP reasons are disjoint from flex_honours", () => {
    const xpReasons = ["session_attended", "session_mvp", "prayer_streak", "weekly_momentum"];
    for (const r of xpReasons) {
      expect(isXpReason(r)).toBe(true);
      expect(NON_XP_REASONS as readonly string[]).not.toContain(r);
    }
  });

  it("proves flex honours deltas are strictly competition honours", () => {
    const winDeltas = honoursForResult({ outcome: "win", gamesWon: 6 });
    for (const d of winDeltas) {
      expect(["flex_match_win", "flex_match_stb_loss", "flex_game_bonus", "correction_reversal"]).toContain(d.reason);
    }
  });
});
