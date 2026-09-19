import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

describe("T003-031 / FR-003-031: scheduled season-close notification and dedupe contract", () => {
  // 2026-09-19: src/lib/season-close-scheduler.server.ts was deliberately
  // removed (commit 75bc3d9ce "remove dead feature islands") and its organizer
  // notification went with it while the spec task stayed checked. The wiring
  // was restored as enqueueSeasonCloseNotification in
  // src/lib/leagues/season-close.ts; this contract was repointed there rather
  // than deleted.
  const seasonCloseSrc = readFileSync("src/lib/leagues/season-close.ts", "utf8");

  it("wires season close notification to enqueueNotification with per-season dedupKey", () => {
    expect(seasonCloseSrc).toContain("enqueueSeasonCloseNotification");
    expect(seasonCloseSrc).toContain("dedupKey: `season.close.notif:${seasonId}`");
    expect(seasonCloseSrc).toContain('category: "tournament"');
    expect(seasonCloseSrc).toContain('type: "season_closed"');
  });

  it("retains dedupeKey and returns observable failure status on errors", () => {
    expect(seasonCloseSrc).toContain('status: "failed"');
    expect(seasonCloseSrc).toContain("dedupKey");
    expect(seasonCloseSrc).toContain("err instanceof Error ? err.message : String(err)");
  });
});
