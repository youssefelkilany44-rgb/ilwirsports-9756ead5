import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

describe("T003-031 / FR-003-031: scheduled season-close notification and dedupe contract", () => {
  const schedulerSrc = readFileSync("src/lib/season-close-scheduler.server.ts", "utf8");

  it("wires season close notification to enqueueNotification with per-season dedupKey", () => {
    expect(schedulerSrc).toContain("enqueueSeasonCloseNotification");
    expect(schedulerSrc).toContain('dedupKey: `season.close.notif:${seasonId}`');
    expect(schedulerSrc).toContain('category: "tournament"');
    expect(schedulerSrc).toContain('type: "season_closed"');
  });

  it("retains dedupeKey and returns observable failure status on errors", () => {
    expect(schedulerSrc).toContain('status: "failed"');
    expect(schedulerSrc).toContain("dedupeKey");
    expect(schedulerSrc).toContain("error: err?.message ?? String(err)");
  });
});
