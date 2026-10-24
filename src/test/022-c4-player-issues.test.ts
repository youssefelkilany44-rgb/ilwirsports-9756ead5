/**
 * C4 / C3-E-g — the per-player issues view is built from real rows and never invents a count.
 */
import { describe, expect, it } from "vitest";
import { buildPlayerIssues, NOT_RECORDED_CATEGORIES } from "@/lib/leagues/player-issues";

describe("season player issues: empty and honest", () => {
  it("returns an empty list, not a fabricated count, when nothing failed or was disputed", () => {
    expect(buildPlayerIssues([], [])).toEqual({ issues: [], notRecorded: NOT_RECORDED_CATEGORIES });
  });

  it("names failed joins and conduct refusals as not recorded, never as zero", () => {
    const { notRecorded } = buildPlayerIssues([], []);
    expect(notRecorded).toEqual(["failed_joins", "conduct_refusals"]);
  });
});

describe("season player issues: real rows, grouped by player, newest first", () => {
  it("keeps every failed payment and dispute with its reference and amount", () => {
    const { issues } = buildPlayerIssues(
      [{ userId: "u-b", orderId: "o-1", provider: "hitpay", amountCents: 3000, currency: "MYR", failedAt: "2030-01-01T10:00:00.000Z" }],
      [
        { userId: "u-a", matchId: "m-1", scheduledAt: "2030-01-02T10:00:00.000Z" },
        { userId: "u-a", matchId: "m-2", scheduledAt: "2030-01-05T10:00:00.000Z" },
      ],
    );
    expect(issues.map((issue) => [issue.userId, issue.kind, issue.reference])).toEqual([
      ["u-a", "dispute", "m-2"],
      ["u-a", "dispute", "m-1"],
      ["u-b", "payment_failed", "o-1"],
    ]);
    expect(issues[2]).toMatchObject({ amountCents: 3000, currency: "MYR", provider: "hitpay" });
  });

  it("keeps a dispute whose match time is unknown rather than dropping it", () => {
    const { issues } = buildPlayerIssues([], [{ userId: "u-c", matchId: "m-9", scheduledAt: null }]);
    expect(issues).toEqual([{ userId: "u-c", kind: "dispute", reference: "m-9", at: null }]);
  });
});
