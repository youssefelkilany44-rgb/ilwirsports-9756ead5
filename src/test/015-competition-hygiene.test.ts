/**
 * Spec 015 T074 / FR-H04+FR-H05 — pending-payment hygiene + list hygiene.
 *
 * - The sweep itself (expire_stale_pending_registrations, >60 min, 15-min
 *   cron) shipped in T062 and stays pinned here; T074 adds the resume link
 *   BEFORE expiry on both register surfaces.
 * - Tournament list shows open/live only, soonest kick-off first.
 * - The test-data archive previews, withdraws without deletes, skips played
 *   history, and audits — admin only.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  PENDING_PAYMENT_WINDOW_MS,
  PendingEntryResume,
} from "@/components/competition/PendingEntryResume";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const LEAGUES = read("src/lib/leagues.functions.ts");
const TREGS = read("src/lib/tournament-registrations.functions.ts");
const LEAGUE_REG = read("src/routes/leagues.$leagueId.register.$seasonId.tsx");
const TOURN_REG = read("src/routes/tournaments.$tournamentId_.register.tsx");
const TOURN_INDEX = read("src/routes/tournaments.index.tsx");
const ADMIN_LEAGUES = read("src/lib/admin-leagues.functions.ts");
const ADMIN_INDEX = read("src/routes/admin.leagues.index.tsx");
const CRON_MIGRATION = read("supabase/migrations/20261003106000_competition_ops.sql");

function bodyOf(source: string, startMarker: string, endMarker: string): string {
  const start = source.indexOf(startMarker);
  const end = source.indexOf(endMarker, start + startMarker.length);
  expect(start, `missing ${startMarker}`).toBeGreaterThanOrEqual(0);
  expect(end, `missing ${endMarker}`).toBeGreaterThan(start);
  return source.slice(start, end);
}

describe("T074 sweep contract (T062, pinned) + resume window", () => {
  it("expires pending_payment rows past 60 minutes on a 15-minute cron", () => {
    expect(CRON_MIGRATION).toContain("expire_stale_pending_registrations");
    expect(CRON_MIGRATION).toContain("60");
    expect(CRON_MIGRATION).toContain("15 min");
  });

  it("shares one 60-minute window constant between UI and cron semantics", () => {
    expect(PENDING_PAYMENT_WINDOW_MS).toBe(60 * 60 * 1000);
    expect(typeof PendingEntryResume).toBe("function");
  });
});

describe("T074 resume links on both register surfaces", () => {
  it("league registration exposes the captain's own row for the season", () => {
    // Appended last in the module, so the body runs to EOF.
    const fn = LEAGUES.slice(LEAGUES.indexOf("export const getMyLeagueRegistration"));
    expect(fn).toContain('from("league_teams")');
    expect(fn).toContain('.eq("captain_user_id", userId)');
    expect(fn).toContain("created_at");
  });

  it("tournament registration exposes the caller's own entry", () => {
    expect(TREGS).toContain("export const getMyTournamentRegistration");
    const fn = TREGS.slice(TREGS.indexOf("export const getMyTournamentRegistration"));
    expect(fn).toContain('from("tournament_registrations")');
    expect(fn).toContain('.eq("user_id", userId)');
    expect(fn).toContain("created_at");
  });

  it("both register pages mount the resume card and retry checkout", () => {
    for (const [name, src, checkout] of [
      ["league", LEAGUE_REG, "startCheckout({ data: { team_id: pending.team_id } })"],
      ["tournament", TOURN_REG, "startCheckout({ data: { registration_id: pending.registration_id } })"],
    ] as const) {
      expect(src, name).toContain("PendingEntryResume");
      expect(src, name).toContain("pendingFn");
      expect(src, name).toContain(checkout);
      expect(src, name).toContain("window.location.href = checkout.url");
    }
  });

  it("stale and swept entries explain themselves instead of failing silently", () => {
    const src = read("src/components/competition/PendingEntryResume.tsx");
    expect(src).toContain("may already be released");
    expect(src).toContain("no longer payable");
    expect(src).toContain("data-testid=\"pending-entry-resume\"");
  });
});

describe("T074 tournament list hygiene", () => {
  it("shows open/live tournaments ordered by kick-off", () => {
    expect(TOURN_INDEX).toContain('.in("status", ["open", "live"])');
    expect(TOURN_INDEX).toContain('.order("starts_at"');
    expect(TOURN_INDEX).not.toContain('.order("created_at"');
  });
});

describe("T074 test-data archive — preview, withdraw, never delete", () => {
  const fn = ADMIN_LEAGUES.slice(ADMIN_LEAGUES.indexOf("export const archiveCompetitionTestData"));

  it("is admin-only and targets exactly the known test names", () => {
    expect(fn).toContain("assertAdmin");
    expect(fn).toContain("klklkk");
    expect(fn).toContain("klllll");
  });

  it("previews before mutating and withdraws without deletes", () => {
    expect(fn).toContain("if (!data.confirm) return { preview");
    expect(fn).toContain('status: "withdrawn"');
    expect(fn).not.toContain(".delete(");
  });

  it("skips rows tied to played fixtures and audits the run", () => {
    expect(fn).toContain("playedIds");
    expect(fn).toContain("skip: played fixtures");
    expect(fn).toContain("competition.test_data_archived");
  });

  it("is exposed on the admin leagues page with preview + confirm", () => {
    expect(ADMIN_INDEX).toContain("ArchiveTestDataSection");
    expect(ADMIN_INDEX).toContain("archiveCompetitionTestData");
    expect(ADMIN_INDEX).toContain("Preview matches");
    expect(ADMIN_INDEX).toContain("window.confirm");
  });
});
