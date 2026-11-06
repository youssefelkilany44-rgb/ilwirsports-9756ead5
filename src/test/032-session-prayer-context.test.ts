import { describe, expect, it } from "vitest";
import { selectSessionWindowPrayer } from "@/lib/prayer-next";

const minute = 60_000;
const kickoff = Date.UTC(2026, 10, 11, 13, 0); // 9 PM MYT
const end = kickoff + 120 * minute;

describe("venue-local session prayer selection (independent of RSVP reminder)", () => {
  const p = (name: string, dt: number) => ({ name, dt });

  it("prioritizes a prayer DURING the session over an earlier prayer", () => {
    const result = selectSessionWindowPrayer(
      [p("Isha", kickoff - 50 * minute), p("Other", kickoff + 40 * minute)],
      kickoff,
      end,
    );
    expect(result).toMatchObject({
      candidate: { name: "Other" },
      relation: "during",
      minutesGap: 40,
    });
  });

  it("uses closest verified prayer before kickoff when no prayer falls during", () => {
    const result = selectSessionWindowPrayer(
      [
        p("Dhuhr", kickoff - 8 * 3_600_000),
        p("Maghrib", kickoff - 100 * minute),
        p("Isha", kickoff - 50 * minute),
      ],
      kickoff,
      end,
    );
    expect(result).toMatchObject({
      candidate: { name: "Isha" },
      relation: "before",
      minutesGap: 50,
    });
  });

  it("chooses an upcoming prayer after the session when there is none nearby before or during", () => {
    const result = selectSessionWindowPrayer([p("Fajr", end + 35 * minute)], kickoff, end);
    expect(result).toMatchObject({
      candidate: { name: "Fajr" },
      relation: "after",
      minutesGap: 35,
    });
  });

  it("supports overnight sessions with a correctly resolved next-day timestamp", () => {
    const nightKickoff = Date.UTC(2026, 10, 11, 15, 30); // 11:30 PM MYT
    const dawn = Date.UTC(2026, 10, 11, 18, 10); // 2:10 AM MYT next day
    const result = selectSessionWindowPrayer(
      [p("Fajr", dawn)],
      nightKickoff,
      nightKickoff + 4 * 3_600_000,
    );
    expect(result).toMatchObject({ relation: "during", minutesGap: 160 });
  });

  it("does not invent a distant prayer or a prayer with an invalid timestamp", () => {
    expect(selectSessionWindowPrayer([p("Fajr", end + 4 * 3_600_000)], kickoff, end)).toBeNull();
    expect(selectSessionWindowPrayer([p("Isha", Number.NaN)], kickoff, end)).toBeNull();
    expect(selectSessionWindowPrayer([], kickoff, end)).toBeNull();
  });
});
