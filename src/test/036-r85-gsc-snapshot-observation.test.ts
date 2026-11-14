import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { summarizeGscSnapshotEvidence } from "@/lib/gsc-snapshot-evidence";

const snapshot = (captured_for: string, impressions: number, clicks = 0) =>
  ({ captured_for, impressions, clicks, source: "cron" });

describe("Spec036 R85 — distinguish observed GSC traffic from historical early-zero rows", () => {
  it("selects most recent positive observed day without overwriting later legacy zeros", () => {
    const evidence = summarizeGscSnapshotEvidence([
      snapshot("2026-11-12", 0), snapshot("2026-11-11", 0),
      snapshot("2026-11-10", 49), snapshot("2026-11-09", 51),
    ]);
    expect(evidence.observed).toMatchObject({ captured_for: "2026-11-10", impressions: 49 });
    expect(evidence.latestSavedFor).toBe("2026-11-12");
    expect(evidence.newerZeroOnlyRows).toBe(2);
    expect(evidence.observationBasis).toBe("nonzero_impressions");
  });
  it("does not invent a zero-traffic GSC day when only unverified 0/0 snapshots exist", () => {
    expect(summarizeGscSnapshotEvidence([snapshot("2026-11-12", 0)])).toEqual({
      observed: null, latestSavedFor: "2026-11-12", newerZeroOnlyRows: 1,
      observationBasis: "none",
    });
    expect(summarizeGscSnapshotEvidence([]).observed).toBeNull();
  });
  it("validates chronological ordering, malformed and negative metrics", () => {
    const result = summarizeGscSnapshotEvidence([
      snapshot("not-a-date", 400),
      snapshot("2026-11-06", -12),
      snapshot("2026-11-10", 49, 0),
      snapshot("2026-11-12", 0, 0),
    ]);
    expect(result.observed?.captured_for).toBe("2026-11-10");
    expect(result.newerZeroOnlyRows).toBe(1);
  });
  it("all five staff/agent surfaces use observed truth, not newest cron zero", () => {
    for (const file of [
      "src/lib/article-agent-status.functions.ts",
      "src/lib/article-agent-home-pulse.functions.ts",
      "src/lib/mcp/tools/admin-article-agent-status.ts",
      "src/lib/mcp/tools/admin-article-editorial-overview.ts",
      "src/lib/article-agent-weekly.server.ts",
    ]) {
      const src = readFileSync(file, "utf8");
      expect(src).toContain("summarizeGscSnapshotEvidence");
      expect(src).toContain('.limit(30)');
    }
    expect(readFileSync("src/routes/admin.article-agent.tsx", "utf8"))
      .toContain("newer zero-only saved record(s) need finalization review");
  });
});
