/**
 * Qibla direction — pure, client-safe great-circle math.
 *
 * Single source of truth for the Kaaba bearing, shared by the AI/MCP prayer
 * context (server) and the Deen-tab compass UI (client). No server imports so
 * it is safe to bundle into the browser.
 *
 * False-precision policy (F2): the great-circle bearing is a mathematical
 * ideal; a phone magnetometer is only accurate to a few degrees. We therefore
 * store the bearing to one decimal internally and DISPLAY it as a whole degree
 * plus a compass label — never a long float that implies precision we do not
 * have.
 */

// Kaaba coordinates (not the Mecca city centroid — the actual Kaaba).
export const KAABA_LAT = 21.4225;
export const KAABA_LNG = 39.8262;

/**
 * Validate a lat/lng pair. Rejects non-finite values, out-of-range values, and
 * the classic "0,0 in the ocean" default that means "location never set".
 */
export function isValidCoord(lat: unknown, lng: unknown): lat is number {
  return (
    typeof lat === "number" &&
    typeof lng === "number" &&
    isFinite(lat) &&
    isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180 &&
    !(lat === 0 && lng === 0)
  );
}

/**
 * Initial great-circle bearing (degrees clockwise from true north) from the
 * given point toward the Kaaba. Rounded to 0.1° — see false-precision policy.
 */
export function qiblaBearingDeg(lat: number, lng: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const toDeg = (r: number) => (r * 180) / Math.PI;
  const φ1 = toRad(lat);
  const φ2 = toRad(KAABA_LAT);
  const Δλ = toRad(KAABA_LNG - lng);
  const y = Math.sin(Δλ) * Math.cos(φ2);
  const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
  const brng = (toDeg(Math.atan2(y, x)) + 360) % 360;
  return Math.round(brng * 10) / 10;
}

/** Coarse 8-point compass label (kept for the AI prayer-context note text). */
export function compassLabel(bearing: number): string {
  const dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  return dirs[Math.round(bearing / 45) % 8];
}

/** Finer 16-point compass label for the Deen-tab compass UI. */
export function compassLabel16(bearing: number): string {
  const dirs = [
    "N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE",
    "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW",
  ];
  return dirs[Math.round(((bearing % 360) + 360) % 360 / 22.5) % 16];
}

/**
 * Display string for a Qibla bearing: whole degrees + 16-point label, e.g.
 * "293° WNW". Deliberately whole-degree to avoid implying false precision.
 */
export function formatQiblaDeg(bearing: number): string {
  const whole = Math.round(((bearing % 360) + 360) % 360);
  return `${whole}° ${compassLabel16(whole)}`;
}
