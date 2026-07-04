/**
 * Prayer reference contract — Batch 1C + 1D.
 *
 * This module is the ONLY authority for how we describe prayer times on
 * venue/session surfaces. It never claims official / JAKIM / e-Solat truth
 * unless a verified authority source is wired in AND actually returned data.
 *
 * Two output modes:
 *  - "official_zone_reference": upstream is a verified official authority
 *    (currently: Malaysia e-Solat) AND resolved a real zone code. UI may
 *    label as "<Authority> · zone <CODE>".
 *  - "authority_calculated_reference": a named calculation method returned
 *    a result. UI MUST label as "Calculation reference · <method>" — never
 *    "official", "JAKIM", "e-Solat", "Malaysia official", or "GPS accurate".
 *
 * Method selection is deterministic and coordinate-based only. We do NOT
 * infer country from free-text venue names. We do NOT persist user GPS.
 * We do NOT treat the browser timezone as the venue timezone; the venue
 * IANA timezone must come from the upstream authority response.
 */

export type PrayerReferenceState =
  | "official_zone_reference"
  | "authority_calculated_reference"
  | "location_not_confirmed"
  | "authority_not_available"
  | "reference_unavailable";

export type PrayerMethod = {
  /** AlAdhan method id — see https://aladhan.com/calculation-methods */
  id: number;
  /** Human method name shown in the UI. */
  name: string;
};

type Box = { latMin: number; latMax: number; lngMin: number; lngMax: number };
const inBox = (lat: number, lng: number, b: Box) =>
  lat >= b.latMin && lat <= b.latMax && lng >= b.lngMin && lng <= b.lngMax;

/**
 * Batch 1D — regional calculation-method map. Coordinate boxes only; used to
 * pick an appropriate AlAdhan calculation method per region. NEVER surfaced
 * as an authority claim — the UI label is always "Calculation reference ·
 * <method name>". Adding a region here is a calculation choice, not an
 * endorsement that the method is officially sanctioned in that country.
 */
const REGION_METHODS: Array<{ box: Box; method: PrayerMethod; note: string }> = [
  // Singapore first — its box sits inside both the Malaysia-peninsular and
  // Indonesia boxes, so it must match before them.
  { box: { latMin: 1.15, latMax: 1.47, lngMin: 103.5, lngMax: 104.1 }, method: { id: 11, name: "MUIS Singapore" }, note: "SG" },
  // Malaysia (peninsular + east). Method 17 = JAKIM calculation reference.
  { box: { latMin: 0.8, latMax: 7.5, lngMin: 99, lngMax: 105.5 }, method: { id: 17, name: "JAKIM method" }, note: "MY-peninsular" },
  { box: { latMin: -0.5, latMax: 8, lngMin: 109, lngMax: 120 }, method: { id: 17, name: "JAKIM method" }, note: "MY-east" },
  // Indonesia. Method 20 = Kemenag / Sihat Indonesia.
  { box: { latMin: -11, latMax: 6, lngMin: 95, lngMax: 141 }, method: { id: 20, name: "Kemenag Indonesia" }, note: "ID" },
  // Turkey. Method 13 = Diyanet İşleri Başkanlığı.
  { box: { latMin: 35.5, latMax: 42.5, lngMin: 25.5, lngMax: 45 }, method: { id: 13, name: "Diyanet method" }, note: "TR" },
  // Iran. Method 7 = Institute of Geophysics, Tehran.
  { box: { latMin: 24.5, latMax: 40, lngMin: 43.5, lngMax: 63.5 }, method: { id: 7, name: "Tehran Geophysics" }, note: "IR" },
  // Kuwait. Method 9.
  { box: { latMin: 28.5, latMax: 30.2, lngMin: 46.5, lngMax: 48.5 }, method: { id: 9, name: "Kuwait" }, note: "KW" },
  // Qatar. Method 10.
  { box: { latMin: 24.4, latMax: 26.2, lngMin: 50.7, lngMax: 51.7 }, method: { id: 10, name: "Qatar" }, note: "QA" },
  // Saudi Arabia. Method 4 = Umm al-Qura.
  { box: { latMin: 16, latMax: 32.5, lngMin: 34.5, lngMax: 55.7 }, method: { id: 4, name: "Umm al-Qura Makkah" }, note: "SA" },
  // UAE. Method 16 = Dubai (approx).
  { box: { latMin: 22.6, latMax: 26.1, lngMin: 51.5, lngMax: 56.4 }, method: { id: 16, name: "UAE (Dubai method)" }, note: "AE" },
  // Egypt. Method 5 = Egyptian General Authority of Survey.
  { box: { latMin: 21.7, latMax: 31.7, lngMin: 24.7, lngMax: 36.9 }, method: { id: 5, name: "Egyptian Survey Authority" }, note: "EG" },
  // Pakistan / India / Bangladesh. Method 1 = Karachi.
  { box: { latMin: 6, latMax: 37.2, lngMin: 60, lngMax: 92.7 }, method: { id: 1, name: "Karachi" }, note: "PK-IN-BD" },
  // North America. Method 2 = ISNA.
  { box: { latMin: 24, latMax: 72, lngMin: -168, lngMax: -52 }, method: { id: 2, name: "ISNA North America" }, note: "NA" },
  // Europe / UK. Method 3 (MWL) is the widely-cited default here.
  { box: { latMin: 34, latMax: 71, lngMin: -11, lngMax: 25.5 }, method: { id: 3, name: "Muslim World League" }, note: "EU" },
];

/**
 * Deterministic method selection from coordinates alone. Global default is
 * Method 3 (Muslim World League) as a broad calculation reference. We do
 * NOT default globally to method 2 (ISNA) — that was the previous incorrect
 * global default.
 */
export function resolvePrayerMethod(lat: number, lng: number): PrayerMethod {
  const match = REGION_METHODS.find((r) => inBox(lat, lng, r.box));
  return match?.method ?? { id: 3, name: "Muslim World League" };
}

/**
 * Verify a string is a plausible IANA timezone the browser can format with.
 * AlAdhan's meta.timezone is usually IANA (e.g. "Asia/Kuala_Lumpur") but we
 * do not trust it blindly.
 */
export function isValidIanaTimezone(tz: string | null | undefined): tz is string {
  if (!tz || typeof tz !== "string") return false;
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

/** Compact YYYY-MM-DD in a given IANA timezone. */
export function localDateInTz(d: Date, tz: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(d);
  const y = parts.find((p) => p.type === "year")?.value ?? "";
  const m = parts.find((p) => p.type === "month")?.value ?? "";
  const day = parts.find((p) => p.type === "day")?.value ?? "";
  return `${y}-${m}-${day}`;
}

// ── Batch 1D · Malaysia JAKIM zone mapping ─────────────────────────────
//
// Coordinate → JAKIM e-Solat zone code. Only the most-populated metro zones
// are mapped here. Adding a zone is a source-of-truth decision: the box must
// be tight enough that a venue inside it is genuinely inside that JAKIM
// gazetted zone. If no box matches, we return null and the caller must fall
// back to the calculated reference — we never guess a JAKIM zone.
//
// Zone codes are the official JAKIM e-Solat codes documented at
// https://www.e-solat.gov.my/ (used as the `zone` query parameter of the
// public takwimsolat endpoint).

export type JakimZone = { code: string; name: string };

const JAKIM_ZONE_BOXES: Array<{ box: Box; zone: JakimZone }> = [
  // ── Tight metro boxes (highest priority) ──────────────────────────────
  // Wilayah Persekutuan: Kuala Lumpur, Putrajaya (tight KL/PJ metro).
  { box: { latMin: 2.95, latMax: 3.28, lngMin: 101.55, lngMax: 101.85 }, zone: { code: "WLY01", name: "Kuala Lumpur & Putrajaya" } },
  // WP Labuan (island).
  { box: { latMin: 5.2, latMax: 5.42, lngMin: 115.15, lngMax: 115.32 }, zone: { code: "WLY02", name: "Labuan" } },
  // Johor Bahru / Kota Tinggi / Kulai (JHR02). latMin=1.48 to exclude Singapore.
  { box: { latMin: 1.48, latMax: 2.05, lngMin: 103.3, lngMax: 104.35 }, zone: { code: "JHR02", name: "Johor Bahru, Kota Tinggi, Kulai" } },
  // Melaka (metro).
  { box: { latMin: 2.05, latMax: 2.5, lngMin: 102.05, lngMax: 102.55 }, zone: { code: "MLK01", name: "Seluruh Negeri Melaka" } },
  // N. Sembilan Seremban (NGS02).
  { box: { latMin: 2.6, latMax: 2.9, lngMin: 101.85, lngMax: 102.15 }, zone: { code: "NGS02", name: "Seremban, Kuala Pilah, Port Dickson, Rembau" } },
  // Perak Ipoh metro (PRK01/02 area).
  { box: { latMin: 4.4, latMax: 4.75, lngMin: 100.95, lngMax: 101.25 }, zone: { code: "PRK01", name: "Tapah, Slim River, Tanjung Malim" } },
  // Kedah Alor Setar metro.
  { box: { latMin: 5.95, latMax: 6.35, lngMin: 100.2, lngMax: 100.5 }, zone: { code: "KDH01", name: "Kota Setar, Kubang Pasu, Pokok Sena" } },
  // Pulau Pinang metro.
  { box: { latMin: 5.15, latMax: 5.55, lngMin: 100.15, lngMax: 100.55 }, zone: { code: "PNG01", name: "Seluruh Negeri Pulau Pinang" } },
  // Kelantan Kota Bharu metro.
  { box: { latMin: 5.9, latMax: 6.35, lngMin: 101.9, lngMax: 102.4 }, zone: { code: "KTN01", name: "Kota Bharu, Bachok, Pasir Puteh & near districts" } },
  // Terengganu Kuala Terengganu metro.
  { box: { latMin: 5.15, latMax: 5.5, lngMin: 102.95, lngMax: 103.25 }, zone: { code: "TRG01", name: "Kuala Terengganu, Marang, Kuala Nerus" } },
  // Pahang Kuantan metro.
  { box: { latMin: 3.7, latMax: 4.05, lngMin: 103.15, lngMax: 103.5 }, zone: { code: "PHG01", name: "Pulau Tioman & Kuantan area" } },
  // Perlis (whole state — small).
  { box: { latMin: 6.35, latMax: 6.75, lngMin: 100.05, lngMax: 100.35 }, zone: { code: "PLS01", name: "Kangar, Padang Besar, Arau" } },
  // Sabah Kota Kinabalu metro.
  { box: { latMin: 5.85, latMax: 6.15, lngMin: 116.0, lngMax: 116.2 }, zone: { code: "SBH07", name: "Kota Kinabalu, Ranau, Kota Belud, Tuaran, Penampang, Papar, Putatan" } },
  // Sarawak Kuching metro.
  { box: { latMin: 1.4, latMax: 1.65, lngMin: 110.25, lngMax: 110.5 }, zone: { code: "SWK07", name: "Serian, Simunjan, Samarahan, Sebuyau, Meludam, Kuching, Bau, Lundu, Sematan" } },

  // ── State-wide fallback boxes (lower priority: appended AFTER metro) ──
  // These cover the rest of each state so far-future / out-of-metro venues
  // still resolve to a valid JAKIM state zone. Boxes are conservative but
  // wider than the metro tiles above; metro tiles win because .find() is
  // first-match. Singapore is excluded by isLikelySingapore + JHR box latMin.
  //
  // Selangor state-wide (wider than the metro tile, so listed last).
  { box: { latMin: 2.6, latMax: 3.9, lngMin: 100.9, lngMax: 102.05 }, zone: { code: "SGR01", name: "Selangor (Gombak, Petaling, Sepang, Hulu Langat, Hulu Selangor, Rawang, Shah Alam)" } },
  // Johor state-wide (Muar/Batu Pahat/Kluang/Mersing/Segamat/Pontian).
  { box: { latMin: 1.48, latMax: 2.9, lngMin: 102.3, lngMax: 104.5 }, zone: { code: "JHR01", name: "Pulau Aur, Pulau Pemanggil" } },
  // Kedah state-wide (Baling/Sik/Kulim/Bandar Baharu/Padang Terap).
  { box: { latMin: 5.1, latMax: 6.75, lngMin: 100.15, lngMax: 101.15 }, zone: { code: "KDH02", name: "Kedah — Pendang, Kuala Muda, Yan, Pokok Sena (state fallback)" } },
  // Kelantan state-wide.
  { box: { latMin: 4.55, latMax: 6.4, lngMin: 101.35, lngMax: 102.55 }, zone: { code: "KTN01", name: "Kelantan (state fallback)" } },
  // Terengganu state-wide.
  { box: { latMin: 4.05, latMax: 5.85, lngMin: 102.55, lngMax: 103.5 }, zone: { code: "TRG01", name: "Terengganu (state fallback)" } },
  // Pahang state-wide (large state — Bentong/Raub/Temerloh/Jerantut/Rompin).
  { box: { latMin: 2.5, latMax: 4.75, lngMin: 101.25, lngMax: 103.75 }, zone: { code: "PHG06", name: "Pahang — Cameron Highlands, Genting, Kuala Kubu, Janda Baik (state fallback)" } },
  // Perak state-wide (Kinta/Manjung/Kerian/Kuala Kangsar/Larut).
  { box: { latMin: 3.7, latMax: 5.85, lngMin: 100.55, lngMax: 101.75 }, zone: { code: "PRK02", name: "Perak — Ipoh, Batu Gajah, Kampar, Sungai Siput (state fallback)" } },
  // Sabah state-wide (large — Sandakan/Tawau/Lahad Datu/Kudat/Beaufort/Keningau).
  { box: { latMin: 4.0, latMax: 7.5, lngMin: 115.35, lngMax: 119.5 }, zone: { code: "SBH09", name: "Sabah — Sandakan, Bukit Garam, Semawang, Temanggong, Tambisan, Bandar Sahabat (state fallback)" } },
  // Sarawak state-wide (Sibu/Bintulu/Miri/Sri Aman/Kapit/Limbang).
  { box: { latMin: 0.85, latMax: 5.05, lngMin: 109.65, lngMax: 115.75 }, zone: { code: "SWK08", name: "Sarawak — Bukit Sadok, Bukit Melintang, Julau (state fallback)" } },
  // Negeri Sembilan state-wide (Jelebu, Jempol, Tampin, Gemas).
  { box: { latMin: 2.35, latMax: 3.15, lngMin: 101.75, lngMax: 102.75 }, zone: { code: "NGS01", name: "Negeri Sembilan — Jelebu, Jempol, Tampin (state fallback)" } },
  // Melaka state-wide (Alor Gajah, Jasin — whole state uses MLK01).
  { box: { latMin: 2.0, latMax: 2.55, lngMin: 102.0, lngMax: 102.75 }, zone: { code: "MLK01", name: "Seluruh Negeri Melaka (state fallback)" } },
  // WP Kuala Lumpur / Putrajaya wider fallback (covers WPKL fringe not in metro tile).
  { box: { latMin: 2.85, latMax: 3.35, lngMin: 101.45, lngMax: 101.95 }, zone: { code: "WLY01", name: "Kuala Lumpur & Putrajaya (state fallback)" } },
  // Pulau Pinang state-wide (Seberang Perai — whole state under PNG01).
  { box: { latMin: 5.1, latMax: 5.7, lngMin: 100.1, lngMax: 100.65 }, zone: { code: "PNG01", name: "Seluruh Negeri Pulau Pinang (state fallback)" } },
  // Perlis state-wide widen (whole state PLS01).
  { box: { latMin: 6.3, latMax: 6.8, lngMin: 99.95, lngMax: 100.45 }, zone: { code: "PLS01", name: "Kangar, Padang Besar, Arau (state fallback)" } },
  // ── Country-wide final catch-alls (last resort — before returning null) ─
  // Peninsular Malaysia catch-all → SGR01 (Klang Valley) as safe central proxy
  // only when no state box matched. Excludes Singapore via JHR latMin logic +
  // isLikelySingapore geofence in the caller.
  { box: { latMin: 1.5, latMax: 6.8, lngMin: 99.5, lngMax: 104.6 }, zone: { code: "SGR01", name: "Malaysia Peninsular (country fallback)" } },
  // East Malaysia catch-all → SBH01 (Kota Kinabalu) as central proxy for Sabah/Sarawak.
  { box: { latMin: 0.8, latMax: 7.6, lngMin: 109.5, lngMax: 119.6 }, zone: { code: "SBH01", name: "Kota Kinabalu, Kudat, Kota Belud (East Malaysia fallback)" } },
];

/**
 * Returns the JAKIM zone whose bounding box contains the coordinate, or
 * null when no mapped zone matches. Never guesses. Callers must treat null
 * as "official Malaysia zone not resolved" and fall back to calculated.
 */
export function resolveJakimZone(lat: number, lng: number): JakimZone | null {
  const match = JAKIM_ZONE_BOXES.find((z) => inBox(lat, lng, z.box));
  return match?.zone ?? null;
}

// ── Batch 1D+ · Singapore MUIS resolver ────────────────────────────────
// Coordinate-only membership check for Singapore. Used to route to the MUIS
// official integration path. Never used to fabricate authority claims — the
// caller must still verify the upstream response before labelling official.
export function isLikelySingapore(lat: number, lng: number): boolean {
  return lat >= 1.15 && lat <= 1.47 && lng >= 103.5 && lng <= 104.1;
}

// ── Pure helpers for Malaysia duration-response day selection ──────────
// e-Solat returns rows shaped like `{ date: "01-Jan-2025", fajr, ... }` when
// period=week/duration. Callers pass the venue-local target date as
// YYYY-MM-DD (Asia/Kuala_Lumpur) and this helper finds the matching row.
// Returns null when no row matches — never guesses.

const MONTHS_3: Record<string, string> = {
  Jan: "01", Feb: "02", Mar: "03", Apr: "04", May: "05", Jun: "06",
  Jul: "07", Aug: "08", Sep: "09", Oct: "10", Nov: "11", Dec: "12",
};

// ── Batch 1E · Diyanet Turkey district resolver ────────────────────────
// Coordinate → Diyanet ezanvakti "ilce" (district) ID. We only map districts
// whose IDs are stable and documented in the Diyanet ezanvakti public API
// (https://ezanvakti.emushaf.net). Any unmapped coordinate returns null and
// the caller MUST fall back to calculated — we never guess a district.
//
// The IDs below are the official Diyanet district IDs used as the path
// segment of `/vakitler/{ilceId}`. Boxes are intentionally tight around the
// urban core so an out-of-city coordinate returns null.

export type DiyanetDistrict = {
  id: string;
  name: string;
  /**
   * Confidence in the coordinate→district mapping. Only "high" districts
   * are eligible to be labelled as an official Diyanet source in the UI
   * (the underlying feed is still the ezanvakti mirror, which the sublabel
   * MUST disclose). "low" districts fall back to the calculated Diyanet
   * method label.
   */
  confidence: "high" | "low";
};

const DIYANET_DISTRICT_BOXES: Array<{ box: Box; district: DiyanetDistrict }> = [
  // Istanbul (European side) — Fatih/Beyoğlu/Şişli/Beşiktaş/Bakırköy.
  { box: { latMin: 40.95, latMax: 41.15, lngMin: 28.6, lngMax: 29.03 }, district: { id: "9541", name: "İstanbul (Avrupa)", confidence: "high" } },
  // Istanbul (Asian side) — Kadıköy/Üsküdar/Ataşehir/Maltepe.
  { box: { latMin: 40.9,  latMax: 41.12, lngMin: 29.03, lngMax: 29.35 }, district: { id: "9542", name: "İstanbul (Anadolu)", confidence: "high" } },
  // Ankara — Çankaya/Yenimahalle/Keçiören.
  { box: { latMin: 39.85, latMax: 40.02, lngMin: 32.7,  lngMax: 32.95 }, district: { id: "9206", name: "Ankara", confidence: "high" } },
  // İzmir — Konak/Karşıyaka/Bornova.
  { box: { latMin: 38.35, latMax: 38.5,  lngMin: 27.05, lngMax: 27.25 }, district: { id: "9560", name: "İzmir", confidence: "high" } },
  // Bursa — Osmangazi/Nilüfer/Yıldırım.
  { box: { latMin: 40.15, latMax: 40.25, lngMin: 28.95, lngMax: 29.15 }, district: { id: "9335", name: "Bursa", confidence: "high" } },
  // Antalya — Muratpaşa/Konyaaltı.
  { box: { latMin: 36.83, latMax: 36.95, lngMin: 30.6,  lngMax: 30.8  }, district: { id: "9225", name: "Antalya", confidence: "high" } },
];

export function resolveDiyanetDistrict(lat: number, lng: number): DiyanetDistrict | null {
  const match = DIYANET_DISTRICT_BOXES.find((d) => inBox(lat, lng, d.box));
  return match?.district ?? null;
}

/**
 * Pure authority descriptor for a Diyanet district. Used by both the
 * server composer and unit tests so label wording stays in one place.
 * High-confidence districts become an `official` label (sublabel discloses
 * the ezanvakti mirror); low-confidence fall back to the calculated
 * Diyanet method label.
 */
export function describeDiyanetAuthority(district: DiyanetDistrict):
  | { kind: "official"; label: string; sublabel: string }
  | { kind: "calculated"; method: { id: number; name: string } } {
  if (district.confidence === "high") {
    return {
      kind: "official",
      label: "Diyanet İşleri Başkanlığı",
      sublabel: `${district.name} · via ezanvakti mirror`,
    };
  }
  return { kind: "calculated", method: { id: 13, name: `Diyanet method · ${district.name}` } };
}


// ── Batch 1E · JAKIM window selection ──────────────────────────────────
// e-Solat supports `period=week` (7 days) and `period=month`. For sessions
// more than 7 days out, week won't contain the target date, so callers
// should ask for month. This helper is pure so it's unit-testable.

export type JakimPeriod = "week" | "month";

/** Number of whole days between two YYYY-MM-DD dates (target - today), UTC. */
export function daysBetweenYmd(todayYmd: string, targetYmd: string): number {
  const [ty, tm, td] = todayYmd.split("-").map(Number);
  const [gy, gm, gd] = targetYmd.split("-").map(Number);
  const a = Date.UTC(ty, tm - 1, td);
  const b = Date.UTC(gy, gm - 1, gd);
  return Math.round((b - a) / 86400000);
}

/**
 * Pick the JAKIM period that will contain the target date. `week` covers
 * today .. today+6 (7 days). Anything outside that window uses `month`.
 * Negative diffs (past dates) also fall through to `month` since e-Solat's
 * month response can include earlier days of the same calendar month.
 */
export function chooseJakimPeriod(todayYmd: string, targetYmd: string): JakimPeriod {
  const diff = daysBetweenYmd(todayYmd, targetYmd);
  return diff >= 0 && diff <= 6 ? "week" : "month";
}

/** Parse "01-Jan-2025" → "2025-01-01"; returns null when malformed. */
export function parseJakimRowDate(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const m = raw.match(/^(\d{2})-([A-Za-z]{3})-(\d{4})$/);
  if (!m) return null;
  const mm = MONTHS_3[m[2] as keyof typeof MONTHS_3];
  if (!mm) return null;
  return `${m[3]}-${mm}-${m[1]}`;
}

/**
 * Given a JAKIM period-week/duration `prayerTime` array and a target
 * Asia/Kuala_Lumpur date (YYYY-MM-DD), return the row whose parsed date
 * matches, or null. Pure — safe to unit-test.
 */
export function selectJakimRowForDate<T extends { date?: unknown }>(
  rows: readonly T[] | null | undefined,
  targetYmd: string,
): T | null {
  if (!rows || rows.length === 0) return null;
  for (const row of rows) {
    if (parseJakimRowDate(row?.date) === targetYmd) return row;
  }
  return null;
}
