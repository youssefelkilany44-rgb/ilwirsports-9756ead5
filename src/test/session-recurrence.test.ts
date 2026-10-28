/**
 * 022 T231 / spec 007 FR-014 — the recurrence picker must create a series.
 *
 * The form offers Daily / Weekly / Biweekly / Monthly and stores the rule. These
 * cases pin the date maths that turns that rule into occurrences, including the
 * month-end clamp and the bounded series length (8, owner's choice).
 */
import { describe, expect, it } from "vitest";
import {
  additionalOccurrenceStarts,
  DEFAULT_SERIES_LENGTH,
  MAX_SERIES_LENGTH,
  occurrenceStarts,
  parseRecurrenceRule,
} from "@/lib/session-recurrence";

const FIRST = "2026-11-03T12:00:00.000Z"; // a Tuesday, 8pm Malaysia time

describe("parseRecurrenceRule", () => {
  it("reads the four rules the form offers", () => {
    expect(parseRecurrenceRule("FREQ=DAILY")).toEqual({ freq: "DAILY", interval: 1 });
    expect(parseRecurrenceRule("FREQ=WEEKLY")).toEqual({ freq: "WEEKLY", interval: 1 });
    expect(parseRecurrenceRule("FREQ=WEEKLY;INTERVAL=2")).toEqual({ freq: "WEEKLY", interval: 2 });
    expect(parseRecurrenceRule("FREQ=MONTHLY")).toEqual({ freq: "MONTHLY", interval: 1 });
  });

  it("is case-insensitive and ignores unknown parts", () => {
    expect(parseRecurrenceRule("freq=weekly;byday=tu")).toEqual({ freq: "WEEKLY", interval: 1 });
  });

  it("returns null for a missing or unknown rule", () => {
    expect(parseRecurrenceRule(null)).toBeNull();
    expect(parseRecurrenceRule("")).toBeNull();
    expect(parseRecurrenceRule("FREQ=YEARLY")).toBeNull();
    expect(parseRecurrenceRule("nonsense")).toBeNull();
  });
});

describe("occurrenceStarts", () => {
  it("creates eight weekly occurrences, seven days apart", () => {
    const starts = occurrenceStarts("FREQ=WEEKLY", FIRST);

    expect(starts).toHaveLength(DEFAULT_SERIES_LENGTH);
    expect(starts[0]).toBe(FIRST);
    expect(starts[1]).toBe("2026-11-10T12:00:00.000Z");
    expect(starts[7]).toBe("2026-12-22T12:00:00.000Z");
  });

  it("creates eight daily occurrences", () => {
    const starts = occurrenceStarts("FREQ=DAILY", FIRST);

    expect(starts).toHaveLength(8);
    expect(starts[1]).toBe("2026-11-04T12:00:00.000Z");
    expect(starts[7]).toBe("2026-11-10T12:00:00.000Z");
  });

  it("honours a fortnightly interval", () => {
    const starts = occurrenceStarts("FREQ=WEEKLY;INTERVAL=2", FIRST);

    expect(starts).toHaveLength(8);
    expect(starts[1]).toBe("2026-11-17T12:00:00.000Z");
    expect(starts[7]).toBe("2027-02-09T12:00:00.000Z");
  });

  it("clamps a monthly series that starts on the 31st and returns to the 31st", () => {
    const starts = occurrenceStarts("FREQ=MONTHLY", "2026-01-31T12:00:00.000Z", 4);

    expect(starts).toEqual([
      "2026-01-31T12:00:00.000Z",
      "2026-02-28T12:00:00.000Z",
      "2026-03-31T12:00:00.000Z",
      "2026-04-30T12:00:00.000Z",
    ]);
  });

  it("clamps into a leap February", () => {
    const starts = occurrenceStarts("FREQ=MONTHLY", "2028-01-31T12:00:00.000Z", 2);
    expect(starts[1]).toBe("2028-02-29T12:00:00.000Z");
  });

  it("returns nothing for an unknown rule, so the single session stands", () => {
    expect(occurrenceStarts(null, FIRST)).toEqual([]);
    expect(occurrenceStarts("FREQ=YEARLY", FIRST)).toEqual([]);
    expect(occurrenceStarts("FREQ=WEEKLY", "not-a-date")).toEqual([]);
  });

  it("never exceeds the hard ceiling", () => {
    expect(occurrenceStarts("FREQ=DAILY", FIRST, 10_000)).toHaveLength(MAX_SERIES_LENGTH);
    expect(occurrenceStarts("FREQ=DAILY", FIRST, 0)).toHaveLength(1);
  });

  it("additionalOccurrenceStarts omits the parent", () => {
    const extra = additionalOccurrenceStarts("FREQ=WEEKLY", FIRST);
    expect(extra).toHaveLength(7);
    expect(extra).not.toContain(FIRST);
  });
});
