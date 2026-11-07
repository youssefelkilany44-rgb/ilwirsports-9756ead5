import { describe, expect, it } from "vitest";
import { isValidSessionWindow } from "@/lib/session-wizard-window";

describe("Spec 033 D05 — session creation time validation", () => {
  const now = new Date("2026-11-07T10:00:00").getTime();
  it("accepts a future session with a later end", () => {
    expect(isValidSessionWindow("2026-11-09T20:00", "2026-11-09T22:00", now)).toBe(true);
  });
  it.each([
    ["", "2026-11-09T22:00"],
    ["2026-11-09T20:00", ""],
    ["2026-11-09T20:00", "2026-11-09T20:00"],
    ["2026-11-09T22:00", "2026-11-09T20:00"],
    ["2026-11-06T20:00", "2026-11-06T22:00"],
    ["bad input", "2026-11-09T22:00"],
  ])("blocks an incomplete, past or reversed window (%s, %s)", (start, end) => {
    expect(isValidSessionWindow(start, end, now)).toBe(false);
  });
});
