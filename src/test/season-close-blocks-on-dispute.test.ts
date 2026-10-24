import { describe, it, expect, vi } from "vitest";

/**
 * Season close dispute blocking.
 *
 * Repointed for C3-E1. This used to drive `executeSeasonCloseWorkflow`, which
 * has been removed; the close decision now lives in `autoCloseSeasonIfReady`
 * behind the shared readiness counts. The behaviour under test is unchanged:
 * an unresolved dispute blocks the close, and nothing is touched.
 */

const h = vi.hoisted(() => ({ readiness: {} as Record<string, unknown>, closes: 0 }));

vi.mock("@/lib/season-close-readiness.functions", () => ({
  computeSeasonCloseReadiness: async () => h.readiness,
}));
vi.mock("@/lib/leagues.functions", () => ({
  runLeagueSeasonClose: async () => {
    h.closes += 1;
    return { tournamentId: "t1", seeded: 0, alreadyClosed: false, noQualifiers: false };
  },
}));
vi.mock("@/lib/flex-leagues.functions", () => ({
  runFlexSeasonClose: async () => {
    h.closes += 1;
    return { tournamentId: "t1", seeded: 0, alreadyClosed: false, noQualifiers: false };
  },
}));
vi.mock("@/lib/admin-audit.server", () => ({ recordAdminAudit: async () => {} }));
vi.mock("@/lib/notify.server", () => ({ notifyUsers: async () => ({ ok: true, delivered: 1 }) }));
vi.mock("@/lib/notify-admins.server", () => ({ notifyAdmins: async () => ({ delivered: 1 }) }));
vi.mock("@/lib/leagues/season-close", () => ({
  enqueueSeasonCloseNotification: async () => ({ status: "sent", notificationId: "n1" }),
}));

const { autoCloseSeasonIfReady } = await import("@/lib/leagues/season-auto-close.server");

const READY = {
  hasMatches: true,
  endDatePassed: true,
  unplayedFixtures: 0,
  flexUnplayed: 0,
  flexDisputed: 0,
  disputedSheets: [] as string[],
  playedWithoutConfirmedSheet: 0,
  unpaidTeams: 0,
};

const season = {
  id: "s-2",
  name: "Season",
  league_id: "lg1",
  status: "active",
  ends_at: "2026-10-01T00:00:00.000Z",
  leagues: { name: "KL League", format: "team", organizer_id: "org-1" },
};

describe("season close dispute blocking", () => {
  it("halts the close when an unresolved fixture dispute exists", async () => {
    h.readiness = { ...READY, disputedSheets: ["f-2"] };
    h.closes = 0;

    const out = await autoCloseSeasonIfReady({} as never, season as never, new Date("2026-10-24T03:00:00Z"));

    expect(out.outcome).toBe("blocked");
    expect(out.outcome === "blocked" && out.blockers.join(" ")).toMatch(/dispute/i);
    expect(h.closes).toBe(0);
  });
});
