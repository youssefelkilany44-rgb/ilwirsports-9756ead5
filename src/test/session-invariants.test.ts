import { describe, expect, it } from "vitest";
import { alignSeedToDate, isSeedDerived } from "@/routes/sessions.new";
import { hasSessionEnded } from "@/lib/session-article/automation.server";

// Property tests, not repros. Each one states a rule over generated inputs and
// fails on any input that breaks it. Written against bugs that shipped on
// 2026-12-15, so each was checked against the pre-fix logic to confirm it would
// have caught them rather than merely passing.

const WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

const SEEDS = [
  "Friday Night Futsal",
  "Sunday Kickabout",
  "Saturday Morning Padel",
  "Wednesday Badminton",
  "Monday Night Football",
  "Morning Futsal",
  "Pickup Game",
];

// Deterministic generator: a fixed-seed xorshift keeps failures reproducible
// without a dependency.
function makeRandom(seed: number) {
  let state = seed >>> 0 || 1;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 4294967296;
  };
}

const WEEKDAY_SEEDS = SEEDS.filter((seed) => WEEKDAYS.some((day) => seed.includes(day)));

const rand = makeRandom(20261215);
const pick = <T,>(items: readonly T[]): T => items[Math.floor(rand() * items.length)];

function randomDate(): Date {
  // 2026-01-01 .. 2027-12-31, random hour so the weekday cannot be an accident
  // of the time-of-day.
  const start = Date.UTC(2026, 0, 1);
  const span = 730 * 24 * 60 * 60 * 1000;
  return new Date(start + Math.floor(rand() * span));
}

function toLocalInput(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

describe("a session never advertises a day it is not on", () => {
  it("aligns any weekday-bearing seed to the weekday of the chosen date", () => {
    for (let i = 0; i < 500; i++) {
      const seed = pick(WEEKDAY_SEEDS);
      const date = randomDate();
      const aligned = alignSeedToDate(seed, toLocalInput(date));
      const expected = WEEKDAYS[date.getDay()];
      // The rule: the weekday the title shows is the weekday the date is.
      expect(aligned).toContain(expected);
      // And it is the only weekday in the title, so no second claim survives.
      const claimed = WEEKDAYS.filter((day) => aligned.includes(day));
      expect(claimed).toEqual([expected]);
    }
  });

  it("leaves a seed with no weekday in it alone", () => {
    for (let i = 0; i < 100; i++) {
      expect(alignSeedToDate("Morning Futsal", toLocalInput(randomDate()))).toBe("Morning Futsal");
    }
  });

  it("leaves the seed alone when there is no usable date", () => {
    for (const seed of SEEDS) {
      expect(alignSeedToDate(seed, "")).toBe(seed);
      expect(alignSeedToDate(seed, "not-a-date")).toBe(seed);
    }
  });

  it("keeps following the date after more than one change", () => {
    // The bug the first fix attempt would have left: align once, then stop.
    for (let i = 0; i < 200; i++) {
      const seed = pick(WEEKDAY_SEEDS);
      let title = alignSeedToDate(seed, toLocalInput(randomDate()));
      for (let move = 0; move < 4; move++) {
        const next = randomDate();
        const derived = isSeedDerived(title, seed);
        expect(derived).toBe(true);
        title = alignSeedToDate(seed, toLocalInput(next));
        expect(title).toContain(WEEKDAYS[next.getDay()]);
      }
    }
  });

  it("never claims a host's own words are a seed", () => {
    const typed = [
      "My own game",
      "Thursday night with the lads",
      "Futsal",
      "Friday",
      "Futsal on Friday at 9",
      "",
    ];
    for (const title of typed) {
      for (const seed of SEEDS) {
        // Only an exact seed, or that seed with a weekday swapped, counts.
        const looksLikeSeed = title !== "" && SEEDS.some((s) => {
          if (!WEEKDAYS.some((day) => s.includes(day))) return title === s;
          const pattern = new RegExp(
            "^" + s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(
              /\b(Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday)\b/,
              "(?:Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday)",
            ) + "$",
          );
          return pattern.test(title);
        });
        expect(isSeedDerived(title, seed)).toBe(looksLikeSeed);
      }
    }
  });
});

describe("nothing is published before the thing it describes has happened", () => {
  const session = (over: Record<string, unknown>) => ({
    id: "s1",
    status: "published",
    visibility: "public",
    access: "open",
    start_at: "2026-12-17T19:00:00+08:00",
    end_at: "2026-12-17T21:00:00+08:00",
    ...over,
  }) as any;

  it("is not ended while end_at is still in the future", () => {
    for (let i = 1; i <= 60; i++) {
      const future = new Date(Date.now() + i * 60 * 60 * 1000).toISOString();
      expect(hasSessionEnded(session({ end_at: future }))).toBe(false);
    }
  });

  it("is ended once end_at is in the past", () => {
    for (let i = 1; i <= 60; i++) {
      const past = new Date(Date.now() - i * 60 * 60 * 1000).toISOString();
      expect(hasSessionEnded(session({ end_at: past }))).toBe(true);
    }
  });

  it("is never ended when the session was cancelled, whenever it was due", () => {
    for (const status of ["cancelled", "canceled", "CANCELLED"]) {
      for (let i = 1; i <= 20; i++) {
        const past = new Date(Date.now() - i * 24 * 60 * 60 * 1000).toISOString();
        expect(hasSessionEnded(session({ status, end_at: past }))).toBe(false);
      }
    }
  });

  it("treats a missing or unparseable end_at as not ended", () => {
    for (const end_at of [null, undefined, "", "not-a-date"]) {
      expect(hasSessionEnded(session({ end_at }))).toBe(false);
    }
  });

  it("would have caught the article published at booking", () => {
    // The bug: a session booked for 17 Dec, article published the moment it was
    // created. Under the rule the article may not publish while this is false.
    const booked = session({ start_at: "2026-12-17T19:00:00+08:00", end_at: "2026-12-17T21:00:00+08:00" });
    expect(hasSessionEnded(booked)).toBe(false);
  });
});
