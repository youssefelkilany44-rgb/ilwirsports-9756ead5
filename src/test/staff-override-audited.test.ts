import { describe, it, expect, vi } from "vitest";

/**
 * Season close — the audit contract.
 *
 * C3-E1 note, recorded because it is a REGRESSION, not a refactor: this file
 * used to assert that a STAFF OVERRIDE of the season close wrote a
 * `store_audit_log` row carrying override metadata. That behaviour lived in
 * `executeSeasonCloseWorkflow`, which was deleted when the close engines were
 * consolidated. `overrideDisputes` now appears nowhere in `src/` outside tests,
 * so the staff override — and its audit trail — no longer exists.
 *
 * Re-adding it is a C3-E decision (the owner asked for staff control of
 * leagues), not a C3-E1 one. What is pinned here instead is the audit contract
 * that DOES exist: an automatic close writes exactly one row, attributed to the
 * system actor, so the close is never silent.
 *
 * The original assertions are preserved in spirit — an audit row exists, it
 * names the season, and it is not attributed to a human.
 */

const h = vi.hoisted(() => ({
  audits: [] as Array<Record<string, unknown>>,
}));

vi.mock("@/lib/season-close-readiness.functions", () => ({
  computeSeasonCloseReadiness: async () => ({
    hasMatches: true,
    endDatePassed: true,
    unplayedFixtures: 0,
    flexUnplayed: 0,
    flexDisputed: 0,
    disputedSheets: [],
    playedWithoutConfirmedSheet: 0,
    unpaidTeams: 0,
  }),
}));
vi.mock("@/lib/leagues.functions", () => ({
  runLeagueSeasonClose: async () => ({
    tournamentId: "tourn-1",
    seeded: 8,
    alreadyClosed: false,
    noQualifiers: false,
  }),
}));
vi.mock("@/lib/flex-leagues.functions", () => ({
  runFlexSeasonClose: async () => ({ tournamentId: null, seeded: 0, alreadyClosed: false }),
}));
vi.mock("@/lib/admin-audit.server", () => ({
  recordAdminAudit: async (row: Record<string, unknown>) => {
    h.audits.push(row);
  },
}));
vi.mock("@/lib/notify.server", () => ({ notifyUsers: async () => ({ ok: true, delivered: 1 }) }));
vi.mock("@/lib/notify-admins.server", () => ({ notifyAdmins: async () => ({ delivered: 1 }) }));
vi.mock("@/lib/leagues/season-close", () => ({
  enqueueSeasonCloseNotification: async () => ({ status: "sent", notificationId: "n1" }),
}));

const { autoCloseSeasonIfReady, AUTO_CLOSE_ACTOR_ID } = await import(
  "@/lib/leagues/season-auto-close.server"
);

describe("staff override audit logging", () => {
  it("records exactly one audit row for an automatic close, under the system actor", async () => {
    h.audits = [];

    await autoCloseSeasonIfReady(
      {} as never,
      {
        id: "s-3",
        name: "Season",
        league_id: "lg1",
        status: "active",
        ends_at: "2026-10-01T00:00:00.000Z",
        leagues: { name: "KL", format: "team", organizer_id: "org-1" },
      } as never,
      new Date("2026-10-24T03:00:00Z"),
    );

    expect(h.audits).toHaveLength(1);
    const row = h.audits[0];
    expect(row).toMatchObject({
      action: "season_auto_close",
      resourceType: "league_season",
      resourceId: "s-3",
    });
    // Attributed to the nil actor, flagged as a system action — never to a human
    // who was not there at 03:00.
    expect(row.actorId).toBe(AUTO_CLOSE_ACTOR_ID);
    expect((row.metadata as Record<string, unknown>).system).toBe(true);
  });
});
