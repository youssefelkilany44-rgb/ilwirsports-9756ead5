/**
 * Pure helpers for the session map's honest fallbacks. No network, no guesses:
 * every URL is a Google Maps universal link (`api=1`) opened in a new tab.
 */
import { isValidCoord } from "@/lib/qibla";

/**
 * "Search nearby mosques on Google Maps" — hands the search to Google when our
 * own directory is down. We never claim what Google will find.
 */
export function nearbyMosquesSearchUrl(lat: unknown, lng: unknown): string | null {
  if (!isValidCoord(lat as number, lng as number)) return null;
  const q = `mosque near ${(lat as number).toFixed(5)},${(lng as number).toFixed(5)}`;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
}

/** Ms without a single painted tile before the map card shows its fallback. */
export const TILE_LOAD_TIMEOUT_MS = 10_000;

/**
 * How the Qibla compass can be driven on this browser.
 *  - "auto"          : orientation events fire without a prompt → subscribe on mount;
 *  - "needs-gesture" : iOS Safari `DeviceOrientationEvent.requestPermission`,
 *                      which MUST be called from a user tap;
 *  - "unsupported"   : no orientation API at all.
 */
export type CompassSupport = "auto" | "needs-gesture" | "unsupported";

export function detectCompassSupport(win: unknown): CompassSupport {
  if (!win || typeof win !== "object") return "unsupported";
  const DOE = (win as { DeviceOrientationEvent?: { requestPermission?: unknown } })
    .DeviceOrientationEvent;
  if (!DOE) return "unsupported";
  if (typeof DOE.requestPermission === "function") return "needs-gesture";
  return "auto";
}

/** Human, routed-only summary. Returns null unless both values are real. */
export function routedSummary(distanceM: unknown, durationS: unknown): string | null {
  if (typeof distanceM !== "number" || typeof durationS !== "number") return null;
  if (!Number.isFinite(distanceM) || !Number.isFinite(durationS) || distanceM < 0 || durationS < 0)
    return null;
  const km = distanceM / 1000;
  const dist = km < 1 ? `${Math.round(distanceM)} m` : `${km.toFixed(1)} km`;
  const min = Math.max(1, Math.round(durationS / 60));
  const time = min >= 60 ? `${Math.floor(min / 60)}h ${min % 60}m` : `${min} min`;
  return `${dist} · ${time} drive`;
}
