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
  // Malaysia (peninsular + east). Method 17 = JAKIM calculation reference.
  { box: { latMin: 0.8, latMax: 7.5, lngMin: 99, lngMax: 105.5 }, method: { id: 17, name: "JAKIM method" }, note: "MY-peninsular" },
  { box: { latMin: -0.5, latMax: 8, lngMin: 109, lngMax: 120 }, method: { id: 17, name: "JAKIM method" }, note: "MY-east" },
  // Singapore. Method 11 = MUIS (Majlis Ugama Islam Singapura).
  { box: { latMin: 1.15, latMax: 1.5, lngMin: 103.5, lngMax: 104.1 }, method: { id: 11, name: "MUIS Singapore" }, note: "SG" },
  // Indonesia. Method 20 = Kemenag / Sihat Indonesia.
  { box: { latMin: -11, latMax: 6, lngMin: 95, lngMax: 141 }, method: { id: 20, name: "Kemenag Indonesia" }, note: "ID" },
  // Turkey. Method 13 = Diyanet İşleri Başkanlığı.
  { box: { latMin: 35.5, latMax: 42.5, lngMin: 25.5, lngMax: 45 }, method: { id: 13, name: "Diyanet Turkey" }, note: "TR" },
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
  // Wilayah Persekutuan: Kuala Lumpur, Putrajaya (tight KL/PJ metro).
  { box: { latMin: 2.95, latMax: 3.28, lngMin: 101.55, lngMax: 101.85 }, zone: { code: "WLY01", name: "Kuala Lumpur & Putrajaya" } },
  // Selangor: Petaling / Klang / Shah Alam / Kuala Selangor / Sepang / Hulu Langat / Hulu Selangor / Rawang.
  { box: { latMin: 2.6, latMax: 3.9, lngMin: 100.9, lngMax: 102.05 }, zone: { code: "SGR01", name: "Selangor (Gombak, Petaling, Sepang, Hulu Langat, Hulu Selangor, Rawang, Shah Alam)" } },
  // Johor Bahru / Kota Tinggi / Kulai (JHR02).
  { box: { latMin: 1.25, latMax: 2.05, lngMin: 103.3, lngMax: 104.35 }, zone: { code: "JHR02", name: "Johor Bahru, Kota Tinggi, Kulai" } },
  // Pulau Pinang (PNG01).
  { box: { latMin: 5.15, latMax: 5.55, lngMin: 100.15, lngMax: 100.55 }, zone: { code: "PNG01", name: "Seluruh Negeri Pulau Pinang" } },
  // Melaka (MLK01).
  { box: { latMin: 2.05, latMax: 2.5, lngMin: 102.05, lngMax: 102.55 }, zone: { code: "MLK01", name: "Seluruh Negeri Melaka" } },
  // Kelantan Kota Bharu (KTN01 covers most Kelantan population).
  { box: { latMin: 5.9, latMax: 6.35, lngMin: 101.9, lngMax: 102.4 }, zone: { code: "KTN01", name: "Kota Bharu, Bachok, Pasir Puteh & near districts" } },
  // Terengganu Kuala Terengganu (TRG01).
  { box: { latMin: 5.15, latMax: 5.5, lngMin: 102.95, lngMax: 103.25 }, zone: { code: "TRG01", name: "Kuala Terengganu, Marang, Kuala Nerus" } },
  // Pahang Kuantan (PHG01).
  { box: { latMin: 3.7, latMax: 4.05, lngMin: 103.15, lngMax: 103.5 }, zone: { code: "PHG01", name: "Pulau Tioman & Kuantan area" } },
  // Perak Ipoh (PRK01).
  { box: { latMin: 4.4, latMax: 4.75, lngMin: 100.95, lngMax: 101.25 }, zone: { code: "PRK01", name: "Tapah, Slim River, Tanjung Malim" } },
  // Kedah Alor Setar (KDH01).
  { box: { latMin: 5.95, latMax: 6.35, lngMin: 100.2, lngMax: 100.5 }, zone: { code: "KDH01", name: "Kota Setar, Kubang Pasu, Pokok Sena" } },
  // Perlis (PLS01).
  { box: { latMin: 6.35, latMax: 6.75, lngMin: 100.05, lngMax: 100.35 }, zone: { code: "PLS01", name: "Kangar, Padang Besar, Arau" } },
  // N. Sembilan Seremban (NGS02).
  { box: { latMin: 2.6, latMax: 2.9, lngMin: 101.85, lngMax: 102.15 }, zone: { code: "NGS02", name: "Seremban, Kuala Pilah, Port Dickson, Rembau" } },
  // Sabah Kota Kinabalu (SBH07).
  { box: { latMin: 5.85, latMax: 6.15, lngMin: 116.0, lngMax: 116.2 }, zone: { code: "SBH07", name: "Kota Kinabalu, Ranau, Kota Belud, Tuaran, Penampang, Papar, Putatan" } },
  // Sarawak Kuching (SWK07).
  { box: { latMin: 1.4, latMax: 1.65, lngMin: 110.25, lngMax: 110.5 }, zone: { code: "SWK07", name: "Serian, Simunjan, Samarahan, Sebuyau, Meludam, Kuching, Bau, Lundu, Sematan" } },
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
