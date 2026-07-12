/**
 * Batch 1E · MUIS contract tests.
 *
 * These freeze the shapes MUIS has publicly returned so that a silent
 * upstream schema change is caught by CI instead of by users. Fixtures are
 * hand-curated from observed MUIS payloads and stored inline (no network).
 * If MUIS changes their response shape, extractMuisRow either keeps parsing
 * (because we kept the key names) or these tests fail — never fall back to
 * fabricating timings.
 */
import { describe, expect, it } from "vitest";
import { extractMuisRow } from "@/lib/prayer-muis.functions";

// Fixture A — Malay keys, 12h AM/PM (the current published shape).
const FIXTURE_MALAY_12H = {
  Date: "15-06-2025",
  Hijri: "19 Zulhijjah 1446",
  Subuh: "05:44 AM",
  Syuruk: "07:04 AM",
  Zohor: "01:12 PM",
  Asar: "04:37 PM",
  Maghrib: "07:12 PM",
  Isyak: "08:25 PM",
};

// Fixture B — earlier-observed English/24h shape.
const FIXTURE_ENGLISH_24H = {
  date: "2025-06-15",
  Fajr: "05:44",
  Sunrise: "07:04",
  Dhuhr: "13:12",
  Asr: "16:37",
  Maghrib: "19:12",
  Isha: "20:25",
};

// Fixture C — array wrapper (some MUIS endpoints wrap in [ ... ]).
const FIXTURE_ARRAY_WRAPPED = [FIXTURE_MALAY_12H];

// Fixture D — { data: row } wrapper.
const FIXTURE_DATA_WRAPPED = { data: FIXTURE_MALAY_12H };

// Fixture E — deliberately broken shape (must reject, not guess).
const FIXTURE_BROKEN = {
  Subuh: "05:44 AM",
  Zohor: "01:12 PM",
  // Asar missing on purpose
  Maghrib: "07:12 PM",
  Isyak: "08:25 PM",
};

describe("MUIS contract · fixture parsing", () => {
  it("Fixture A · Malay 12h → normalized", () => {
    expect(extractMuisRow(FIXTURE_MALAY_12H)).toEqual({
      Fajr: "05:44",
      Dhuhr: "13:12",
      Asr: "16:37",
      Maghrib: "19:12",
      Isha: "20:25",
    });
  });

  it("Fixture B · English 24h → normalized", () => {
    expect(extractMuisRow(FIXTURE_ENGLISH_24H)).toEqual({
      Fajr: "05:44",
      Dhuhr: "13:12",
      Asr: "16:37",
      Maghrib: "19:12",
      Isha: "20:25",
    });
  });

  it("Fixture C · array wrapper — caller unwraps [0]", () => {
    // The server function does: `Array.isArray(json) ? json[0] : json?.data ?? json`
    const row = Array.isArray(FIXTURE_ARRAY_WRAPPED)
      ? FIXTURE_ARRAY_WRAPPED[0]
      : FIXTURE_ARRAY_WRAPPED;
    expect(extractMuisRow(row)).not.toBeNull();
  });

  it("Fixture D · { data: row } wrapper — caller unwraps .data", () => {
    const row = (FIXTURE_DATA_WRAPPED as any).data ?? FIXTURE_DATA_WRAPPED;
    expect(extractMuisRow(row)).not.toBeNull();
  });

  it("Fixture E · missing field → null (never guesses)", () => {
    expect(extractMuisRow(FIXTURE_BROKEN)).toBeNull();
  });

  it("regression · 12 AM / 12 PM boundary in fixtures", () => {
    const row = {
      Subuh: "12:05 AM",
      Zohor: "12:00 PM",
      Asar: "03:00 PM",
      Maghrib: "07:00 PM",
      Isyak: "08:00 PM",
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
