import pathlib
import sys


def patch(path, edits):
    p = pathlib.Path(path)
    text = p.read_text(encoding="utf-8")
    for i, (old, new) in enumerate(edits):
        count = text.count(old)
        if count != 1:
            print(f"FAILED {path} edit {i}: occurrences={count} old={old[:140]!r}")
            sys.exit(1)
        text = text.replace(old, new, 1)
    p.write_text(text, encoding="utf-8")
    print(f"patched {path} ({len(edits)} edits)")


# 1) JAKIM e-Solat: fall back from a failing period to month/today
OLD_TRYJAKIM = """async function tryJakim(zoneCode: string, targetKl: string, signal?: AbortSignal) {
  const todayKl = localDateInTz(new Date(), "Asia/Kuala_Lumpur");
  const period = chooseJakimPeriod(todayKl, targetKl);
  const url = `https://www.e-solat.gov.my/index.php?r=esolatApi/takwimsolat&period=${period}&zone=${encodeURIComponent(zoneCode)}`;
  const j = await fetchJson(url, signal);
  if (j?.status !== "OK!") return null;
  const rows: any[] = Array.isArray(j?.prayerTime) ? j.prayerTime : [];
  const row = rows.find((r) => parseJakimRowDate(r?.date) === targetKl);
  if (!row) return null;
  const t: CanonicalTimings | null = (() => {
    const f = HHmm(row.fajr),
      sy = HHmm(row.syuruk),
      d = HHmm(row.dhuhr),
      a = HHmm(row.asr),
      m = HHmm(row.maghrib),
      i = HHmm(row.isha);
    if (!f || !d || !a || !m || !i) return null;
    return { Fajr: f, ...(sy ? { Syuruk: sy } : {}), Dhuhr: d, Asr: a, Maghrib: m, Isha: i };
  })();
  return t;
}"""

NEW_TRYJAKIM = """async function tryJakim(zoneCode: string, targetKl: string, signal?: AbortSignal) {
  const todayKl = localDateInTz(new Date(), "Asia/Kuala_Lumpur");
  const primary = chooseJakimPeriod(todayKl, targetKl);
  // e-Solat's period=week endpoint has been answering HTTP 500 while
  // period=today and period=month work. Try the chosen window first, then a
  // fallback window that also contains the target date so an official JAKIM
  // row is still served when one endpoint is down.
  const periods: string[] = primary === "week" ? ["week", "month", "today"] : ["month", "today"];
  for (const period of periods) {
    try {
      const url = `https://www.e-solat.gov.my/index.php?r=esolatApi/takwimsolat&period=${period}&zone=${encodeURIComponent(zoneCode)}`;
      const j = await fetchJson(url, signal);
      if (j?.status !== "OK!") continue;
      const rows: any[] = Array.isArray(j?.prayerTime) ? j.prayerTime : [];
      const row = rows.find((r) => parseJakimRowDate(r?.date) === targetKl);
      if (!row) continue;
      const f = HHmm(row.fajr),
        sy = HHmm(row.syuruk),
        d = HHmm(row.dhuhr),
        a = HHmm(row.asr),
        m = HHmm(row.maghrib),
        i = HHmm(row.isha);
      if (!f || !d || !a || !m || !i) continue;
      return { Fajr: f, ...(sy ? { Syuruk: sy } : {}), Dhuhr: d, Asr: a, Maghrib: m, Isha: i };
    } catch {
      continue;
    }
  }
  return null;
}"""

patch("src/lib/prayer-canonical.server.ts", [(OLD_TRYJAKIM, NEW_TRYJAKIM)])

# 2) JAKIM dates arrive with Malay month names (27-Dis-2026, Mac, Mei, Ogo, Okt)
OLD_MONTHS = """const MONTHS_3: Record<string, string> = {
  Jan: "01",
  Feb: "02",
  Mar: "03",
  Apr: "04",
  May: "05",
  Jun: "06",
  Jul: "07",
  Aug: "08",
  Sep: "09",
  Oct: "10",
  Nov: "11",
  Dec: "12",
};"""

NEW_MONTHS = """const MONTHS_3: Record<string, string> = {
  Jan: "01",
  Feb: "02",
  Mar: "03",
  Apr: "04",
  May: "05",
  Jun: "06",
  Jul: "07",
  Aug: "08",
  Sep: "09",
  Oct: "10",
  Nov: "11",
  Dec: "12",
  // Malay month abbreviations returned by e-Solat (lang=ms_my).
  Mac: "03",
  Mei: "05",
  Ogo: "08",
  Okt: "10",
  Dis: "12",
};"""

OLD_PARSE = "  const mm = MONTHS_3[m[2] as keyof typeof MONTHS_3];"
NEW_PARSE = """  const rawMonth = m[2];
  const mm =
    MONTHS_3[rawMonth as keyof typeof MONTHS_3] ??
    MONTHS_3[(rawMonth.charAt(0).toUpperCase() + rawMonth.slice(1).toLowerCase()) as keyof typeof MONTHS_3];"""

patch("src/lib/prayer-reference.ts", [(OLD_MONTHS, NEW_MONTHS), (OLD_PARSE, NEW_PARSE)])

# 3) High-latitude option 0 is AlAdhan's default (angle based), not "none"
OLD_NOTE = "Saved on this device. Official Malaysian (JAKIM) and Singapore (MUIS) timetables use the standard Asr; changing Asr or high-latitude switches to calculated times."
NEW_NOTE = "Saved on this device. Official Malaysian (JAKIM) and Singapore (MUIS) timetables use the standard Asr and no high-latitude rule; changing Asr or high-latitude switches to calculated times. When no rule is chosen, AlAdhan applies its default angle-based adjustment."

patch(
    "src/lib/i18n/domains/deen-hub.ts",
    [
        ('"deen.hub.settings.highLatitude.none": "None",', '"deen.hub.settings.highLatitude.none": "Default (AlAdhan)",'),
        ('"deen.hub.settings.highLatitude.none": "Tiada",', '"deen.hub.settings.highLatitude.none": "Lalai (AlAdhan)",'),
        ('"deen.hub.settings.highLatitude.none": "بدون",', '"deen.hub.settings.highLatitude.none": "الافتراضي (AlAdhan)",'),
        ('"deen.hub.settings.highLatitude.none": "Tidak ada",', '"deen.hub.settings.highLatitude.none": "Bawaan (AlAdhan)",'),
        ('"deen.hub.settings.highLatitude.none": "Yok",', '"deen.hub.settings.highLatitude.none": "Varsayılan (AlAdhan)",'),
        ('"deen.hub.settings.highLatitude.none": "کوئی نہیں",', '"deen.hub.settings.highLatitude.none": "ڈیفالٹ (AlAdhan)",'),
        ('"deen.hub.settings.highLatitude.none": "Aucun",', '"deen.hub.settings.highLatitude.none": "Par défaut (AlAdhan)",'),
        ('"deen.hub.settings.highLatitude.none": "无",', '"deen.hub.settings.highLatitude.none": "默认（AlAdhan）",'),
        ('"' + OLD_NOTE + '"', '"' + NEW_NOTE + '"'),
    ],
)

# 4) tests for Malay JAKIM month parsing
OLD_TEST_IMPORT = '} from "@/lib/city-prayer-time";'
NEW_TEST_IMPORT = '} from "@/lib/city-prayer-time";\nimport { parseJakimRowDate } from "@/lib/prayer-reference";'

OLD_TEST_END = '  it("names official authorities and never calls a calculated result official", () => {'
NEW_TEST_BLOCK = """  it("parses JAKIM dates written with Malay month names", () => {
    expect(parseJakimRowDate("27-Dis-2026")).toBe("2026-12-27");
    expect(parseJakimRowDate("01-Mac-2026")).toBe("2026-03-01");
    expect(parseJakimRowDate("15-Ogo-2026")).toBe("2026-08-15");
    expect(parseJakimRowDate("27-Dec-2026")).toBe("2026-12-27");
    expect(parseJakimRowDate("not-a-date")).toBeNull();
  });
});

describe("prayer source labels", () => {
  it("names official authorities and never calls a calculated result official", () => {"""

patch(
    "src/test/deen-hub-worldwide.test.ts",
    [
        (OLD_TEST_IMPORT, NEW_TEST_IMPORT),
        ('describe("prayer source labels", () => {\n' + OLD_TEST_END, NEW_TEST_BLOCK),
    ],
)
print("all v2 patches applied")
