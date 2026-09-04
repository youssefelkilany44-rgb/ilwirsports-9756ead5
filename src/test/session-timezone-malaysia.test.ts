import { describe, it, expect } from "vitest";
import {
  DEFAULT_APP_TIMEZONE,
  formatTime,
  formatDate,
  formatTimeZone,
  formatSessionRange,
  formatSessionRangeLong,
} from "@/lib/format-datetime";

describe("S-X08: Session timestamps Malaysia-first timezone contract", () => {
  it("defaults canonical application timezone to Asia/Kuala_Lumpur", () => {
    expect(DEFAULT_APP_TIMEZONE).toBe("Asia/Kuala_Lumpur");
  });

  it("formats short date in Malaysia timezone", () => {
    // 2026-01-09T17:00:00Z is 2026-01-10 01:00 MYT (Saturday)
    const iso = "2026-01-09T17:00:00.000Z";
    const formatted = formatDate(iso);
    expect(formatted).toContain("Sat");
    expect(formatted).toContain("10");
  });

  it("formats session range with local GMT+8 / MYT timezone indicator", () => {
    const start = "2026-01-10T01:02:00.000Z";
    const end = "2026-01-10T03:02:00.000Z";
    const range = formatSessionRange(start, end);
    expect(range).toMatch(/9:02\s*[ap]m\s*[–-]\s*11:02\s*[ap]m/i);
    expect(range).toMatch(/GMT\+8|MYT/);
  });

  it("formats session long range with full day name and Malaysia hour", () => {
    const start = "2026-01-10T01:02:00.000Z";
    const end = "2026-01-10T03:02:00.000Z";
    const longRange = formatSessionRangeLong(start, end);
    expect(longRange).toContain("Saturday");
    expect(longRange).toMatch(/9:02\s*[ap]m\s*[–-]\s*11:02\s*[ap]m/i);
  });

  describe("NEGATIVE CONTROL", () => {
    it("MUST format UTC 01:02:00Z as 9:02 local Malaysia time, failing if treated as UTC", () => {
      // 2026-01-10T01:02:00.000Z:
      // In UTC: 1:02 am
      // In KL: 9:02 am
      const iso = "2026-01-10T01:02:00.000Z";
      const formatted = formatTime(iso);

      // Positive assertion: KL local hour 9
      expect(formatted.toLowerCase()).toBe("9:02 am");

      // Negative control: must NOT be UTC hour 1
      expect(formatted.toLowerCase()).not.toBe("1:02 am");
      expect(formatted).not.toBe("01:02");
    });
  });
});
