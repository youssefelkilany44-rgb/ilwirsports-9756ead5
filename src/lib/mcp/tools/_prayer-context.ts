import { getNearestMosque, type NearestMosqueResult } from "@/lib/nearest-mosque.functions";

// Kaaba coordinates
const KAABA_LAT = 21.4225;
const KAABA_LNG = 39.8262;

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

export async function prayerContextFor(lat: number | null | undefined, lng: number | null | undefined) {
  if (typeof lat !== "number" || typeof lng !== "number" || !isFinite(lat) || !isFinite(lng)) {
    return {
      qibla: null,
      mosque: null as NearestMosqueResult | null,
      note: "Venue location not set — check the ILWIR Deen tab for prayer times before you head out.",
    };
  }
  const bearing = qiblaBearingDeg(lat, lng);
  let mosque: NearestMosqueResult | null = null;
  try {
    mosque = await getNearestMosque({ data: { lat, lng } });
  } catch {
    mosque = { found: false, reason: "unavailable" };
  }
  const mosqueLine = mosque?.found
    ? `Nearest mosque: ${mosque.name}${mosque.distance_m ? ` (~${Math.round(mosque.distance_m)}m).` : "."}`
    : "No nearby mosque returned right now — check the ILWIR Deen tab.";
  return {
    qibla: { bearing_deg: bearing, compass: compassLabel(bearing) },
    mosque,
    note: `Qibla is ${bearing}° (${compassLabel(bearing)}). ${mosqueLine}`,
  };
}
