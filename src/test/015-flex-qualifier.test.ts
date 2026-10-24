/**
 * Spec 015 T072 / FR-H01 — season-end qualifier.
 *
 * - Tie-break order is unit-tested directly: points, then rating, then wins,
 *   then earliest join.
 * - closeFlexSeason reads qualifier_rules (default top 8), keeps the
 *   existing-finals idempotency, notifies qualifiers through the notify
 *   pipeline, and takes the honest zero-qualifier path (no tournament, season
 *   stays open, organizer told) instead of an empty Finals.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { compareFlexQualifier, flexQualifierRank } from "@/lib/flex-leagues.functions";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const SERVER = read("src/lib/flex-leagues.functions.ts");

function bodyOf(source: string, startMarker: string, endMarker: string): string {
  const start = source.indexOf(startMarker);
  const end = source.indexOf(endMarker, start + startMarker.length);
  expect(start, `missing ${startMarker}`).toBeGreaterThanOrEqual(0);
  expect(end, `missing ${endMarker}`).toBeGreaterThan(start);
  return source.slice(start, end);
}

const rank = (
  points: number,
  rating = 1500,
  won = 0,
  joinedAt = "2026-01-01T00:00:00Z",
) => flexQualifierRank({ league_points: points, won }, { rating, joined_at: joinedAt });

describe("T072 tie-break — points, rating, wins, earliest join", () => {
  it("orders by points first", () => {
    expect(compareFlexQualifier(rank(10), rank(9))).toBeLessThan(0);
    expect(compareFlexQualifier(rank(9), rank(10))).toBeGreaterThan(0);
  });

  it("breaks point ties by rating", () => {
    expect(compareFlexQualifier(rank(9, 1600), rank(9, 1500))).toBeLessThan(0);
  });

  it("breaks rating ties by wins", () => {
    const a = flexQualifierRank({ league_points: 9, won: 4 }, { rating: 1500, joined_at: "2026-01-01T00:00:00Z" });
    const b = flexQualifierRank({ league_points: 9, won: 3 }, { rating: 1500, joined_at: "2026-01-01T00:00:00Z" });
    expect(compareFlexQualifier(a, b)).toBeLessThan(0);
  });

  it("breaks full ties by earliest join, and missing join dates sort last", () => {
    const early = rank(9, 1500, 3, "2026-01-01T00:00:00Z");
    const late = rank(9, 1500, 3, "2026-02-01T00:00:00Z");
    expect(compareFlexQualifier(early, late)).toBeLessThan(0);
    const unknown = flexQualifierRank({ league_points: 9, won: 3 }, null);
    expect(compareFlexQualifier(early, unknown)).toBeLessThan(0);
  });

  it("seeds a stable top-N order per division", () => {
    const rows = [
      { user_id: "c", league_points: 9, won: 2 },
      { user_id: "a", league_points: 12, won: 1 },
      { user_id: "b", league_points: 9, won: 5 },
    ];
    const players = new Map([
      ["a", { rating: 1500, joined_at: "2026-01-01T00:00:00Z" }],
      ["b", { rating: 1500, joined_at: "2026-01-01T00:00:00Z" }],
      ["c", { rating: 1700, joined_at: "2026-01-01T00:00:00Z" }],
    ]);
    const ordered = [...rows]
      .sort((x, y) =>
        compareFlexQualifier(
          flexQualifierRank(x, players.get(x.user_id)),
          flexQualifierRank(y, players.get(y.user_id)),
        ),
      )
      .map((r) => r.user_id);
    // a leads on points; c outranks b on rating despite fewer wins.
    expect(ordered).toEqual(["a", "c", "b"]);
  });
});

describe("T072 closeFlexSeason — rules, idempotency, zero path, notify", () => {
  const fn = bodyOf(SERVER, "export const closeFlexSeason", "export const getMyCompeteSnapshot");

  it("sizes the playoff from the season's qualifier rule (top-8 default), through the shared reader", () => {
    // C3-E re-pin: the rule is read by readSeasonPlayoffTopN (default 8, throws on a read error).
    // The caller can no longer pass a size, so the old top_n_per_division override is gone.
    expect(fn).toContain("readSeasonPlayoffTopN(supabase, data.season_id)");
    expect(fn).not.toContain("top_n_per_division");
    expect(read("src/lib/leagues/playoff-size.ts")).toContain("PLAYOFF_TOP_N_DEFAULT = 8");
  });

  it("keeps the existing-finals idempotency (no second Finals on double-tap)", () => {
    expect(fn).toContain("existingFinal");
    expect(fn).toContain("alreadyClosed: true");
  });

  it("takes the honest zero-qualifier path (no tournament, season stays open, organizer told)", () => {
    expect(fn).toContain("noQualifiers: true");
    expect(fn).toContain("flex_season_no_qualifiers");
    // The completed marking sits after tournament creation; the zero path
    // returns before either happens.
    const zeroAt = fn.indexOf("noQualifiers: true");
    const createAt = fn.indexOf('format: "single_elim"');
    expect(zeroAt).toBeGreaterThan(-1);
    expect(createAt).toBeGreaterThan(-1);
    expect(zeroAt).toBeLessThan(createAt);
  });

  it("notifies qualifiers through the notify pipeline with a dedupe key", () => {
    expect(fn).toContain("flex_season_closed:");
    expect(fn).toContain("notifySafe(");
  });

  it("creates a single-elimination shell mirroring the team-league close", () => {
    expect(fn).toContain('format: "single_elim"');
    expect(fn).toContain('origin_type: "league_playoff"');
    expect(fn).toContain('status: "open"');
  });
});
