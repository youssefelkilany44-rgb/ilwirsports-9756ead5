import { describe, expect, it } from "vitest";
import {
  chooseJakimPeriod,
  daysBetweenYmd,
  isLikelySingapore,
  isValidIanaTimezone,
  localDateInTz,
  parseJakimRowDate,
  resolveDiyanetDistrict,
  resolveJakimZone,
  resolvePrayerMethod,
  selectJakimRowForDate,
} from "@/lib/prayer-reference";
import { extractMuisRow } from "@/lib/prayer-muis.functions";
import {
  extractDiyanetRow,
  parseDiyanetRowDate,
  selectDiyanetRowForDate,
} from "@/lib/prayer-diyanet.functions";

describe("resolvePrayerMethod — regional selection", () => {
  it("returns JAKIM method (17) for peninsular Malaysia (KL)", () => {
    expect(resolvePrayerMethod(3.139, 101.6869).id).toBe(17);
  });
  it("returns MUIS Singapore method (11) for central Singapore", () => {
    // Note: Singapore box sits inside broader Indonesia box; SG entry precedes
    // ID in REGION_METHODS so it should win.
    expect(resolvePrayerMethod(1.3521, 103.8198).id).toBe(11);
  });
  it("returns Diyanet method (13) for Istanbul", () => {
    expect(resolvePrayerMethod(41.0082, 28.9784).id).toBe(13);
  });
  it("returns Umm al-Qura (4) for Makkah", () => {
    expect(resolvePrayerMethod(21.4225, 39.8262).id).toBe(4);
  });
  it("falls back to Muslim World League (3) outside all boxes", () => {
    // Middle of South Atlantic — no region.
    expect(resolvePrayerMethod(-30, -20).id).toBe(3);
  });
});

describe("resolveJakimZone — coordinate boxes", () => {
  it("resolves KL to WLY01", () => {
    expect(resolveJakimZone(3.139, 101.6869)?.code).toBe("WLY01");
  });
  it("resolves Johor Bahru to JHR02", () => {
    expect(resolveJakimZone(1.4927, 103.7414)?.code).toBe("JHR02");
  });
  it("resolves Kota Kinabalu to SBH07", () => {
    expect(resolveJakimZone(5.9804, 116.0735)?.code).toBe("SBH07");
  });
  it("returns null for unmapped rural coord in Malaysia (never guesses)", () => {
    // Middle of Taman Negara — inside the calculated method box for MY but
    // outside every mapped JAKIM metro box.
    expect(resolveJakimZone(4.5, 102.5)).toBeNull();
  });
  it("returns null for Singapore", () => {
    expect(resolveJakimZone(1.3521, 103.8198)).toBeNull();
  });
});

describe("isLikelySingapore", () => {
  it("matches central Singapore", () => {
    expect(isLikelySingapore(1.3521, 103.8198)).toBe(true);
  });
  it("rejects nearby Johor Bahru", () => {
    expect(isLikelySingapore(1.4927, 103.7414)).toBe(false);
  });
});

describe("isValidIanaTimezone", () => {
  it("accepts Asia/Kuala_Lumpur", () => {
    expect(isValidIanaTimezone("Asia/Kuala_Lumpur")).toBe(true);
  });
  it("accepts Asia/Singapore", () => {
    expect(isValidIanaTimezone("Asia/Singapore")).toBe(true);
  });
  it("rejects garbage", () => {
    expect(isValidIanaTimezone("Not/AReal_Zone")).toBe(false);
    expect(isValidIanaTimezone(null)).toBe(false);
    expect(isValidIanaTimezone("")).toBe(false);
  });
});

describe("localDateInTz — midnight boundary", () => {
  it("2025-06-15 23:30 UTC → 2025-06-16 in Asia/Kuala_Lumpur (UTC+8)", () => {
    // 23:30 UTC = 07:30 next day KL.
    const d = new Date("2025-06-15T23:30:00Z");
    expect(localDateInTz(d, "Asia/Kuala_Lumpur")).toBe("2025-06-16");
  });
  it("2025-06-15 15:00 UTC → 2025-06-15 in Asia/Singapore", () => {
    // 15:00 UTC = 23:00 same day SG.
    const d = new Date("2025-06-15T15:00:00Z");
    expect(localDateInTz(d, "Asia/Singapore")).toBe("2025-06-15");
  });
  it("2025-01-01 00:30 UTC → 2025-01-01 08:30 in Asia/Kuala_Lumpur → date 2025-01-01", () => {
    const d = new Date("2025-01-01T00:30:00Z");
    expect(localDateInTz(d, "Asia/Kuala_Lumpur")).toBe("2025-01-01");
  });
  it("2024-12-31 17:00 UTC crosses into new year in KL", () => {
    // 17:00 UTC Dec 31 = 01:00 Jan 1 KL.
    const d = new Date("2024-12-31T17:00:00Z");
    expect(localDateInTz(d, "Asia/Kuala_Lumpur")).toBe("2025-01-01");
  });
});

describe("parseJakimRowDate / selectJakimRowForDate", () => {
  it("parses e-Solat format", () => {
    expect(parseJakimRowDate("01-Jan-2025")).toBe("2025-01-01");
    expect(parseJakimRowDate("15-Jun-2025")).toBe("2025-06-15");
  });
  it("returns null on malformed input", () => {
    expect(parseJakimRowDate("2025-01-01")).toBeNull();
    expect(parseJakimRowDate(null)).toBeNull();
    expect(parseJakimRowDate(42)).toBeNull();
  });
  it("selects the row matching a target Asia/KL date", () => {
    const rows = [
      { date: "14-Jun-2025", fajr: "05:44:00" },
      { date: "15-Jun-2025", fajr: "05:44:00" },
      { date: "16-Jun-2025", fajr: "05:45:00" },
    ];
    expect(selectJakimRowForDate(rows, "2025-06-16")?.fajr).toBe("05:45:00");
  });
  it("returns null when target date is outside the window", () => {
    const rows = [{ date: "14-Jun-2025" }, { date: "15-Jun-2025" }];
    expect(selectJakimRowForDate(rows, "2025-07-01")).toBeNull();
    expect(selectJakimRowForDate(null, "2025-07-01")).toBeNull();
    expect(selectJakimRowForDate([], "2025-07-01")).toBeNull();
  });
});

describe("extractMuisRow — defensive shape parsing", () => {
  it("handles Malay key names + 12h AM/PM", () => {
    const row = {
      Subuh: "05:44 AM",
      Zohor: "01:12 PM",
      Asar: "04:37 PM",
      Maghrib: "07:12 PM",
      Isyak: "08:25 PM",
    };
    expect(extractMuisRow(row)).toEqual({
      Fajr: "05:44",
      Dhuhr: "13:12",
      Asr: "16:37",
      Maghrib: "19:12",
      Isha: "20:25",
    });
  });
  it("handles English key names + 24h", () => {
    const row = { Fajr: "05:44", Dhuhr: "13:12", Asr: "16:37", Maghrib: "19:12", Isha: "20:25" };
    expect(extractMuisRow(row)).toEqual({
      Fajr: "05:44", Dhuhr: "13:12", Asr: "16:37", Maghrib: "19:12", Isha: "20:25",
    });
  });
  it("returns null when a field is missing", () => {
    expect(extractMuisRow({ Subuh: "05:44 AM" })).toBeNull();
    expect(extractMuisRow(null)).toBeNull();
  });
  it("normalizes 12 AM → 00, 12 PM → 12", () => {
    const row = {
      Fajr: "12:05 AM", Dhuhr: "12:00 PM", Asr: "03:00 PM",
      Maghrib: "07:00 PM", Isha: "08:00 PM",
    };
    expect(extractMuisRow(row)).toEqual({
      Fajr: "00:05", Dhuhr: "12:00", Asr: "15:00", Maghrib: "19:00", Isha: "20:00",
    });
  });
});
