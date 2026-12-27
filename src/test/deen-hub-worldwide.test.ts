import { describe, expect, it } from "vitest";
import {
  DEFAULT_PRAYER_CITY_ID,
  QUICK_PRAYER_CITY_IDS,
  cityDisplayName,
  findCityForTimezone,
  getPrayerCity,
  normalizePrayerSearch,
  searchPrayerCities,
} from "@/lib/prayer-cities";
import {
  addDaysYmd,
  describePrayerSource,
  formatCountdownParts,
  formatWallClockTime,
  nextPrayerSlot,
  normalizeHm,
  zonedDateTimeToUtcMs,
} from "@/lib/city-prayer-time";
import { parseJakimRowDate } from "@/lib/prayer-reference";

const slots = [
  { key: "fajr" as const, time: "05:00" },
  { key: "dhuhr" as const, time: "12:15" },
  { key: "asr" as const, time: "15:30" },
  { key: "maghrib" as const, time: "18:05" },
  { key: "isha" as const, time: "19:30" },
];

describe("prayer cities", () => {
  it("covers the required world cities with their own IANA timezone", () => {
    const required: Array<[string, string]> = [
      ["kuala-lumpur", "Asia/Kuala_Lumpur"],
      ["cairo", "Africa/Cairo"],
      ["makkah", "Asia/Riyadh"],
      ["london", "Europe/London"],
      ["tokyo", "Asia/Tokyo"],
      ["new-york", "America/New_York"],
      ["sao-paulo", "America/Sao_Paulo"],
    ];
    for (const [id, tz] of required) {
      const city = getPrayerCity(id);
      expect(city, id).not.toBeNull();
      expect(city?.timezone).toBe(tz);
    }
    expect(DEFAULT_PRAYER_CITY_ID).toBe("kuala-lumpur");
    expect(QUICK_PRAYER_CITY_IDS).toContain("cairo");
    expect(QUICK_PRAYER_CITY_IDS).toContain("makkah");
    expect(QUICK_PRAYER_CITY_IDS).toContain("sao-paulo");
  });

  it("finds a city by its own timezone", () => {
    expect(findCityForTimezone("Asia/Kuala_Lumpur")?.id).toBe("kuala-lumpur");
    expect(findCityForTimezone("Europe/London")?.id).toBe("london");
    expect(findCityForTimezone("Nowhere/Nothing")).toBeNull();
  });

  it("searches in English, Arabic and by country", () => {
    expect(searchPrayerCities("cairo")[0]?.id).toBe("cairo");
    expect(searchPrayerCities("القاهرة")[0]?.id).toBe("cairo");
    expect(searchPrayerCities("مكة")[0]?.id).toBe("makkah");
    expect(searchPrayerCities("Mecca")[0]?.id).toBe("makkah");
    const malaysia = searchPrayerCities("malaysia", 25).map((c) => c.id);
    expect(malaysia).toContain("kuala-lumpur");
    expect(malaysia).not.toContain("london");
    const egypt = searchPrayerCities("مصر", 25).map((c) => c.id);
    expect(egypt).toContain("cairo");
    expect(normalizePrayerSearch("  القــاهرة " )).toBe("القاهره");
  });

  it("formats the selected city name in the reader's language", () => {
    const cairo = getPrayerCity("cairo")!;
    expect(cityDisplayName(cairo, "en")).toBe("Cairo, Egypt");
    expect(cityDisplayName(cairo, "ar")).toContain("القاهرة");
  });
});

describe("timezone + DST conversion", () => {
  it("uses the city timezone, including DST switches", () => {
    // London: GMT in winter, BST (+1) in summer.
    expect(zonedDateTimeToUtcMs("2026-12-27", "05:30", "Europe/London")).toBe(Date.UTC(2026, 11, 27, 5, 30));
    expect(zonedDateTimeToUtcMs("2026-07-01", "05:30", "Europe/London")).toBe(Date.UTC(2026, 6, 1, 4, 30));
    // The day the UK clocks go forward (29 March 2026): 05:30 local is 04:30Z.
    expect(zonedDateTimeToUtcMs("2026-03-29", "05:30", "Europe/London")).toBe(Date.UTC(2026, 2, 29, 4, 30));
    // New York: EST (-5) in January, EDT (-4) in July.
    expect(zonedDateTimeToUtcMs("2026-01-15", "13:00", "America/New_York")).toBe(Date.UTC(2026, 0, 15, 18, 0));
    expect(zonedDateTimeToUtcMs("2026-07-01", "13:00", "America/New_York")).toBe(Date.UTC(2026, 6, 1, 17, 0));
    // Kuala Lumpur has no DST (+8 all year).
    expect(zonedDateTimeToUtcMs("2026-12-27", "13:00", "Asia/Kuala_Lumpur")).toBe(Date.UTC(2026, 11, 27, 5, 0));
  });
});

describe("next prayer + countdown", () => {
  it("picks the next prayer strictly after now", () => {
    const now = Date.UTC(2026, 11, 27, 13, 0); // 13:00 UTC
    const hit = nextPrayerSlot({ nowMs: now, tz: "UTC", todayDate: "2026-12-27", today: slots });
    expect(hit?.key).toBe("asr");
    expect(hit?.time).toBe("15:30");
    expect(hit?.isTomorrow).toBe(false);
    expect(hit?.atMs).toBe(Date.UTC(2026, 11, 27, 15, 30));
  });

  it("rolls over to tomorrow's Fajr after Isha", () => {
    const now = Date.UTC(2026, 11, 27, 20, 0);
    const hit = nextPrayerSlot({
      nowMs: now,
      tz: "UTC",
      todayDate: "2026-12-27",
      today: slots,
      tomorrowFajr: { date: "2026-12-28", time: "05:05" },
    });
    expect(hit?.key).toBe("fajr");
    expect(hit?.isTomorrow).toBe(true);
    expect(hit?.atMs).toBe(Date.UTC(2026, 11, 28, 5, 5));
  });

  it("splits a countdown into hours, minutes and seconds", () => {
    expect(formatCountdownParts(2 * 3600000 + 14 * 60000 + 5000)).toMatchObject({ h: 2, m: 14, s: 5 });
    expect(formatCountdownParts(-50)).toMatchObject({ totalSeconds: 0, h: 0, m: 0, s: 0 });
    expect(addDaysYmd("2026-12-31", 1)).toBe("2027-01-01");
  });

  it("formats wall-clock times and normalises upstream strings", () => {
    expect(normalizeHm("5:07 (BST)")).toBe("05:07");
    expect(normalizeHm("fajr", "--:--")).toBe("--:--");
    expect(formatWallClockTime("05:07", "en")).toMatch(/5:07/);
  });
});

  it("parses JAKIM dates written with Malay month names", () => {
    expect(parseJakimRowDate("27-Dis-2026")).toBe("2026-12-27");
    expect(parseJakimRowDate("01-Mac-2026")).toBe("2026-03-01");
    expect(parseJakimRowDate("15-Ogo-2026")).toBe("2026-08-15");
    expect(parseJakimRowDate("27-Dec-2026")).toBe("2026-12-27");
    expect(parseJakimRowDate("not-a-date")).toBeNull();
  });
});

describe("prayer source labels", () => {
  it("names official authorities and never calls a calculated result official", () => {
    const jakim = describePrayerSource({
      authority: "official",
      methodName: "JAKIM e-Solat",
      officialLabel: "JAKIM e-Solat · zone WLY01",
    });
    expect(jakim.label).toBe("JAKIM e-Solat · zone WLY01");
    expect(jakim.url).toContain("e-solat.gov.my");

    const calculated = describePrayerSource({
      authority: "calculated",
      methodName: "Egyptian General Authority of Survey",
    });
    expect(calculated.label).toContain("Calculated");
    expect(calculated.label.toLowerCase()).not.toContain("official");
    expect(calculated.url).toContain("aladhan.com");
  });
});
