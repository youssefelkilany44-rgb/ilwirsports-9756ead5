import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { sportRowMatches, normalizeSportQuery } from "@/lib/sport-match";

/**
 * Wave 3 — connector query-shape verdicts, pinned as tests.
 *
 * LIVE evidence 2026-09-08 (anon publishable key, read-only, counts only):
 * - GET /clubs?select=id                          → 200, 0 rows
 * - GET /clubs?select=id,name,slug,city,primary_sport_id,member_count
 *                                                   → 400, code 42703
 *     "column clubs.primary_sport_id does not exist"
 * - GET /sports?select=id                         → 200, 0 rows
 * - GET /sessions?select=id                       → 200, 24 rows
 * - GET /sessions?select=id,sport_id,sports(name,slug)
 *   → 200, 5 rows, every sport_id set, every sports embed null
 * - public sessions with start_at >= now          → 0 (latest row 2026-09-03)
 */
const FIND_CLUBS = readFileSync(join(process.cwd(), "src", "lib", "mcp", "tools", "find-clubs.ts"), "utf8");
const FIND_SESSIONS = readFileSync(join(process.cwd(), "src", "lib", "mcp", "tools", "find-sessions.ts"), "utf8");

describe("find_clubs query shape — clubs_read_failed was a bad column, not empty data", () => {
  it("never selects primary_sport_id (42703 on every call)", () => {
    // NOTE: the source documents the old defect in a comment, so match the
    // actual select projections, not the prose.
    const projections = FIND_CLUBS.match(/\.select\("([^"]+)"\)/g) ?? [];
    expect(projections.length).toBeGreaterThan(0);
    for (const p of projections) expect(p).not.toContain("primary_sport_id");
  });

  it("selects the real sport_id column", () => {
    expect(FIND_CLUBS).toContain("sport_id");
  });

  it("scopes the connector to listed, non-suspended clubs", () => {
    expect(FIND_CLUBS).toContain('.eq("is_public", true)');
    expect(FIND_CLUBS).toContain('.eq("suspended", false)');
  });

  it("resolves sport server-side instead of name-guessing after the fact", () => {
    expect(FIND_CLUBS).toContain("resolveClubSportId");
    expect(FIND_CLUBS).toContain('.eq("sport_id"');
  });

  it("returns an honest empty when the sport genuinely does not exist", () => {
    expect(FIND_CLUBS).toContain("jsonResult({ clubs: [] })");
  });

  it("fails closed on auth, like every other connector", () => {
    expect(FIND_CLUBS).toContain("unauthenticated");
  });
});

describe("find_sessions query shape — zero was stale data + null embed, not a broken predicate", () => {
  it("keeps the upcoming/public/not-cancelled discovery contract", () => {
    expect(FIND_SESSIONS).toContain('.gte("start_at"');
    expect(FIND_SESSIONS).toContain('.eq("visibility", "public")');
    expect(FIND_SESSIONS).toContain('.neq("status", "cancelled")');
  });

  it("filters sport server-side on sport_id, never on the nullable embed", () => {
    expect(FIND_SESSIONS).toContain("resolveSessionSportId");
    expect(FIND_SESSIONS).toContain('.eq("sport_id"');
  });

  it("keeps the sports embed for display only", () => {
    expect(FIND_SESSIONS).toContain("sports(name,slug)");
  });

  it("returns an honest empty when the sport genuinely does not exist", () => {
    expect(FIND_SESSIONS).toContain("jsonResult({ sessions: [], count: 0 })");
  });

  it("fails closed on auth", () => {
    expect(FIND_SESSIONS).toContain("unauthenticated");
  });
});

describe("sportRowMatches — the one rule both connectors enforce", () => {
  it("matches an exact slug", () => {
    expect(sportRowMatches({ slug: "futsal", name: "Futsal" }, "futsal")).toBe(true);
    expect(sportRowMatches({ slug: "Futsal", name: "Futsal" }, "FUTSAL")).toBe(true);
  });

  it("matches a name substring, case-insensitive", () => {
    expect(sportRowMatches({ slug: "football", name: "Flag Football" }, "football")).toBe(true);
  });

  it("a null embed never matches — a missing lookup must not pass a filter", () => {
    expect(sportRowMatches(null, "futsal")).toBe(false);
    expect(sportRowMatches(undefined, "futsal")).toBe(false);
  });

  it("a blank query never matches — blank is not everybody", () => {
    expect(sportRowMatches({ slug: "futsal", name: "Futsal" }, "  ")).toBe(false);
  });

  it("normalizes whitespace and case", () => {
    expect(normalizeSportQuery("  FutSal ")).toBe("futsal");
  });
});
