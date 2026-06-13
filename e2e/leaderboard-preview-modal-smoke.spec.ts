/**
 * Smoke: leaderboard player preview modal renders identity strip + radar.
 *
 * Validates the preview-modal source ships the IdentityStatsStrip + the
 * QuickSheetRadarMini under the leaderboard route's component graph. A full
 * authenticated click would require seeded data; this smoke guards the
 * regression vector where a refactor accidentally drops the radar / strip
 * from the leaderboard player preview.
 */
import { test, expect, request } from "@playwright/test";

test("leaderboard preview modal source includes radar + identity strip", async ({ baseURL }) => {
  const ctx = await request.newContext({ baseURL });
  const res = await ctx.get("/src/components/identity/PlayerQuickSheet.tsx");
  expect(res.ok(), "PlayerQuickSheet source must be reachable").toBe(true);
  const body = await res.text();
  expect(body).toContain("IdentityStatsStrip");
  expect(body).toContain("QuickSheetRadarMini");
});
