/** Original, non-attributed line shown in the session quick facts strip. */
export const QUICK_STRIP_LINE = "Pray on time. Play with ikhlas.";

export function countdownLabel(minutesUntil: number | null): string | null {
  if (minutesUntil == null || !Number.isFinite(minutesUntil)) return null;
  if (minutesUntil > 60) {
    const hours = Math.floor(minutesUntil / 60);
    const minutes = minutesUntil % 60;
    return minutes === 0 ? `in ${hours}h` : `in ${hours}h ${minutes}m`;
  }
  if (minutesUntil > 0) return `in ${minutesUntil}m`;
  if (minutesUntil === 0) return "Starting now";
  return "Started";
}

/** Approximation from straight-line distance at 4.5 km/h, not a routed ETA. */
export function estimatedWalkMinutes(distanceMeters: number): number | null {
  if (!Number.isFinite(distanceMeters) || distanceMeters < 0) return null;
  return Math.max(1, Math.round(distanceMeters / 75));
}
