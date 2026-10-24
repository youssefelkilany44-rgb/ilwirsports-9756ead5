import { describe, it, expect, vi } from "vitest";

/**
 * Season close idempotency.
 *
 * Repointed for C3-E1: the close now runs through `autoCloseSeasonIfReady`,
 * which delegates to `runLeagueSeasonClose`. The behaviour under test is
 * unchanged — a season that is already closed reports the existing playoff and
 * writes no second audit row.
 */

const h = vi.hoisted(() => ({
  readiness: {} as Record<string, unknown>,
  audits: 0,
  closeResult: {} as Record<string, unknown>,
}));

vi.mock("@/lib/season-close-readiness.functions", () => ({
  computeSeasonCloseReadiness: async () => h.readiness,
}));
vi.mock("@/lib/leagues.functions", () => ({
  runLeagueSeasonClose: async () => h.closeResult,
}));
vi.mock("@/lib/flex-leagues.functions", () => ({
  runFlexSeasonClose: async () => h.closeResult,
}));
vi.mock("@/lib/admin-audit.server", () => ({
  recordAdminAudit: async () => {
    h.audits += 1;
  },
}));
vi.mock("@/lib/notify.server", () => ({ notifyUsers: async () => ({ ok: true, delivered: 1 }) }));
vi.mock("@/lib/notify-admins.server", () => ({ notifyAdmins: async () => ({ delivered: 1 }) }));
vi.mock("@/lib/leagues/season-close", () => ({
  enqueueSeasonCloseNotification: async () => ({ status: "sent", notificationId: "n1" }),
}));

const { autoCloseSeasonIfReady } = await import("@/lib/leagues/season-auto-close.server");

describe("season close idempotency", () => {
  it("returns already_closed with the existing playoff and writes no audit", async () => {
    h.readiness = {
      hasMatches: true,
      endDatePassed: true,
      unplayedFixtures: 0,
      flexUnplayed: 0,
      flexDisputed: 0,
      disputedSheets: [],
      playedWithoutConfirmedSheet: 0,
      unpaidTeams: 0,
    };
    h.audits = 0;
    h.closeResult = {
      tournamentId: "tourn-playoff-1",
      seeded: 8,
      alreadyClosed: true,
      noQualifiers: false,
    };

    const out = await autoCloseSeasonIfReady(
      {} as never,
      {
        id: "s-1",
        name: "Season",
        league_id: "lg1",
        status: "active",
        ends_at: "2026-10-01T00:00:00.000Z",
        leagues: { name: "KL", format: "team", organizer_id: "org-1" },
      } as never,
      new Date("2026-10-24T03:00:00Z"),
    );

    expect(out.outcome).toBe("already_closed");
    expect(out.outcome === "already_closed" && out.tournamentId).toBe("tourn-playoff-1");
    expect(h.audits).toBe(0);
  });
});
