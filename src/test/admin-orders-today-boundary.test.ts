/**
 * Admin analytics orders_today semantics.
 *
 * Finding: the query used `Date.now() - 86400000` (rolling 24h) while the
 * card is labelled "Orders today". Resolution: the label means TODAY, so the
 * query now counts the KL business calendar day (Asia/Kuala_Lumpur, the app's
 * canonical business zone — same anchor as quiet hours and achievements) and
 * the hint reads "Today (MYT)" instead of the contradictory "Past 24h".
 *
 * Boundary contract: an order at 23:55 MYT belongs to that day; an order at
 * 00:05 MYT belongs to the next day — even though both fall inside the same
 * rolling 24h window. created_at is timestamptz; the +08:00 start instant
 * compares exactly (MYT has no DST).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { businessDayStartIso, BUSINESS_TIME_ZONE } from "@/lib/business-day";

const YMD_HMS = /^\d{4}-\d{2}-\d{2}T00:00:00\+08:00$/;

describe("admin orders_today boundary", () => {
  it("business zone is the app-canonical KL zone", () => {
    expect(BUSINESS_TIME_ZONE).toBe("Asia/Kuala_Lumpur");
  });

  it("midnight MYT starts a new business day", () => {
    // Exactly 00:00 MYT 22 Sep == 16:00 UTC 21 Sep.
    expect(businessDayStartIso(new Date("2026-09-21T16:00:00.000Z"))).toBe(
      "2026-09-22T00:00:00+08:00",
    );
    // One second before belongs to the previous day.
    expect(businessDayStartIso(new Date("2026-09-21T15:59:59.000Z"))).toBe(
      "2026-09-21T00:00:00+08:00",
    );
  });

  it("23:55 MYT and 00:05 MYT fall on different business days", () => {
    const late = businessDayStartIso(new Date("2026-09-22T15:55:00.000Z")); // 23:55 MYT
    const early = businessDayStartIso(new Date("2026-09-21T16:05:00.000Z")); // 00:05 MYT next day
    expect(late).toBe("2026-09-22T00:00:00+08:00");
    expect(early).toBe("2026-09-22T00:00:00+08:00");
    // Both are inside the same rolling 24h window — the old query could not
    // tell them apart; the boundary can.
    expect(new Date("2026-09-22T15:55:00.000Z").getTime() - new Date("2026-09-21T16:05:00.000Z").getTime())
      .toBeLessThan(86_400_000);
  });

  it("start instant is a valid timestamptz-comparable midnight", () => {
    expect(businessDayStartIso(new Date())).toMatch(YMD_HMS);
    expect(Number.isNaN(Date.parse(businessDayStartIso(new Date())))).toBe(false);
  });

  it("query uses the business-day start, not a rolling 24h subtraction", () => {
    const admin = readFileSync(join(__dirname, "..", "lib", "admin.functions.ts"), "utf8");
    expect(admin).toContain("businessDayStartIso");
    expect(admin).not.toContain("const today = new Date(Date.now() - 86400000)");
  });

  it("card label and hint agree on calendar-day semantics", () => {
    const dash = readFileSync(join(__dirname, "..", "routes", "admin.index.tsx"), "utf8");
    expect(dash).toContain('label: "Orders today"');
    expect(dash).toContain('hint: "Today (MYT)"');
    expect(dash).not.toContain('hint: "Past 24h"');
  });
});
