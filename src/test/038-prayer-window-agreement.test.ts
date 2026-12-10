import { describe, expect, it } from "vitest";
import { collectSessionPrayerPills } from "@/components/sessions/SessionPrayerWindowPills";
import { selectSessionWindowPrayer } from "@/lib/prayer-next";
import { sessionPrayerWindow } from "@/lib/prayer-window";

/**
 * One session page, two surfaces, one answer.
 *
 * The strip (collectSessionPrayerPills) and the card (selectSessionWindowPrayer)
 * must name the same prayer for the same session. They did not before: the
 * strip used a +-30min window and the card looked 6h back, so a 9pm kickoff
 * with Isha at 8:21pm showed Isha on the card and "no prayer times" on the
 * strip. This is the ordinary evening the product exists for.
 */

const MIN = 60_000;
const TZ = "Asia/Kuala_Lumpur";
const DAY = "2026-12-12";
// 21:00 and 23:00 on 2026-12-12 in Asia/Kuala_Lumpur (UTC+8).
const KICKOFF = Date.UTC(2026, 11, 12, 13, 0, 0);
const END = Date.UTC(2026, 11, 12, 15, 0, 0);

const ishaDay = {
  date: DAY,
  timezone: TZ,
  prayers: [
    { key: "fajr", label: "Fajr", time: "05:47" },
    { key: "dhuhr", label: "Dhuhr", time: "13:08" },
    { key: "asr", label: "Asr", time: "16:22" },
    { key: "maghrib", label: "Maghrib", time: "19:03" },
    { key: "isha", label: "Isha", time: "20:21" },
  ],
};

function pillsForSession() {
  const { start, end } = sessionPrayerWindow(KICKOFF, END);
  return collectSessionPrayerPills({
    days: [ishaDay],
    windowStart: start,
    windowEnd: end,
    fallbackTimezone: TZ,
  });
}

describe("session prayer window", () => {
  it("reaches 120 minutes back from kickoff and 30 minutes past the end", () => {
    const { start, end } = sessionPrayerWindow(KICKOFF, END);
    expect(KICKOFF - start).toBe(120 * MIN);
    expect(end - END).toBe(30 * MIN);
  });

  it("treats a missing end as kickoff, so the window still has a shape", () => {
    const { start, end } = sessionPrayerWindow(KICKOFF, Number.NaN);
    expect(KICKOFF - start).toBe(120 * MIN);
    expect(end - KICKOFF).toBe(30 * MIN);
  });

  it("strip and card name the same prayer for a 9pm kickoff with Isha at 8:21pm", () => {
    const pills = pillsForSession();
    const strip = pills.filter((p) => p.key === "isha");
    expect(strip).toHaveLength(1);

    // The card selector works on {dt} candidates; the strip hands back {at}.
    const candidates = pills.map((p) => ({ key: p.key, at: p.at, dt: p.at }));
    const card = selectSessionWindowPrayer(candidates, KICKOFF, END);
    expect(card).not.toBeNull();
    expect(card?.relation).toBe("before");
    expect(card?.minutesGap).toBe(39);

    // The assertion that would have caught the original bug: both surfaces
    // answer with the same prayer, not merely with some prayer.
    expect(card?.candidate.key).toBe(strip[0].key);
    expect(card?.candidate.dt).toBe(strip[0].at);
  });

  it("includes a prayer 100 minutes before kickoff", () => {
    const { start, end } = sessionPrayerWindow(KICKOFF, END);
    const dt = KICKOFF - 100 * MIN;
    expect(dt).toBeGreaterThanOrEqual(start);
    expect(dt).toBeLessThanOrEqual(end);
  });

  it("excludes a prayer 130 minutes before kickoff", () => {
    const { start } = sessionPrayerWindow(KICKOFF, END);
    const dt = KICKOFF - 130 * MIN;
    expect(dt).toBeLessThan(start);
  });

  it("includes a prayer 25 minutes after the end and excludes one 35 minutes after", () => {
    const { end } = sessionPrayerWindow(KICKOFF, END);
    expect(END + 25 * MIN).toBeLessThanOrEqual(end);
    expect(END + 35 * MIN).toBeGreaterThan(end);
  });

  it("card selects a prayer inside the session ahead of one just before it", () => {
    const { start } = sessionPrayerWindow(KICKOFF, END);
    const before = { key: "isha", dt: KICKOFF - 39 * MIN };
    const during = { key: "isha", dt: KICKOFF + 40 * MIN };
    const picked = selectSessionWindowPrayer([before, during], KICKOFF, END);
    expect(picked?.relation).toBe("during");
    expect(picked?.candidate.dt).toBeGreaterThanOrEqual(start);
  });
});
