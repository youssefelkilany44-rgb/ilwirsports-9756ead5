/**
 * 024 / US2 / T021 — what a captain may type into one match event.
 *
 * Minute is optional and bounded to 0–200 (stoppage time lives inside that).
 * The note is at most 200 characters. A captain can only name the five kinds
 * below — a substitution is the organizer's line on the sheet, not a captain's
 * entry. And the scorer must be named in this fixture's squad, in words.
 */
import { describe, expect, it } from "vitest";
import {
  CAPTAIN_ENTRY_KINDS,
  MATCH_ENTRY_NOTE_MAX,
  NOT_IN_SQUAD_MESSAGE,
  validateMatchEntry,
} from "@/lib/leagues/match-entry-validation";

const SQUAD = ["p-1", "p-2"];
const base = { kind: "goal", userId: "p-1", squadUserIds: SQUAD } as const;

describe("CAPTAIN_ENTRY_KINDS", () => {
  it("is exactly the five captain-entered kinds", () => {
    expect([...CAPTAIN_ENTRY_KINDS]).toEqual(["goal", "own_goal", "assist", "yellow", "red"]);
  });
});

describe("minute", () => {
  it("is optional — a result recorded later still has a scorer", () => {
    expect(validateMatchEntry({ ...base, minute: null })).toEqual({
      ok: true,
      value: { kind: "goal", userId: "p-1", minute: null, note: null },
    });
    expect(validateMatchEntry({ ...base, minute: undefined }).ok).toBe(true);
    expect(validateMatchEntry({ ...base, minute: "" }).ok).toBe(true);
  });

  it("accepts the bounds 0 and 200", () => {
    expect(validateMatchEntry({ ...base, minute: 0 })).toMatchObject({
      ok: true,
      value: { minute: 0 },
    });
    expect(validateMatchEntry({ ...base, minute: 200 })).toMatchObject({
      ok: true,
      value: { minute: 200 },
    });
    expect(validateMatchEntry({ ...base, minute: "44" })).toMatchObject({
      ok: true,
      value: { minute: 44 },
    });
  });

  it("refuses 201 and names the minute", () => {
    const r = validateMatchEntry({ ...base, minute: 201 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/minute/i);
  });

  it("refuses negatives, fractions and words, naming the minute each time", () => {
    for (const minute of [-1, 1.5, "abc", "44.2", NaN]) {
      const r = validateMatchEntry({ ...base, minute: minute as number });
      expect(r.ok, String(minute)).toBe(false);
      if (!r.ok) expect(r.error, String(minute)).toMatch(/minute/i);
    }
  });
});

describe("note", () => {
  it("allows exactly 200 characters, after trimming", () => {
    expect(MATCH_ENTRY_NOTE_MAX).toBe(200);
    const note = "a".repeat(200);
    expect(validateMatchEntry({ ...base, minute: null, note })).toMatchObject({
      ok: true,
      value: { note },
    });
    expect(validateMatchEntry({ ...base, minute: null, note: `  ${note}  ` })).toMatchObject({
      ok: true,
      value: { note },
    });
  });

  it("refuses 201 characters and names the note", () => {
    const r = validateMatchEntry({ ...base, minute: null, note: "a".repeat(201) });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/note/i);
  });

  it("stores a blank note as null", () => {
    expect(validateMatchEntry({ ...base, minute: null, note: "   " })).toMatchObject({
      ok: true,
      value: { note: null },
    });
  });
});

describe("kind", () => {
  it("refuses a substitution — captains do not write the sheet's substitutions", () => {
    const r = validateMatchEntry({ ...base, kind: "substitution", minute: null });
    expect(r.ok).toBe(false);
  });

  it("refuses an unknown kind", () => {
    expect(validateMatchEntry({ ...base, kind: "penalty", minute: null }).ok).toBe(false);
  });
});

describe("squad", () => {
  it("uses the exact not-in-squad sentence", () => {
    expect(NOT_IN_SQUAD_MESSAGE).toBe("Player is not in this match squad");
  });

  it("refuses a player who is not named in this fixture's squad", () => {
    expect(validateMatchEntry({ ...base, userId: "stranger", minute: null })).toEqual({
      ok: false,
      error: "Player is not in this match squad",
    });
  });

  it("accepts a named player", () => {
    expect(validateMatchEntry({ ...base, userId: "p-2", minute: null }).ok).toBe(true);
  });
});
