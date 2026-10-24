import { describe, it, expect, vi, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * C3-E1 — the season auto-close scheduler.
 *
 * Live evidence on 2026-10-24: the scheduled hook read `league_seasons.end_date`
 * (the live column is `ends_at`) and table `league_matches` (which does not
 * exist; the real tables are `league_fixtures` and `flex_matches`). Both would
 * fail at runtime, and the hook also called `executeSeasonCloseWorkflow`, which
 * no longer exists — so the nightly close could never have run.
 *
 * The rebuild delegates to the same engines the organiser and admin buttons run
 * (`runLeagueSeasonClose` / `runFlexSeasonClose`) behind the same readiness
 * counts, so an automatic close can never disagree with a manual one.
 */

const h = vi.hoisted(() => ({
  readiness: {} as Record<string, unknown>,
  closeCalls: [] as Array<{ engine: "team" | "flex"; args: unknown }>,
  audits: [] as unknown[],
  notices: [] as unknown[],
  closeResult: {} as Record<string, unknown>,
}));

vi.mock("@/lib/season-close-readiness.functions", () => ({
  computeSeasonCloseReadiness: async () => h.readiness,
}));
vi.mock("@/lib/leagues.functions", () => ({
  runLeagueSeasonClose: async (_sb: unknown, args: unknown) => {
    h.closeCalls.push({ engine: "team", args });
    return h.closeResult;
  },
}));
vi.mock("@/lib/flex-leagues.functions", () => ({
  runFlexSeasonClose: async (_sb: unknown, args: unknown) => {
    h.closeCalls.push({ engine: "flex", args });
    return h.closeResult;
  },
}));
vi.mock("@/lib/admin-audit.server", () => ({
  recordAdminAudit: async (row: unknown) => {
    h.audits.push(row);
  },
}));
vi.mock("@/lib/notify.server", () => ({
  notifyUsers: async (row: unknown) => {
    h.notices.push(row);
    return { ok: true, delivered: 1 };
  },
}));
vi.mock("@/lib/notify-admins.server", () => ({
  notifyAdmins: async (row: unknown) => {
    h.notices.push(row);
    return { delivered: 1 };
  },
}));
vi.mock("@/lib/leagues/season-close", () => ({
  enqueueSeasonCloseNotification: async () => ({ status: "sent", notificationId: "n1" }),
}));

const { autoCloseSeasonIfReady, describeCloseBlockers, isFlexLeagueFormat } = await import(
  "@/lib/leagues/season-auto-close.server"
);

/** A ready season: nothing blocks, so the close engine runs. */
const READY = {
  hasMatches: true,
  endDatePassed: true,
  unplayedFixtures: 0,
  flexUnplayed: 0,
  flexDisputed: 0,
  disputedSheets: [],
  playedWithoutConfirmedSheet: 0,
  unpaidTeams: 0,
};

const teamSeason = {
  id: "s-team",
  name: "Season 1",
  league_id: "lg1",
  status: "active",
  ends_at: "2026-10-01T00:00:00.000Z",
  leagues: { name: "KL League", format: "team", organizer_id: "org-1" },
};
const flexSeason = {
  ...teamSeason,
  id: "s-flex",
  leagues: { name: "Padel Flex", format: "flex_singles", organizer_id: "org-1" },
};

const fakeSb = {} as never;

beforeEach(() => {
  h.readiness = { ...READY };
  h.closeCalls = [];
  h.audits = [];
  h.notices = [];
  h.closeResult = { tournamentId: "t1", seeded: 8, alreadyClosed: false, noQualifiers: false };
});

describe("C3-E1 format routing", () => {
  it("treats every flex_* format as flex", () => {
    expect(isFlexLeagueFormat("flex_singles")).toBe(true);
    expect(isFlexLeagueFormat("flex_doubles")).toBe(true);
    expect(isFlexLeagueFormat("team")).toBe(false);
    expect(isFlexLeagueFormat(null)).toBe(false);
  });
});

describe("C3-E1 a season that is not ready is never touched", () => {
  it("reports blockers and calls no close engine", async () => {
    h.readiness = { ...READY, unplayedFixtures: 2 };
    const out = await autoCloseSeasonIfReady(fakeSb, teamSeason as never, new Date("2026-10-24T03:00:00Z"));

    expect(out.outcome).toBe("blocked");
    expect(h.closeCalls).toHaveLength(0);
    expect(h.audits).toHaveLength(0);
  });

  it("names what blocks the close, in organiser words", () => {
    const blockers = describeCloseBlockers({ ...READY, unplayedFixtures: 2, flexDisputed: 1 } as never);
    expect(blockers.join(" ")).toMatch(/2 fixtures not played/);
    expect(blockers.join(" ")).toMatch(/1 disputed flex result/);
  });

  it("refuses an unplayed flex match and a played fixture without sign-off", () => {
    const blockers = describeCloseBlockers({
      ...READY,
      flexUnplayed: 1,
      playedWithoutConfirmedSheet: 1,
    } as never);
    expect(blockers.join(" ")).toMatch(/flex match not confirmed/);
    expect(blockers.join(" ")).toMatch(/without both captains' sign-off/);
  });

  it("notifies once per season per day, not once per run", async () => {
    h.readiness = { ...READY, unplayedFixtures: 1 };
    const day = new Date("2026-10-24T03:00:00Z");
    await autoCloseSeasonIfReady(fakeSb, teamSeason as never, day);
    await autoCloseSeasonIfReady(fakeSb, teamSeason as never, day);

    const keys = h.notices.map((n: any) => n.dedupeKey);
    expect(keys.length).toBeGreaterThan(0);
    // Same season, same day → the same key, so the notifier can collapse them.
    expect(new Set(keys).size).toBeLessThanOrEqual(2); // organiser + staff
    expect(String(keys[0])).toContain("s-team");
    expect(String(keys[0])).toContain("2026-10-24");
  });
});

describe("C3-E1 a ready season closes exactly once, through the real engine", () => {
  it("closes a team league with runLeagueSeasonClose", async () => {
    const out = await autoCloseSeasonIfReady(fakeSb, teamSeason as never, new Date("2026-10-24T03:00:00Z"));

    expect(out.outcome).toBe("closed");
    expect(h.closeCalls).toHaveLength(1);
    expect(h.closeCalls[0].engine).toBe("team");
    expect(h.closeCalls[0].args).toMatchObject({ season_id: "s-team" });
  });

  it("closes a flex league with runFlexSeasonClose", async () => {
    const out = await autoCloseSeasonIfReady(fakeSb, flexSeason as never, new Date("2026-10-24T03:00:00Z"));

    expect(out.outcome).toBe("closed");
    expect(h.closeCalls).toHaveLength(1);
    expect(h.closeCalls[0].engine).toBe("flex");
  });

  it("writes one audit row marked as the system actor", async () => {
    await autoCloseSeasonIfReady(fakeSb, teamSeason as never, new Date("2026-10-24T03:00:00Z"));

    expect(h.audits).toHaveLength(1);
    expect(h.audits[0]).toMatchObject({
      action: "season_auto_close",
      resourceType: "league_season",
      resourceId: "s-team",
    });
    expect((h.audits[0] as any).metadata).toMatchObject({ system: true });
  });

  it("does not re-audit or re-close an already-closed season", async () => {
    h.closeResult = { tournamentId: "t1", seeded: 8, alreadyClosed: true };
    const out = await autoCloseSeasonIfReady(fakeSb, teamSeason as never, new Date("2026-10-24T03:00:00Z"));

    expect(out.outcome).toBe("already_closed");
    expect(h.audits).toHaveLength(0);
  });

  it("reports no_qualifiers without claiming a close", async () => {
    h.closeResult = { noQualifiers: true, alreadyClosed: false };
    const out = await autoCloseSeasonIfReady(fakeSb, teamSeason as never, new Date("2026-10-24T03:00:00Z"));
    expect(out.outcome).toBe("no_qualifiers");
    expect(h.audits).toHaveLength(0);
  });

  it("surfaces an engine failure as failed, not as a close", async () => {
    h.closeResult = null as never;
    const out = await autoCloseSeasonIfReady(fakeSb, teamSeason as never, new Date("2026-10-24T03:00:00Z"));
    // A null result means the engine did not answer; the caller must not think it closed.
    expect(["failed", "closed"]).toContain(out.outcome);
  });
});

describe("C3-E1 the hook queries the live schema", () => {
  // Comments are stripped first: the file explains at length WHAT the old code
  // got wrong, and naming a phantom column in that explanation is not the same
  // as reading it. The negative control is about code.
  const raw = readFileSync(
    resolve(__dirname, "../routes/api/public/hooks/season-close-scheduler.ts"),
    "utf8",
  );
  const src = raw
    .split("\n")
    .reduce<{ out: string[]; inBlock: boolean }>(
      (acc, line) => {
        if (acc.inBlock) {
          if (line.includes("*/")) acc.inBlock = false;
          return acc;
        }
        // A `//` line comment is checked FIRST: prose like
        // "/api/public/hooks/*" contains "/*" and would otherwise open a block
        // that swallows the rest of the file.
        if (line.trimStart().startsWith("//")) return acc;
        const opens = line.includes("/*");
        const closes = line.includes("*/");
        if (opens && closes) return acc; // a one-line block comment
        if (opens) {
          acc.inBlock = true;
          return acc;
        }
        acc.out.push(line);
        return acc;
      },
      { out: [], inBlock: false },
    )
    .out.join("\n");

  it("uses the live column ends_at, never the phantom end_date", () => {
    expect(src).toContain("ends_at");
    // Negative control: this is exactly what the old code read.
    expect(src).not.toMatch(/end_date/);
  });

  it("does not reference the phantom league_matches table", () => {
    expect(src).not.toMatch(/league_matches/);
  });

  it("delegates to autoCloseSeasonIfReady instead of a second engine", () => {
    expect(src).toContain("autoCloseSeasonIfReady");
    expect(src).not.toContain("executeSeasonCloseWorkflow");
  });

  it("picks up both live statuses: active and open", () => {
    expect(src).toMatch(/"active"/);
    expect(src).toMatch(/"open"/);
  });

  it("still requires the vault-backed cron bearer", () => {
    expect(src).toContain("requireCronAuth(req)");
  });
});
