/**
 * Prayer reference contract — Batch 1C correction.
 *
 * This module is the ONLY authority for how we describe prayer times on
 * venue/session surfaces. It never claims official / JAKIM / e-Solat truth
 * unless a verified authority source is wired in (none is, at the time of
 * writing). Any UI built on top of this module must render only the labels
 * and states this module exposes — never fabricate an authority claim.
 *
 * States:
 *  - "authority_calculated_reference": a named calculation method returned a
 *    result. Label MUST be "Calculation reference · <method>" — never
 *    "official", "JAKIM", "e-Solat", "Malaysia official", or "GPS accurate".
 *  - "location_not_confirmed": venue has no confirmed coordinates yet.
 *  - "authority_not_available": we know the region but do not have a source
 *    for its official authority.
 *  - "reference_unavailable": upstream fetch/parse failed or is stale.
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

/**
 * Rough Malaysia bounding box (peninsular + east Malaysia). Used ONLY to
 * pick a JAKIM-style *calculation* method — never to claim an official
 * JAKIM zone. Real zone-backed integration is deferred to Batch 1D.
 */
function isLikelyMalaysia(lat: number, lng: number): boolean {
  // Peninsular MY ~ (1..7 N, 99..105 E); East MY ~ (0..8 N, 109..120 E).
  const peninsular = lat >= 0.8 && lat <= 7.5 && lng >= 99 && lng <= 105.5;
  const east = lat >= -0.5 && lat <= 8 && lng >= 109 && lng <= 120;
  return peninsular || east;
}

/**
 * Deterministic method selection from coordinates alone.
 *  - Malaysia box → AlAdhan method 17 (JAKIM calculation reference).
 *  - Everywhere else → AlAdhan method 3 (Muslim World League) as a broad,
 *    widely-cited default. This is a CALCULATION REFERENCE, not an official
 *    authority claim. Regional expansion happens in Batch 1D.
 *
 * We intentionally do NOT default globally to method 2 (ISNA / North
 * America) — that was the previous incorrect global default.
 */
export function resolvePrayerMethod(lat: number, lng: number): PrayerMethod {
  if (isLikelyMalaysia(lat, lng)) {
    return { id: 17, name: "JAKIM method" };
  }
  return { id: 3, name: "Muslim World League" };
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
