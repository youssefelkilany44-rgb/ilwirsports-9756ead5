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

import { JAKIM_STATE_POLYGONS } from "./prayer-jakim-states.data";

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
  {
    box: { latMin: 1.15, latMax: 1.47, lngMin: 103.5, lngMax: 104.1 },
    method: { id: 11, name: "MUIS Singapore" },
    note: "SG",
  },
  // Malaysia (peninsular + east). Method 17 = JAKIM calculation reference.
  {
    box: { latMin: 0.8, latMax: 7.5, lngMin: 99, lngMax: 105.5 },
    method: { id: 17, name: "JAKIM method" },
    note: "MY-peninsular",
  },
  {
    box: { latMin: -0.5, latMax: 8, lngMin: 109, lngMax: 120 },
    method: { id: 17, name: "JAKIM method" },
    note: "MY-east",
  },
  // Indonesia. Method 20 = Kemenag / Sihat Indonesia.
  {
    box: { latMin: -11, latMax: 6, lngMin: 95, lngMax: 141 },
    method: { id: 20, name: "Kemenag Indonesia" },
    note: "ID",
  },
  // Turkey. Method 13 = Diyanet İşleri Başkanlığı.
  {
    box: { latMin: 35.5, latMax: 42.5, lngMin: 25.5, lngMax: 45 },
    method: { id: 13, name: "Diyanet method" },
    note: "TR",
  },
  // Iran. Method 7 = Institute of Geophysics, Tehran.
  {
    box: { latMin: 24.5, latMax: 40, lngMin: 43.5, lngMax: 63.5 },
    method: { id: 7, name: "Tehran Geophysics" },
    note: "IR",
  },
  // ── Gulf ordering is LOAD-BEARING ──────────────────────────────────────
  // The small Gulf-state boxes (Kuwait, Qatar, UAE) sit INSIDE the wider
  // Saudi Arabia box. They MUST stay listed before the Saudi entry so the
  // first-match wins for those countries. Do NOT reorder these.
  // Kuwait. Method 9.
  {
    box: { latMin: 28.5, latMax: 30.2, lngMin: 46.5, lngMax: 48.5 },
    method: { id: 9, name: "Kuwait" },
    note: "KW",
  },
  // Qatar. Method 10.
  {
    box: { latMin: 24.4, latMax: 26.2, lngMin: 50.7, lngMax: 51.7 },
    method: { id: 10, name: "Qatar" },
    note: "QA",
  },
  // UAE. Method 16 = Dubai (approx).
  {
    box: { latMin: 22.6, latMax: 26.1, lngMin: 51.5, lngMax: 56.4 },
    method: { id: 16, name: "UAE (Dubai method)" },
    note: "AE",
  },
  // Saudi Arabia. Method 4 = Umm al-Qura. MUST stay after KW/QA/AE above.
  {
    box: { latMin: 16, latMax: 32.5, lngMin: 34.5, lngMax: 55.7 },
    method: { id: 4, name: "Umm al-Qura Makkah" },
    note: "SA",
  },
  // Egypt. Method 5 = Egyptian General Authority of Survey.
  {
    box: { latMin: 21.7, latMax: 31.7, lngMin: 24.7, lngMax: 36.9 },
    method: { id: 5, name: "Egyptian Survey Authority" },
    note: "EG",
  },
  // Morocco. Method 21 = Morocco (Ministry of Habous & Islamic Affairs).
  {
    box: { latMin: 27.6, latMax: 35.95, lngMin: -13.2, lngMax: -0.9 },
    method: { id: 21, name: "Morocco (Habous)" },
    note: "MA",
  },
  // Pakistan / India / Bangladesh. Method 1 = Karachi.
  {
    box: { latMin: 6, latMax: 37.2, lngMin: 60, lngMax: 92.7 },
    method: { id: 1, name: "Karachi" },
    note: "PK-IN-BD",
  },
  // North America. Method 2 = ISNA.
  {
    box: { latMin: 24, latMax: 72, lngMin: -168, lngMax: -52 },
    method: { id: 2, name: "ISNA North America" },
    note: "NA",
  },
  // Europe / UK. Method 3 (MWL) is the widely-cited default here.
  {
    box: { latMin: 34, latMax: 71, lngMin: -11, lngMax: 25.5 },
    method: { id: 3, name: "Muslim World League" },
    note: "EU",
  },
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

const WEEKDAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

/** Local day-of-week (0=Sunday … 6=Saturday) of an instant in a given IANA timezone. */
export function weekdayInTz(d: Date, tz: string): number {
  const name = new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "long" }).format(d);
  const i = WEEKDAY_NAMES.indexOf(name as (typeof WEEKDAY_NAMES)[number]);
  return i >= 0 ? i : d.getUTCDay();
}

/** Local hour (0–23) of an instant in a given IANA timezone. */
export function hourInTz(d: Date, tz: string): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: tz,
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(d);
  const h = parseInt(parts.find((p) => p.type === "hour")?.value ?? "", 10);
  return Number.isFinite(h) ? ((h % 24) + 24) % 24 : 0;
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
// public takwimsolat endpoint). Each zone has a representative CENTROID
// (lat/lng) of its main gazetted area.
//
// resolveJakimZone maps a coordinate → zone in two steps, mirroring how the
// mainstream Malaysian prayer apps (waktusolat.my, the official e-Solat map)
// resolve GPS: first find which STATE the point is in (point-in-polygon over
// gazetted state boundaries — see prayer-jakim-states.data.ts), then pick the
// nearest zone centroid WITHIN that state. That state guard is what stops a
// naive nearest-centroid from leaking across a state border (e.g. an inland
// Pahang point being handed a Terengganu zone). If the state can't be resolved
// (offshore rounding, a tiny federal-territory island simplified away), we
// fall back to a global nearest-centroid so a Malaysian venue never silently
// loses its official zone. Outside Malaysia (or inside the Singapore geofence)
// we return null and the caller uses a calculated reference — we never guess a
// JAKIM zone for a non-Malaysian coordinate.

export type JakimZone = { code: string; name: string };

type ZoneEntry = { code: string; name: string; lat: number; lng: number };

const JAKIM_ZONES: ZoneEntry[] = [
  // ── Johor (JHR01–04) ────────────────────────────────────────────────
  { code: "JHR01", name: "Pulau Aur, Pulau Pemanggil", lat: 2.4667, lng: 104.5167 },
  { code: "JHR02", name: "Johor Bahru, Kota Tinggi, Kulai", lat: 1.75, lng: 103.75 },
  { code: "JHR03", name: "Kluang, Pontian", lat: 2.029, lng: 103.3186 },
  {
    code: "JHR04",
    name: "Batu Pahat, Muar, Segamat, Gemas Johor, Tangkak",
    lat: 2.04,
    lng: 102.57,
  },
  // ── Kedah (KDH01–07) ────────────────────────────────────────────────
  { code: "KDH01", name: "Kota Setar, Kubang Pasu, Pokok Sena", lat: 6.12, lng: 100.36 },
  { code: "KDH02", name: "Kuala Muda, Yan, Pendang", lat: 5.65, lng: 100.48 },
  { code: "KDH03", name: "Padang Terap, Sik", lat: 5.98, lng: 100.75 },
  { code: "KDH04", name: "Baling", lat: 5.68, lng: 100.92 },
  { code: "KDH05", name: "Bandar Baharu, Kulim", lat: 5.36, lng: 100.56 },
  { code: "KDH06", name: "Langkawi", lat: 6.35, lng: 99.8 },
  { code: "KDH07", name: "Puncak Gunung Jerai", lat: 5.79, lng: 100.43 },
  // ── Kelantan (KTN01–02) ─────────────────────────────────────────────
  {
    code: "KTN01",
    name: "Kota Bharu, Bachok, Pasir Puteh, Tumpat, Pasir Mas, Tanah Merah, Machang, Kuala Krai, Mukim Chiku",
    lat: 6.13,
    lng: 102.25,
  },
  {
    code: "KTN02",
    name: "Gua Musang (daerah Galas dan Bertam), Jeli, Jajahan Kecil Lojing",
    lat: 4.88,
    lng: 101.96,
  },
  // ── Melaka (MLK01) ──────────────────────────────────────────────────
  { code: "MLK01", name: "Seluruh Negeri Melaka", lat: 2.2, lng: 102.25 },
  // ── Negeri Sembilan (NGS01–02) ──────────────────────────────────────
  { code: "NGS01", name: "Tampin, Jempol", lat: 2.95, lng: 102.23 },
  {
    code: "NGS02",
    name: "Jelebu, Kuala Pilah, Rembau, Port Dickson, Seremban",
    lat: 2.73,
    lng: 101.94,
  },
  // ── Pahang (PHG01–06) ───────────────────────────────────────────────
  { code: "PHG01", name: "Pulau Tioman", lat: 2.79, lng: 104.17 },
  { code: "PHG02", name: "Kuantan, Pekan, Rompin, Muadzam Shah", lat: 3.81, lng: 103.32 },
  { code: "PHG03", name: "Jerantut, Temerloh, Maran, Bera, Chenor, Jengka", lat: 3.75, lng: 102.5 },
  { code: "PHG04", name: "Bentong, Lipis, Raub", lat: 3.52, lng: 101.91 },
  { code: "PHG05", name: "Genting Sempah, Janda Baik, Bukit Tinggi", lat: 3.38, lng: 101.79 },
  {
    code: "PHG06",
    name: "Cameron Highlands, Genting Highlands, Bukit Fraser",
    lat: 4.47,
    lng: 101.38,
  },
  // ── Perak (PRK01–07) ────────────────────────────────────────────────
  // PRK01 = Tapah/Slim River/Tanjung Malim highlands (NOT Ipoh — Ipoh is PRK02).
  { code: "PRK01", name: "Tapah, Slim River, Tanjung Malim", lat: 3.68, lng: 101.52 },
  { code: "PRK02", name: "Ipoh, Batu Gajah, Kampar, Sungai Siput", lat: 4.5975, lng: 101.0901 },
  { code: "PRK03", name: "Lenggong, Pengkalan Hulu, Grik", lat: 5.42, lng: 100.97 },
  { code: "PRK04", name: "Temengor, Belum", lat: 5.53, lng: 101.35 },
  {
    code: "PRK05",
    name: "Kg Gajah, Teluk Intan, Bagan Datuk, Seri Iskandar, Beruas, Parit, Lumut, Sitiawan, Pulau Pangkor",
    lat: 4.2,
    lng: 100.9,
  },
  { code: "PRK06", name: "Selama, Taiping, Bagan Serai, Parit Buntar", lat: 4.85, lng: 100.74 },
  { code: "PRK07", name: "Bukit Larut", lat: 4.86, lng: 100.79 },
  // ── Perlis (PLS01) ──────────────────────────────────────────────────
  { code: "PLS01", name: "Kangar, Padang Besar, Arau", lat: 6.44, lng: 100.2 },
  // ── Pulau Pinang (PNG01) ────────────────────────────────────────────
  { code: "PNG01", name: "Seluruh Negeri Pulau Pinang", lat: 5.41, lng: 100.33 },
  // ── Sabah (SBH01–09) ────────────────────────────────────────────────
  { code: "SBH01", name: "Sandakan Timur (Bahagian Sandakan)", lat: 5.84, lng: 118.12 },
  { code: "SBH02", name: "Beluran, Telupid, Pinangah, Terusan, Kuamut", lat: 5.58, lng: 117.35 },
  {
    code: "SBH03",
    name: "Lahad Datu, Silabukan, Kunak, Sahabat, Semporna, Tungku",
    lat: 4.95,
    lng: 118.33,
  },
  { code: "SBH04", name: "Bandar Tawau, Balong, Merotai, Kalabakan", lat: 4.25, lng: 117.89 },
  { code: "SBH05", name: "Kudat, Kota Marudu, Pitas, Pulau Banggi", lat: 6.88, lng: 116.84 },
  { code: "SBH06", name: "Gunung Kinabalu", lat: 6.075, lng: 116.558 },
  {
    code: "SBH07",
    name: "Kota Kinabalu, Ranau, Kota Belud, Tuaran, Penampang, Papar, Putatan",
    lat: 5.98,
    lng: 116.07,
  },
  { code: "SBH08", name: "Pensiangan, Keningau, Tambunan, Nabawan", lat: 5.34, lng: 116.16 },
  {
    code: "SBH09",
    name: "Beaufort, Kuala Penyu, Sipitang, Tenom, Long Pa Sia, Membakut, Weston",
    lat: 5.35,
    lng: 115.75,
  },
  // ── Sarawak (SWK01–09) ──────────────────────────────────────────────
  { code: "SWK01", name: "Limbang, Lawas, Sundar, Trusan", lat: 4.75, lng: 115.01 },
  { code: "SWK02", name: "Miri, Niah, Bekenu, Sibuti, Marudi", lat: 4.4, lng: 113.99 },
  { code: "SWK03", name: "Pandan, Belaga, Suai, Tatau, Sebauh, Bintulu", lat: 3.17, lng: 113.04 },
  {
    code: "SWK04",
    name: "Sibu, Mukah, Dalat, Song, Igan, Oya, Balingian, Kanowit, Kapit",
    lat: 2.3,
    lng: 111.82,
  },
  {
    code: "SWK05",
    name: "Sarikei, Matu, Julau, Rajang, Daro, Bintangor, Belawai",
    lat: 2.12,
    lng: 111.52,
  },
  {
    code: "SWK06",
    name: "Lubok Antu, Sri Aman, Roban, Debak, Kabong, Lingga, Engkelili, Betong, Spaoh, Pusa, Saratok",
    lat: 1.24,
    lng: 111.46,
  },
  { code: "SWK07", name: "Serian, Simunjan, Samarahan, Sebuyau, Meludam", lat: 1.17, lng: 110.57 },
  { code: "SWK08", name: "Kuching, Bau, Lundu, Sematan", lat: 1.55, lng: 110.34 },
  { code: "SWK09", name: "Zon Khas (Kampung Patarikan)", lat: 1.56, lng: 110.71 },
  // ── Selangor (SGR01–03) ─────────────────────────────────────────────
  {
    code: "SGR01",
    name: "Gombak, Petaling, Sepang, Hulu Langat, Hulu Selangor, S.Alam",
    lat: 3.07,
    lng: 101.52,
  },
  { code: "SGR02", name: "Kuala Selangor, Sabak Bernam", lat: 3.55, lng: 101.25 },
  { code: "SGR03", name: "Klang, Kuala Langat", lat: 3.04, lng: 101.44 },
  // ── Terengganu (TRG01–04) ───────────────────────────────────────────
  { code: "TRG01", name: "Kuala Terengganu, Marang, Kuala Nerus", lat: 5.33, lng: 103.14 },
  { code: "TRG02", name: "Besut, Setiu", lat: 5.76, lng: 102.55 },
  { code: "TRG03", name: "Hulu Terengganu", lat: 5.07, lng: 102.77 },
  { code: "TRG04", name: "Dungun, Kemaman", lat: 4.46, lng: 103.42 },
  // ── Wilayah Persekutuan (WLY01–02) ──────────────────────────────────
  { code: "WLY01", name: "Kuala Lumpur, Putrajaya", lat: 3.14, lng: 101.69 },
  { code: "WLY02", name: "Labuan", lat: 5.28, lng: 115.24 },
];

/** Malaysia national bounding box (peninsular + Borneo). Includes an
 * exclusion for Singapore to keep SG coordinates out of the JAKIM path. */
function isInMalaysia(lat: number, lng: number): boolean {
  const peninsular = lat >= 0.8 && lat <= 7.5 && lng >= 99 && lng <= 105.5;
  const borneo = lat >= -0.5 && lat <= 8 && lng >= 109 && lng <= 120;
  if (!peninsular && !borneo) return false;
  // Singapore geofence — MUIS handles these, never JAKIM.
  if (lat >= 1.15 && lat <= 1.47 && lng >= 103.5 && lng <= 104.1) return false;
  return true;
}

function haversineKm(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(bLat - aLat);
  const dLng = toRad(bLng - aLng);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

// ── State-guarded zone resolution ──────────────────────────────────────
//
// Maps a detected state code (from JAKIM_STATE_POLYGONS) to the JAKIM zone
// code prefix that belongs to it. Federal territories split: Kuala Lumpur
// (KUL) and Putrajaya (PJY) share WLY01; Labuan (LBN) is WLY02. Negeri
// Sembilan's state code is NSN but its zone codes are prefixed NGS. Every
// other state shares its prefix with its zone codes (JHR → JHR0x, etc).
const STATE_TO_ZONE_PREFIX: Record<string, string> = {
  JHR: "JHR",
  KDH: "KDH",
  KTN: "KTN",
  MLK: "MLK",
  NSN: "NGS",
  PHG: "PHG",
  PRK: "PRK",
  PLS: "PLS",
  PNG: "PNG",
  SBH: "SBH",
  SWK: "SWK",
  SGR: "SGR",
  TRG: "TRG",
  KUL: "WLY01",
  PJY: "WLY01",
  LBN: "WLY02",
};

/** Ray-casting point-in-ring. `ring` is [[lng, lat], …]. */
function pointInRing(lng: number, lat: number, ring: number[][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    const hit = yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi;
    if (hit) inside = !inside;
  }
  return inside;
}

/** Inside the outer ring AND not inside any hole ring (rings[1..]). */
function pointInPolygonWithHoles(lng: number, lat: number, rings: number[][][]): boolean {
  if (!rings.length || !pointInRing(lng, lat, rings[0])) return false;
  for (let k = 1; k < rings.length; k++) {
    if (pointInRing(lng, lat, rings[k])) return false;
  }
  return true;
}

/**
 * Detect which Malaysian state (DOSM/e-Solat code, e.g. "PHG", "KUL") a
 * coordinate falls in, using the simplified gazetted state boundaries.
 * Returns null when the point is in no state polygon (outside Malaysia, or an
 * offshore/border point lost to boundary simplification). Enclave federal
 * territories (KL/Putrajaya) win over the surrounding state because the state
 * polygons carry them as holes in Selangor.
 */
export function resolveMalaysianState(lat: number, lng: number): string | null {
  for (const st of JAKIM_STATE_POLYGONS) {
    for (const poly of st.g) {
      if (pointInPolygonWithHoles(lng, lat, poly)) return st.s;
    }
  }
  return null;
}

/** Nearest zone centroid within a candidate pool. */
function nearestZone(lat: number, lng: number, pool: ZoneEntry[]): { zone: ZoneEntry; distanceKm: number } | null {
  let best: ZoneEntry | null = null;
  let bestDist = Infinity;
  for (const z of pool) {
    const d = haversineKm(lat, lng, z.lat, z.lng);
    if (d < bestDist) {
      bestDist = d;
      best = z;
    }
  }
  return best ? { zone: best, distanceKm: bestDist } : null;
}

/** Zones filtered to the point's state, or the full list when the state is
 * unknown (the global-nearest fallback). */
function candidateZonesFor(state: string | null): ZoneEntry[] {
  const prefix = state ? STATE_TO_ZONE_PREFIX[state] : undefined;
  if (!prefix) return JAKIM_ZONES;
  const pool = JAKIM_ZONES.filter((z) => z.code.startsWith(prefix));
  return pool.length ? pool : JAKIM_ZONES;
}

/**
 * Returns the JAKIM zone for a coordinate, or null when the coordinate is
 * outside Malaysia's national bbox (or inside the Singapore exclusion).
 *
 * Precision comes from the state guard: we resolve the state by polygon, then
 * take the nearest gazetted-zone centroid within that state — so an inland
 * Pahang venue can never be handed a Terengganu zone. When the state can't be
 * resolved we fall back to a global nearest-centroid, so a Malaysian venue
 * always maps to a real gazetted zone (no silent nulls inside Malaysia).
 */
export function resolveJakimZone(lat: number, lng: number): JakimZone | null {
  if (!isInMalaysia(lat, lng)) return null;
  const state = resolveMalaysianState(lat, lng);
  const hit = nearestZone(lat, lng, candidateZonesFor(state));
  if (!hit) return null;
  // When the state polygon couldn't be resolved we fell back to a global
  // nearest-centroid. Neighbouring countries (Pontianak ID, Brunei BN) sit
  // inside the coarse national bbox but outside every state polygon, and
  // without a distance gate they would be labelled with an official
  // Malaysian e-Solat zone — a worship-truth violation. Only trust the
  // fallback within ~25km of a gazetted centroid; beyond that, return null
  // so the authority planner falls through to a calculated method.
  if (state == null && hit.distanceKm > 25) return null;
  return { code: hit.zone.code, name: hit.zone.name };
}

/** Detailed zone resolution used by the debug panel + dev verifier. */
export function resolveJakimZoneDetailed(
  lat: number,
  lng: number,
): {
  zone: JakimZone | null;
  distanceKm: number | null;
  inMalaysia: boolean;
  inSingapore: boolean;
  state: string | null;
  stateGuarded: boolean;
} {
  const inSg = isLikelySingapore(lat, lng);
  const inMy = isInMalaysia(lat, lng);
  if (!inMy) {
    return {
      zone: null,
      distanceKm: null,
      inMalaysia: false,
      inSingapore: inSg,
      state: null,
      stateGuarded: false,
    };
  }
  const state = resolveMalaysianState(lat, lng);
  const hit = nearestZone(lat, lng, candidateZonesFor(state));
  // Distance gate — see resolveJakimZone. A state-less match far from any
  // gazetted centroid means the point is outside Malaysia even though the
  // coarse bbox said otherwise.
  if (state == null && hit && hit.distanceKm > 25) {
    return {
      zone: null,
      distanceKm: hit.distanceKm,
      inMalaysia: true,
      inSingapore: inSg,
      state,
      stateGuarded: false,
    };
  }
  return {
    zone: hit ? { code: hit.zone.code, name: hit.zone.name } : null,
    distanceKm: hit ? hit.distanceKm : null,
    inMalaysia: true,
    inSingapore: inSg,
    state,
    // true when the state guard narrowed the candidate pool; false when we
    // fell back to a global nearest-centroid (state undetected).
    stateGuarded: state != null && STATE_TO_ZONE_PREFIX[state] != null,
  };
}

// ── Batch 1D+ · Singapore MUIS resolver ────────────────────────────────
// Coordinate-only membership check for Singapore. Used to route to the MUIS
// official integration path. Never used to fabricate authority claims — the
// caller must still verify the upstream response before labelling official.
export function isLikelySingapore(lat: number, lng: number): boolean {
  return lat >= 1.15 && lat <= 1.47 && lng >= 103.5 && lng <= 104.1;
}

/** Exposed for internal callers that need the Malaysia bbox check. */
export function isLikelyMalaysia(lat: number, lng: number): boolean {
  return isInMalaysia(lat, lng);
}

// ── Pure helpers for Malaysia duration-response day selection ──────────
// e-Solat returns rows shaped like `{ date: "01-Jan-2025", fajr, ... }` when
// period=week/duration. Callers pass the venue-local target date as
// YYYY-MM-DD (Asia/Kuala_Lumpur) and this helper finds the matching row.
// Returns null when no row matches — never guesses.

const MONTHS_3: Record<string, string> = {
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
   * Confidence in the coordinate→district mapping. Kept only for internal
   * routing (which district ID to query on the ezanvakti mirror). It does
   * NOT elevate the source: the ezanvakti endpoint is a third-party mirror
   * of Diyanet data, not the official Diyanet API, so authority.kind stays
   * `calculated` regardless of confidence. See describeDiyanetAuthority.
   */
  confidence: "high" | "low";
};

const DIYANET_DISTRICT_BOXES: Array<{ box: Box; district: DiyanetDistrict }> = [
  // Istanbul (European side) — Fatih/Beyoğlu/Şişli/Beşiktaş/Bakırköy.
  {
    box: { latMin: 40.95, latMax: 41.15, lngMin: 28.6, lngMax: 29.03 },
    district: { id: "9541", name: "İstanbul (Avrupa)", confidence: "high" },
  },
  // Istanbul (Asian side) — Kadıköy/Üsküdar/Ataşehir/Maltepe.
  {
    box: { latMin: 40.9, latMax: 41.12, lngMin: 29.03, lngMax: 29.35 },
    district: { id: "9542", name: "İstanbul (Anadolu)", confidence: "high" },
  },
  // Ankara — Çankaya/Yenimahalle/Keçiören.
  {
    box: { latMin: 39.85, latMax: 40.02, lngMin: 32.7, lngMax: 32.95 },
    district: { id: "9206", name: "Ankara", confidence: "high" },
  },
  // İzmir — Konak/Karşıyaka/Bornova.
  {
    box: { latMin: 38.35, latMax: 38.5, lngMin: 27.05, lngMax: 27.25 },
    district: { id: "9560", name: "İzmir", confidence: "high" },
  },
  // Bursa — Osmangazi/Nilüfer/Yıldırım.
  {
    box: { latMin: 40.15, latMax: 40.25, lngMin: 28.95, lngMax: 29.15 },
    district: { id: "9335", name: "Bursa", confidence: "high" },
  },
  // Antalya — Muratpaşa/Konyaaltı.
  {
    box: { latMin: 36.83, latMax: 36.95, lngMin: 30.6, lngMax: 30.8 },
    district: { id: "9225", name: "Antalya", confidence: "high" },
  },
];

export function resolveDiyanetDistrict(lat: number, lng: number): DiyanetDistrict | null {
  const match = DIYANET_DISTRICT_BOXES.find((d) => inBox(lat, lng, d.box));
  return match?.district ?? null;
}

/**
 * Pure authority descriptor for a Diyanet district.
 *
 * IMPORTANT — never returns `kind: "official"`. The ezanvakti endpoint is a
 * community mirror of Diyanet İşleri Başkanlığı data, not the official
 * Diyanet API. A high-confidence coordinate → district match only means we
 * routed to the right district on the mirror; it does NOT prove the values
 * came from the authority. The UI must render this as a calculation
 * reference (e.g. "Calculation reference · Diyanet method · Ankara"),
 * never as "Diyanet official" / "Government prayer time".
 */
export function describeDiyanetAuthority(district: DiyanetDistrict): {
  kind: "calculated";
  method: { id: number; name: string };
} {
  return {
    kind: "calculated",
    method: { id: 13, name: `Diyanet method · ${district.name}` },
  };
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
