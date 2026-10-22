/**
 * 022 / lane LG / T034 — FR-044: the organizer's team dispute resolution is
 * reachable in the console and audited.
 *
 * A captain objects to a match sheet; the sheet goes to `disputed`; the
 * organizer gets a bell. And then nothing — `reopenMatchSheet` existed as a
 * server function but the console never selected `sheet_status`, so a disputed
 * sheet was invisible in the fixtures list and there was no button anywhere that
 * called it. A dispute with no resolution path is a season that cannot finish.
 *
 * Three things are proven here:
 *  1. the console reads `sheet_status`, so a dispute is visible;
 *  2. the console offers the organizer the reopen action, wired to the ONE
 *     `reopenMatchSheet`;
 *  3. that server function writes an audit row — the resolution changes
 *     standings, so it must be on record.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

const CONSOLE = "src/routes/leagues.$leagueId.console.tsx";
const SHEETS = "src/lib/league-sheet-confirm.functions.ts";

const consoleSrc = readFileSync(join(root, CONSOLE), "utf8");
const sheets = readFileSync(join(root, SHEETS), "utf8");

function bodyOf(source: string, start: string, end: string): string {
  const from = source.indexOf(start);
  if (from < 0) return "";
  const to = source.indexOf(end, from + start.length);
  return source.slice(from, to < 0 ? source.length : to);
}

const REOPEN_BODY = bodyOf(
  sheets,
  "export const reopenMatchSheet",
  "// ─── Captains: sign, or object",
);

describe("the console can see a disputed sheet", () => {
  it("selects sheet_status on the fixtures list", () => {
    const at = consoleSrc.indexOf('from("league_fixtures")');
    // The chain is `.from(...).select(...)`, so the column list follows the
    // table. Bounded so a sheet_status read from some other query cannot
    // satisfy this assertion.
    const query = consoleSrc.slice(at, at + 900);
    expect(query).toContain(".select(");
    expect(query).toContain("sheet_status");
  });

  it("shows a disputed state to the organizer rather than a plain fixture row", () => {
    expect(consoleSrc).toContain('"disputed"');
    expect(consoleSrc).toMatch(/sheet_status/);
  });
});

describe("the console offers the organizer the resolution", () => {
  it("imports reopenMatchSheet from the sheet module", () => {
    expect(consoleSrc).toContain("reopenMatchSheet");
    expect(consoleSrc).toMatch(
      /reopenMatchSheet[^;]*from "@\/lib\/league-sheet-confirm\.functions"/,
    );
  });

  it("mounts it as a server function and calls it with the fixture id", () => {
    expect(consoleSrc).toContain("useServerFn(reopenMatchSheet)");
    expect(consoleSrc).toMatch(/reopenFn\(\{\s*data:\s*\{\s*fixture_id:/);
  });

  it("gates the button on the disputed status, not on every fixture", () => {
    // A reopen button on a confirmed sheet would let an organizer silently
    // rewrite a result both captains already signed.
    expect(consoleSrc).toMatch(/sheet_status === "disputed"[\s\S]{0,400}reopen|reopen[\s\S]{0,400}sheet_status === "disputed"/);
  });
});

describe("the resolution is audited", () => {
  it("writes an admin_audit_log row naming the fixture and the actor", () => {
    expect(REOPEN_BODY).toContain("writeAdminAudit");
    expect(REOPEN_BODY).toContain("league.sheet_reopened");
    expect(REOPEN_BODY).toContain('targetTable: "league_fixtures"');
    expect(REOPEN_BODY).toContain("actorUserId: userId");
    expect(REOPEN_BODY).toContain("targetId: data.fixture_id");
  });

  it("is organizer-gated before it writes — a captain cannot reopen their own sheet", () => {
    expect(REOPEN_BODY).toContain("assertOrganizer");
    const gate = REOPEN_BODY.indexOf("assertOrganizer");
    const write = REOPEN_BODY.indexOf(".update(");
    expect(write).toBeGreaterThan(gate);
  });

  it("clears both signatures, so the reopen really does reopen", () => {
    expect(REOPEN_BODY).toContain('sheet_status: "draft"');
    expect(REOPEN_BODY).toContain("home_sheet_confirmed_at: null");
    expect(REOPEN_BODY).toContain("away_sheet_confirmed_at: null");
  });
});
