import { describe, expect, it } from "vitest";
import { PLAY_FORMATS_BY_SPORT, playFormatSpec } from "../lib/play-format";
import { FORMATIONS, defaultFormation, defaultLimits } from "../lib/lineup/formations";

const SPORTS = Object.keys(PLAY_FORMATS_BY_SPORT);

function digitSum(name: string): number {
  return name
    .split("-")
    .map((d) => Number(d))
    .reduce((a, b) => a + b, 0);
}

describe("FR-010 formations", () => {
  it("every formation slot count equals the starters in play-format.ts", () => {
    let checked = 0;
    for (const sport of SPORTS) {
      for (const format of PLAY_FORMATS_BY_SPORT[sport]) {
        const spec = playFormatSpec(sport, format);
        expect(spec, `${sport} ${format} has a spec`).not.toBeNull();
        for (const f of FORMATIONS[sport]?.[format] ?? []) {
          expect(f.slots.length, `${sport} ${format} ${f.name}`).toBe(spec!.starters);
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(0);
  });

  it("every format ILWIR runs has at least one formation", () => {
    for (const sport of SPORTS) {
      for (const format of PLAY_FORMATS_BY_SPORT[sport]) {
        expect(FORMATIONS[sport]?.[format]?.length ?? 0, `${sport} ${format}`).toBeGreaterThan(0);
      }
    }
  });

  it("for EVERY formation: outfield digits + 1 (GK) === starters === slots.length", () => {
    for (const sport of SPORTS) {
      for (const format of PLAY_FORMATS_BY_SPORT[sport]) {
        for (const f of FORMATIONS[sport]?.[format] ?? []) {
          const starters = playFormatSpec(sport, format)!.starters;
          expect(digitSum(f.name) + 1, `${sport} ${format} ${f.name}`).toBe(starters);
          expect(f.slots.length, `${sport} ${format} ${f.name}`).toBe(starters);
        }
      }
    }
  });

  it("futsal 4v4 is 2-1 (GK + 3) and futsal 5v5 is 1-2-1 (GK + 4 = 5)", () => {
    const f44 = defaultFormation("Futsal", "4v4");
    expect(f44?.name).toBe("2-1");
    expect(f44?.slots.map((s) => s.key)).toEqual(["GK", "ALA", "ALA2", "PIVO"]);
    const f55 = defaultFormation("Futsal", "5v5");
    expect(f55?.name).toBe("1-2-1");
    expect(f55?.slots.length).toBe(5);
    expect(f55?.slots.map((s) => s.key)).toEqual(["GK", "FIXO", "ALA", "ALA2", "PIVO"]);
  });

  it("football 11v11 defaults to 4-3-3 with the spec slots", () => {
    const f = defaultFormation("Football", "11v11");
    expect(f?.name).toBe("4-3-3");
    expect(f?.slots.map((s) => s.key)).toEqual([
      "GK",
      "LB",
      "CB",
      "CB2",
      "RB",
      "CM",
      "CM2",
      "CM3",
      "LW",
      "ST",
      "RW",
    ]);
  });

  it("football 5v5 default is 1-2-1 = GK + 4 = 5 players", () => {
    const f = defaultFormation("Football", "5v5");
    expect(f?.name).toBe("1-2-1");
    expect(f?.slots.map((s) => s.key)).toEqual(["GK", "CB", "LW", "RW", "ST"]);
  });

  it("slot x/y sit on the pitch and keys are unique per formation", () => {
    for (const sport of SPORTS) {
      for (const format of PLAY_FORMATS_BY_SPORT[sport]) {
        for (const f of FORMATIONS[sport]?.[format] ?? []) {
          const keys = new Set(f.slots.map((s) => s.key));
          expect(keys.size, `${f.name} unique keys`).toBe(f.slots.length);
          for (const s of f.slots) {
            expect(s.x).toBeGreaterThanOrEqual(0);
            expect(s.x).toBeLessThanOrEqual(100);
            expect(s.y).toBeGreaterThanOrEqual(0);
            expect(s.y).toBeLessThanOrEqual(100);
          }
          expect(f.slots.filter((s) => s.role === "GK").length).toBe(1);
        }
      }
    }
  });

  it("defaultLimits: team counts 2, 3 and 4 for football and futsal", () => {
    // SUB cap = max(0, floor(capacity / team_count) - starters)
    const fb = defaultFormation("Football", "11v11")!;
    const fut = defaultFormation("Futsal", "5v5")!;
    expect(defaultLimits(fb, 34, 2)).toMatchObject({ teamCount: 2, startersNeeded: 22, subCap: 6 });
    expect(defaultLimits(fb, 33, 3)).toMatchObject({ teamCount: 3, startersNeeded: 33, subCap: 0 });
    expect(defaultLimits(fb, 44, 4)).toMatchObject({ teamCount: 4, startersNeeded: 44, subCap: 0 });
    expect(defaultLimits(fut, 24, 3)).toMatchObject({
      teamCount: 3,
      startersNeeded: 15,
      subCap: 3,
    });
    expect(defaultLimits(fut, 40, 2)).toMatchObject({
      teamCount: 2,
      startersNeeded: 10,
      subCap: 15,
    });
    expect(defaultLimits(fut, 16, 4)).toMatchObject({
      teamCount: 4,
      startersNeeded: 20,
      subCap: 0,
    });
  });

  it("defaultLimits reports empty starting spots when capacity is short (never blocks)", () => {
    const fut = defaultFormation("Futsal", "5v5")!;
    // Spec example: "16 players for 4 teams of 5 — some starting spots stay empty".
    expect(defaultLimits(fut, 16, 4)?.emptyStartingSpots).toBe(4);
    expect(defaultLimits(fut, 24, 3)?.emptyStartingSpots).toBe(0);
  });

  it("defaultLimits rejects team counts outside 2-4 and a null formation", () => {
    const fb = defaultFormation("Football", "11v11")!;
    expect(defaultLimits(fb, 40, 1)).toBeNull();
    expect(defaultLimits(fb, 40, 5)).toBeNull();
    expect(defaultLimits(fb, 40, 2.5)).toBeNull();
    expect(defaultLimits(null, 40, 2)).toBeNull();
  });

  it("an unknown format or sport returns null", () => {
    expect(defaultFormation("Football", "4v4")).toBeNull();
    expect(defaultFormation("Futsal", "11v11")).toBeNull();
    expect(defaultFormation("Padel", "5v5")).toBeNull();
    expect(defaultFormation("Football", "")).toBeNull();
    expect(defaultFormation(null, "5v5")).toBeNull();
  });
});
