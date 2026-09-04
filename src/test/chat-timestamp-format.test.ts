import { describe, expect, it } from "vitest";
import { formatDmTimestamp } from "@/lib/dm-format";

const now = new Date("2026-09-04T00:00:00Z");

describe("DM timestamp formatting", () => {
  it("makes a future timestamp explicit", () => {
    expect(formatDmTimestamp("2026-09-30T00:00:00Z", now)).toBe("in 26d");
  });

  it("formats a recent past timestamp compactly", () => {
    expect(formatDmTimestamp("2026-09-03T23:59:00Z", now)).toBe("1m");
  });

  it("does not render invalid timestamps", () => {
    expect(formatDmTimestamp("not-a-time", now)).toBe("");
  });
});
