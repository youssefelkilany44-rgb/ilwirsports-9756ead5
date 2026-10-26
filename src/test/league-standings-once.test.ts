/**
 * Spec 024 T030 (FR-022, FR-003, SC-002): after one staff decision the table changes once; while a sheet
 * is pending it does not change; a void match counts for nobody. Executed in PGlite with the real
 * standings gate (20261003108500) and its fixture trigger (20260618005400). Local PGlite evidence only.
 *
 * Expected tables are literal numbers worked by hand from the seed scores, never recomputed by the code
 * under test. The recompute probe counts how many times the standings were rewritten.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createM2Db, IDS, USERS, type M2Db } from "./support/league-m2-pglite";

interface Row {
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goals_for: number;
  goals_against: number;
  points: number;
}

type Table = Record<string, Row>;

const ZERO: Row = { played: 0, won: 0, drawn: 0, lost: 0, goals_for: 0, goals_against: 0, points: 0 };

let t: M2Db;

beforeEach(async () => {
  t = await createM2Db();
}, 60_000);

afterEach(async () => {
  await t.close();
});

async function table(): Promise<Table> {
  const rows = await t.owner<Row & { team_id: string }>(
    `SELECT team_id, played, won, drawn, lost, goals_for, goals_against, points
       FROM public.league_standings WHERE season_id = $1`,
    [IDS.SEASON_1],
  );
  const out: Table = {};
  for (const r of rows) {
    const { team_id, ...stats } = r;
    out[team_id] = stats;
  }
  return out;
}

/** Only FX_CONFIRMED (3-0, home) counts in the seed. Worked by hand: home 1W 3GF 0GA, away 1L 0GF 3GA. */
const BASELINE: Table = {
  [IDS.TEAM_HOME]: { played: 1, won: 1, drawn: 0, lost: 0, goals_for: 3, goals_against: 0, points: 3 },
  [IDS.TEAM_AWAY]: { played: 1, won: 0, drawn: 0, lost: 1, goals_for: 0, goals_against: 3, points: 0 },
};

describe("standings change once, and only for confirmed scores (T030)", () => {
  it("starts with only the confirmed fixture counted (pending, disputed and draft do not count)", async () => {
    expect(await table()).toEqual(BASELINE);
    expect(await t.recomputeCount()).toBe(0);
  });

  it("confirming a pending sheet changes the table exactly once and adds its scoreline", async () => {
    await t.asUser(USERS.ADMIN);
    const before = await table();
    const probeBefore = await t.recomputeCount();

    const res = await t.decide(IDS.FX_PENDING, "confirm", "Both captains agreed by phone", undefined);
    expect(res.ok).toBe(true);

    expect(await t.recomputeCount()).toBe(probeBefore + 1);
    expect(await table()).toEqual({
      // 3-0 and 2-1, both home wins.
      [IDS.TEAM_HOME]: { played: 2, won: 2, drawn: 0, lost: 0, goals_for: 5, goals_against: 1, points: 6 },
      [IDS.TEAM_AWAY]: { played: 2, won: 0, drawn: 0, lost: 2, goals_for: 1, goals_against: 5, points: 0 },
    });
    expect(await table()).not.toEqual(before);
  });

  it("upholding a disputed sheet changes the table exactly once", async () => {
    await t.asUser(USERS.ADMIN);
    const probeBefore = await t.recomputeCount();

    expect((await t.decide(IDS.FX_DISPUTED, "uphold", "Captains dispute resolved in favour of the sheet", undefined)).ok).toBe(true);

    expect(await t.recomputeCount()).toBe(probeBefore + 1);
    // 3-0 and 1-0, both home wins.
    expect(await table()).toEqual({
      [IDS.TEAM_HOME]: { played: 2, won: 2, drawn: 0, lost: 0, goals_for: 4, goals_against: 0, points: 6 },
      [IDS.TEAM_AWAY]: { played: 2, won: 0, drawn: 0, lost: 2, goals_for: 0, goals_against: 4, points: 0 },
    });
  });

  it("a refused decision does not touch the table or recompute it", async () => {
    await t.asUser(USERS.ADMIN);
    const probeBefore = await t.recomputeCount();

    // Uphold of a pending sheet, and a confirm with a short reason: both refused.
    expect((await t.decide(IDS.FX_PENDING, "uphold", "Not disputed at all", undefined)).ok).toBe(false);
    expect((await t.decide(IDS.FX_PENDING, "confirm", "short", undefined)).ok).toBe(false);

    expect(await t.recomputeCount()).toBe(probeBefore);
    expect(await table()).toEqual(BASELINE);
  });

  it("confirming an already confirmed sheet again changes nothing", async () => {
    await t.asUser(USERS.ADMIN);
    expect((await t.decide(IDS.FX_PENDING, "confirm", "First and only confirmation", undefined)).ok).toBe(true);
    const after = await table();
    const probeAfter = await t.recomputeCount();

    expect((await t.decide(IDS.FX_PENDING, "confirm", "Second confirmation attempt", undefined)).ok).toBe(false);
    expect(await t.recomputeCount()).toBe(probeAfter);
    expect(await table()).toEqual(after);
  });

  it("a void match counts for nobody: voiding the only counted match empties the table", async () => {
    await t.asUser(USERS.ADMIN);
    const probeBefore = await t.recomputeCount();

    expect((await t.decide(IDS.FX_CONFIRMED, "void", "Pitch unplayable, match called off", undefined)).ok).toBe(true);

    expect(await t.recomputeCount()).toBe(probeBefore + 1);
    expect(await table()).toEqual({ [IDS.TEAM_HOME]: ZERO, [IDS.TEAM_AWAY]: ZERO });
  });

  it("voiding a pending match with a score leaves the table as it was (the score never counted)", async () => {
    await t.asUser(USERS.ADMIN);
    const before = await table();

    expect((await t.decide(IDS.FX_PENDING, "void", "Team withdrew before the kick-off", undefined)).ok).toBe(true);

    expect(await table()).toEqual(before);
  });

  it("amending a pending sheet changes the committed table once, to the amended score", async () => {
    await t.asUser(USERS.ADMIN);
    const probeBefore = await t.recomputeCount();

    // Amend FX_PENDING from 2-1 to 0-0. The sheet is unlocked to draft and re-confirmed inside one
    // transaction, so the standings are rewritten twice in the transaction and changed once on commit.
    const res = await t.decide(IDS.FX_PENDING, "amend", "Scorers and score corrected from the video", {
      home_score: 0,
      away_score: 0,
      events: [],
    });
    expect(res.ok).toBe(true);

    expect(await t.recomputeCount()).toBe(probeBefore + 2);
    expect(await table()).toEqual({
      // 3-0 win, then 0-0 draw.
      [IDS.TEAM_HOME]: { played: 2, won: 1, drawn: 1, lost: 0, goals_for: 3, goals_against: 0, points: 4 },
      [IDS.TEAM_AWAY]: { played: 2, won: 0, drawn: 1, lost: 1, goals_for: 0, goals_against: 3, points: 1 },
    });
  });

  it("amending a confirmed sheet moves the table to the amended score", async () => {
    await t.asUser(USERS.ADMIN);

    expect(
      (await t.decide(IDS.FX_CONFIRMED, "amend", "Score recounted from the match report", {
        home_score: 1,
        away_score: 1,
        events: [],
      })).ok,
    ).toBe(true);

    expect(await table()).toEqual({
      [IDS.TEAM_HOME]: { played: 1, won: 0, drawn: 1, lost: 0, goals_for: 1, goals_against: 1, points: 1 },
      [IDS.TEAM_AWAY]: { played: 1, won: 0, drawn: 1, lost: 0, goals_for: 1, goals_against: 1, points: 1 },
    });
  });

  it("a non-staff caller changes neither the table nor the recompute count", async () => {
    await t.asUser(USERS.PLAIN);
    const probeBefore = await t.recomputeCount();

    expect((await t.decide(IDS.FX_PENDING, "confirm", "Trying to confirm my own team", undefined)).ok).toBe(false);

    expect(await t.recomputeCount()).toBe(probeBefore);
    expect(await table()).toEqual(BASELINE);
  });
});
