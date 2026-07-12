import { getNearestMosque, type NearestMosqueResult } from "@/lib/nearest-mosque.functions";

// Kaaba coordinates
const KAABA_LAT = 21.4225;
const KAABA_LNG = 39.8262;

// Farther than this and we treat the returned mosque as "unreliable — verify in Deen".
const MOSQUE_FAR_M = 5000;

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
    // reject the classic "0,0 in the ocean" default
    !(lat === 0 && lng === 0)
  );
}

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

export function compassLabel(bearing: number): string {
  const dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  return dirs[Math.round(bearing / 45) % 8];
}

const DEEN_FALLBACK = "Open the ILWIR Deen tab for exact prayer times and Qibla.";

export async function prayerContextFor(
  lat: number | null | undefined,
  lng: number | null | undefined,
) {
  if (!isValidCoord(lat, lng)) {
    return {
      qibla: null,
      mosque: null as NearestMosqueResult | null,
      confidence: "unknown" as const,
      note: `Venue location isn't set or looks invalid. ${DEEN_FALLBACK}`,
      deen_link: "/deen",
    };
  }
  const bearing = qiblaBearingDeg(lat as number, lng as number);
  let mosque: NearestMosqueResult | null = null;
  try {
    mosque = await getNearestMosque({ data: { lat: lat as number, lng: lng as number } });
  } catch {
    mosque = { found: false, reason: "unavailable" };
  }

  let mosqueLine: string;
  let confidence: "high" | "low" | "unknown";
  if (mosque?.found) {
    const dist = mosque.distance_m ?? null;
    if (dist !== null && dist > MOSQUE_FAR_M) {
      confidence = "low";
      mosqueLine = `Nearest mosque returned is ${mosque.name} (~${Math.round(dist)}m) — may be inaccurate, verify in Deen.`;
    } else {
      confidence = "high";
      mosqueLine = `Nearest mosque: ${mosque.name}${dist ? ` (~${Math.round(dist)}m).` : "."}`;
    }
  } else {
    confidence = "unknown";
    mosqueLine = `No nearby mosque returned right now — ${DEEN_FALLBACK}`;
  }

  return {
    qibla: { bearing_deg: bearing, compass: compassLabel(bearing) },
    mosque,
    confidence,
    note: `Qibla is ${bearing}° (${compassLabel(bearing)}). ${mosqueLine}`,
    deen_link: "/deen",
  };
}
