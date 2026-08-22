import { getNearestMosque, type NearestMosqueResult } from "@/lib/nearest-mosque.functions";
// Qibla math is shared with the Deen-tab compass UI — single source of truth.
import { compassLabel, isValidCoord, qiblaBearingDeg } from "@/lib/qibla";

export { compassLabel, isValidCoord, qiblaBearingDeg };

// Farther than this and we treat the returned mosque as "unreliable — verify in Deen".
const MOSQUE_FAR_M = 5000;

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
