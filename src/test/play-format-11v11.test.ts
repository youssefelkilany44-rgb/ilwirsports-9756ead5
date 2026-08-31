/**
 * "11v11" was a label and nothing else.
 *
 * `PLAY_FORMATS_BY_SPORT` has existed since sessions got a format chip, and it
 * was a whitelist of strings: the app could print "11v11" on a card and had no
 * idea that meant eleven starters. `leagues` had no format column at all, so a
 * Team League team sheet accepted any number of names — a captain could submit
 * eight players for an eleven-a-side fixture and nothing anywhere said so.
 *
 * The specs turn the label into a rule. Two deliberate refusals encoded here:
 *
 *   - `leagues.play_format` is NULLABLE and backfilled only for Football.
 *     Stamping '11v11' on every league would label the Padel and Tennis
 *     leagues as eleven-a-side football, and an invented value reads exactly
 *     like a recorded one.
 *   - `halfMinutes` is null where ILWIR has not fixed a length. 45 is the
 *     owner's number for 11v11 and 20 is the Futsal law; small-sided football
 *     has neither, so it says so instead of guessing.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  PLAY_FORMATS_BY_SPORT,
  playFormatSpec,
  playFormatSummary,
  rosterDepthWarning,
  sanitizePlayFormat,
  squadSizeWarnings,
} from "@/lib/play-format";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const sql = read("supabase/migrations/20260901030000_flex_doubles_rls_and_play_format.sql");

describe("the 11v11 specification the owner set", () => {
  const spec = playFormatSpec("Football", "11v11")!;

  it("is eleven starters", () => {
    expect(spec.starters).toBe(11);
  });

  it("allows a bench of seven", () => {
    expect(spec.maxBench).toBe(7);
  });

  it("is played in 45-minute halves", () => {
    expect(spec.halfMinutes).toBe(45);
  });

  it("needs eleven registered to field a side", () => {
    expect(spec.minSquad).toBe(11);
  });

  it("reads back as one line under the team sheet", () => {
    expect(playFormatSummary(spec)).toBe("11 starters · up to 7 subs · 45-minute halves");
  });
});

describe("the other formats", () => {
  it("take their starter count from the label, not from a table", () => {
    expect(playFormatSpec("Football", "7v7")!.starters).toBe(7);
    expect(playFormatSpec("Futsal", "4v4")!.starters).toBe(4);
  });

  it("cap the bench at a full second set — rolling subs", () => {
    expect(playFormatSpec("Football", "5v5")!.maxBench).toBe(5);
    expect(playFormatSpec("Futsal", "6v6")!.maxBench).toBe(6);
  });

  it("say 'not set' rather than invent a half length for small-sided football", () => {
    expect(playFormatSpec("Football", "9v9")!.halfMinutes).toBeNull();
    expect(playFormatSummary(playFormatSpec("Football", "9v9")!)).toContain(
      "half length not set",
    );
  });

  it("use the Futsal law's 20 minutes for every Futsal format", () => {
    for (const f of PLAY_FORMATS_BY_SPORT.Futsal) {
      expect(playFormatSpec("Futsal", f)!.halfMinutes).toBe(20);
    }
  });

  it("keeps Football 5v5 and Futsal 5v5 apart — same label, different game", () => {
    expect(playFormatSpec("Football", "5v5")!.halfMinutes).toBeNull();
    expect(playFormatSpec("Futsal", "5v5")!.halfMinutes).toBe(20);
  });
});

describe("a sport with no squad shape gets no invented one", () => {
  it.each([
    ["Padel", "11v11"],
    ["Tennis", "5v5"],
    ["Football", "3v3"],
    ["Football", null],
    [null, "11v11"],
  ])("%s / %s has no spec", (sport, format) => {
    expect(playFormatSpec(sport as any, format as any)).toBeNull();
  });

  it("still sanitises to null, as it always did", () => {
    expect(sanitizePlayFormat("Padel", "11v11")).toBeNull();
  });
});

describe("what the team sheet tells the captain", () => {
  const spec = playFormatSpec("Football", "11v11")!;

  it("says nothing at all when the league has no format", () => {
    expect(squadSizeWarnings(null, { starters: 3, bench: 40 })).toEqual([]);
    expect(rosterDepthWarning(null, 1)).toBeNull();
  });

  it("counts a short sheet rather than refusing it", () => {
    expect(squadSizeWarnings(spec, { starters: 8, bench: 2 })).toEqual([
      "8 of 11 starters named.",
    ]);
  });

  it("flags twelve on the pitch", () => {
    expect(squadSizeWarnings(spec, { starters: 12, bench: 0 })[0]).toBe(
      "12 starters named — 11v11 allows 11 on the pitch.",
    );
  });

  it("flags an over-full bench", () => {
    expect(squadSizeWarnings(spec, { starters: 11, bench: 9 })).toEqual([
      "9 on the bench — 11v11 allows 7.",
    ]);
  });

  it("is silent on a legal sheet", () => {
    expect(squadSizeWarnings(spec, { starters: 11, bench: 7 })).toEqual([]);
  });

  it("is silent on an empty sheet — squadWarnings already says that", () => {
    expect(squadSizeWarnings(spec, { starters: 0, bench: 0 })).toEqual([]);
  });

  it("tells a captain the roster itself cannot field a side", () => {
    expect(rosterDepthWarning(spec, 9)).toBe(
      "9 of 11 players registered — a 11v11 team needs 11 to field a side.",
    );
    expect(rosterDepthWarning(spec, 11)).toBeNull();
  });
});

describe("the column", () => {
  it("is nullable — no sport is stamped with a format it does not play", () => {
    expect(sql).toContain("ADD COLUMN IF NOT EXISTS play_format text");
    expect(sql).not.toContain("play_format text NOT NULL");
  });

  it("is backfilled for Football only", () => {
    expect(sql).toMatch(/SET play_format = '11v11'\s+WHERE play_format IS NULL AND sport = 'Football'/);
  });

  it("accepts exactly the formats the whitelist offers", () => {
    const every = new Set(Object.values(PLAY_FORMATS_BY_SPORT).flat());
    for (const f of every) expect(sql).toContain(`'${f}'`);
  });

  it("guards its check constraint so a re-run converges", () => {
    expect(sql).toContain("conname = 'leagues_play_format_check'");
  });
});

describe("the server hands the spec to the screen", () => {
  const fns = read("src/lib/league-roster.functions.ts");
  const sheet = read("src/components/leagues/MatchdaySquadSheet.tsx");
  const board = read("src/components/leagues/RosterBoard.tsx");

  it("resolves the format once, on the team's own league", () => {
    expect(fns).toContain("sport, play_format");
    expect(fns).toContain("formatSpec: playFormatSpec(");
  });

  it("reaches both the matchday sheet and the season roster", () => {
    expect(fns).toMatch(/formatSpec: ctx\.formatSpec/);
    expect(sheet).toContain("squad.data?.formatSpec ?? null");
    expect(board).toContain("roster.data?.formatSpec ?? null");
  });

  it("adds the size warnings without replacing the shape ones", () => {
    // "No goalkeeper named" and "8 of 11 starters" answer different questions.
    expect(sheet).toContain("squadWarnings(shape, starters)");
    expect(sheet).toContain("squadSizeWarnings(formatSpec,");
  });
});
