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
  resolveMalaysianState,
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
  it("Diyanet method label uses generic 'Diyanet method' wording (never claims official)", () => {
    // UI renders `Calculation reference · <name>`; the name must not embed
    // an authority claim like "Diyanet Turkey official".
    const m = resolvePrayerMethod(41.0082, 28.9784);
    expect(m.name).toBe("Diyanet method");
    expect(m.name.toLowerCase()).not.toContain("official");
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
  it("inland Pahang coord resolves to its true state zone, NOT a cross-state leak", () => {
    // 4.5,102.5 is inland Pahang (Jerantut district — verified by
    // point-in-polygon against the authoritative JAKIM district geojson). A
    // naive nearest-centroid handed this point Terengganu's TRG03 (~70km) — a
    // wrong-STATE zone. The state guard resolves the state (Pahang) first, then
    // the nearest zone within it → PHG03. Showing the real in-state gazetted
    // zone is more precise than both the old null and the cross-state leak.
    expect(resolveJakimZone(4.5, 102.5)?.code).toBe("PHG03");
  });

  it("state guard fixes cross-state / cross-zone leaks for real cities", () => {
    // Ipoh sits close to the PRK01/PRK02 centroid boundary; the state guard +
    // official-verified centroid list keeps it in PRK02 (Ipoh, Batu Gajah,
    // Kampar) — the correct gazetted zone. (Notably, the third-party district
    // geojson mis-maps Ipoh's Kinta district to PRK01, which is exactly why we
    // do not adopt its per-district codes — see prayer-jakim-states.data.ts.)
    expect(resolveJakimZone(4.5975, 101.0901)?.code).toBe("PRK02"); // Ipoh
    expect(resolveJakimZone(3.5232, 101.9058)?.code).toBe("PHG04"); // Bentong
    expect(resolveJakimZone(2.9264, 101.6964)?.code).toBe("WLY01"); // Putrajaya (enclave in Selangor)
    expect(resolveJakimZone(5.28, 115.24)?.code).toBe("WLY02"); // Labuan (fallback path)
  });

  it("resolveMalaysianState detects the enclave FT over the surrounding state", () => {
    // KL/Putrajaya are holes cut out of Selangor, so a KL point must resolve to
    // the federal territory, never Selangor.
    expect(resolveMalaysianState(3.139, 101.6869)).toBe("KUL");
    expect(resolveMalaysianState(2.9264, 101.6964)).toBe("PJY");
    expect(resolveMalaysianState(4.5, 102.5)).toBe("PHG");
    expect(resolveMalaysianState(13.7563, 100.5018)).toBeNull(); // Bangkok — no state
  });

  it("returns null for a truly out-of-Malaysia coord (Bangkok)", () => {
    expect(resolveJakimZone(13.7563, 100.5018)).toBeNull();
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
      Fajr: "05:44",
      Dhuhr: "13:12",
      Asr: "16:37",
      Maghrib: "19:12",
      Isha: "20:25",
    });
  });
  it("returns null when a field is missing", () => {
    expect(extractMuisRow({ Subuh: "05:44 AM" })).toBeNull();
    expect(extractMuisRow(null)).toBeNull();
  });
  it("normalizes 12 AM → 00, 12 PM → 12", () => {
    const row = {
      Fajr: "12:05 AM",
      Dhuhr: "12:00 PM",
      Asr: "03:00 PM",
      Maghrib: "07:00 PM",
      Isha: "08:00 PM",
    };
    expect(extractMuisRow(row)).toEqual({
      Fajr: "00:05",
      Dhuhr: "12:00",
      Asr: "15:00",
      Maghrib: "19:00",
      Isha: "20:00",
    });
  });
});

describe("chooseJakimPeriod / daysBetweenYmd — window selection", () => {
  it("today → week", () => {
    expect(chooseJakimPeriod("2025-06-15", "2025-06-15")).toBe("week");
  });
  it("today + 6 → week (boundary)", () => {
    expect(chooseJakimPeriod("2025-06-15", "2025-06-21")).toBe("week");
  });
  it("today + 7 → month (just outside week)", () => {
    expect(chooseJakimPeriod("2025-06-15", "2025-06-22")).toBe("month");
  });
  it("today + 30 → month", () => {
    expect(chooseJakimPeriod("2025-06-15", "2025-07-15")).toBe("month");
  });
  it("past date → month (never guesses)", () => {
    expect(chooseJakimPeriod("2025-06-15", "2025-06-01")).toBe("month");
  });
  it("crosses month boundary correctly", () => {
    expect(daysBetweenYmd("2025-01-30", "2025-02-05")).toBe(6);
    expect(chooseJakimPeriod("2025-01-30", "2025-02-05")).toBe("week");
    expect(chooseJakimPeriod("2025-01-30", "2025-02-06")).toBe("month");
  });
  it("crosses year boundary correctly", () => {
    expect(daysBetweenYmd("2025-12-30", "2026-01-05")).toBe(6);
    expect(chooseJakimPeriod("2025-12-30", "2026-01-05")).toBe("week");
    expect(chooseJakimPeriod("2025-12-30", "2026-01-15")).toBe("month");
  });
});

describe("selectJakimRowForDate — far-future / beyond-window", () => {
  it("returns null when target is beyond a week=7 payload (caller falls back to calculated)", () => {
    const weekRows = Array.from({ length: 7 }, (_, i) => ({
      date: `${String(15 + i).padStart(2, "0")}-Jun-2025`,
      fajr: `05:${40 + i}:00`,
    }));
    // 22-Jun-2025 is day 8; not in a week payload starting 15-Jun.
    expect(selectJakimRowForDate(weekRows, "2025-06-22")).toBeNull();
  });
  it("finds the target row in a month=30 payload for a far-future date", () => {
    const monthRows = Array.from({ length: 30 }, (_, i) => ({
      date: `${String(1 + i).padStart(2, "0")}-Jun-2025`,
      fajr: `05:${String((40 + i) % 60).padStart(2, "0")}:00`,
    }));
    const row = selectJakimRowForDate(monthRows, "2025-06-25");
    expect(row?.fajr).toBe("05:04:00");
  });
});

describe("resolveDiyanetDistrict — coordinate boxes", () => {
  it("resolves Istanbul (European) coord", () => {
    expect(resolveDiyanetDistrict(41.0082, 28.9784)?.id).toBe("9541");
  });
  it("resolves Kadıköy (Asian) coord", () => {
    expect(resolveDiyanetDistrict(40.99, 29.05)?.id).toBe("9542");
  });
  it("resolves Ankara Çankaya coord", () => {
    expect(resolveDiyanetDistrict(39.92, 32.85)?.id).toBe("9206");
  });
  it("returns null for rural Anatolia (never guesses)", () => {
    expect(resolveDiyanetDistrict(39.0, 35.5)).toBeNull();
  });
  it("returns null for Athens (outside TR entirely)", () => {
    expect(resolveDiyanetDistrict(37.98, 23.72)).toBeNull();
  });
});

describe("Diyanet row parsing", () => {
  it("parses ezanvakti DD.MM.YYYY dates", () => {
    expect(parseDiyanetRowDate("15.06.2025")).toBe("2025-06-15");
    expect(parseDiyanetRowDate("01.01.2026")).toBe("2026-01-01");
  });
  it("rejects malformed shapes", () => {
    expect(parseDiyanetRowDate("2025-06-15")).toBeNull();
    expect(parseDiyanetRowDate(null)).toBeNull();
    expect(parseDiyanetRowDate(42)).toBeNull();
  });
  it("selects a Diyanet row by target date", () => {
    const rows = [
      {
        MiladiTarihKisa: "14.06.2025",
        Imsak: "03:23",
        Ogle: "13:12",
        Ikindi: "17:12",
        Aksam: "20:39",
        Yatsi: "22:33",
      },
      {
        MiladiTarihKisa: "15.06.2025",
        Imsak: "03:23",
        Ogle: "13:13",
        Ikindi: "17:12",
        Aksam: "20:40",
        Yatsi: "22:34",
      },
    ];
    const picked = selectDiyanetRowForDate(rows, "2025-06-15");
    expect(picked?.Ogle).toBe("13:13");
  });
  it("returns null when target date is outside the returned window", () => {
    const rows = [
      {
        MiladiTarihKisa: "14.06.2025",
        Imsak: "03:23",
        Ogle: "13:12",
        Ikindi: "17:12",
        Aksam: "20:39",
        Yatsi: "22:33",
      },
    ];
    expect(selectDiyanetRowForDate(rows, "2025-12-01")).toBeNull();
    expect(selectDiyanetRowForDate(null, "2025-06-14")).toBeNull();
  });
  it("extracts and normalizes a valid Diyanet row", () => {
    const row = {
      MiladiTarihKisa: "15.06.2025",
      Imsak: "03:23",
      Ogle: "13:12",
      Ikindi: "17:12",
      Aksam: "20:39",
      Yatsi: "22:33",
    };
    expect(extractDiyanetRow(row)).toEqual({
      Fajr: "03:23",
      Dhuhr: "13:12",
      Asr: "17:12",
      Maghrib: "20:39",
      Isha: "22:33",
    });
  });
  it("returns null when any field is missing (never guesses)", () => {
    expect(extractDiyanetRow({ MiladiTarihKisa: "15.06.2025", Imsak: "03:23" })).toBeNull();
    expect(extractDiyanetRow(null)).toBeNull();
  });
});

describe("official-vs-calculated route selection (coordinate-only)", () => {
  it("KL → JAKIM zone resolved, MUIS/Diyanet not", () => {
    const lat = 3.139,
      lng = 101.6869;
    expect(resolveJakimZone(lat, lng)?.code).toBe("WLY01");
    expect(isLikelySingapore(lat, lng)).toBe(false);
    expect(resolveDiyanetDistrict(lat, lng)).toBeNull();
  });
  it("Singapore → MUIS resolved, JAKIM/Diyanet not", () => {
    const lat = 1.3521,
      lng = 103.8198;
    expect(resolveJakimZone(lat, lng)).toBeNull();
    expect(isLikelySingapore(lat, lng)).toBe(true);
    expect(resolveDiyanetDistrict(lat, lng)).toBeNull();
  });
  it("Istanbul → Diyanet resolved, JAKIM/MUIS not", () => {
    const lat = 41.0082,
      lng = 28.9784;
    expect(resolveJakimZone(lat, lng)).toBeNull();
    expect(isLikelySingapore(lat, lng)).toBe(false);
    expect(resolveDiyanetDistrict(lat, lng)?.id).toBe("9541");
  });
  it("unmapped coord → calculated fallback only", () => {
    // Middle of the Atlantic — no authority, no zone.
    const lat = -30,
      lng = -20;
    expect(resolveJakimZone(lat, lng)).toBeNull();
    expect(isLikelySingapore(lat, lng)).toBe(false);
    expect(resolveDiyanetDistrict(lat, lng)).toBeNull();
    // ...and the calculated method still resolves.
    expect(resolvePrayerMethod(lat, lng).id).toBe(3);
  });
});

describe("midnight-boundary date selection across authorities", () => {
  it("Asia/Kuala_Lumpur session at 23:30 UTC → next-day KL date is what we pass to JAKIM", () => {
    const startAt = new Date("2025-06-15T23:30:00Z"); // 07:30 next day in KL
    expect(localDateInTz(startAt, "Asia/Kuala_Lumpur")).toBe("2025-06-16");
  });
  it("Asia/Singapore session at 16:00 UTC → same-day SG date to MUIS", () => {
    const startAt = new Date("2025-06-15T16:00:00Z"); // 00:00 next day SG
    // 16:00 UTC = 00:00 SG → next day per SG local calendar.
    expect(localDateInTz(startAt, "Asia/Singapore")).toBe("2025-06-16");
  });
  it("Europe/Istanbul session at 22:00 UTC → next-day TR date to Diyanet", () => {
    // Turkey is UTC+3 year-round → 22:00 UTC = 01:00 next day.
    const startAt = new Date("2025-06-15T22:00:00Z");
    expect(localDateInTz(startAt, "Europe/Istanbul")).toBe("2025-06-16");
  });
  it("Europe/Istanbul session at 20:00 UTC → still same TR day", () => {
    const startAt = new Date("2025-06-15T20:00:00Z"); // 23:00 TR
    expect(localDateInTz(startAt, "Europe/Istanbul")).toBe("2025-06-15");
  });
});
