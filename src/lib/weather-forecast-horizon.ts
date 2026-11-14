/**
 * Provider model horizons, not a guarantee of a forecast. Session-specific
 * conditions must never be replaced with today's conditions for future games.
 */
export const VENUE_WEATHER_HORIZON_DAYS = 16;
export const VENUE_AIR_HORIZON_DAYS = 7;
export function outsideForecastHorizon(
  startAt: string | Date | null | undefined,
  days: number,
  now = Date.now(),
): boolean {
  if (!startAt) return false;
  const target = new Date(startAt).getTime();
  return Number.isFinite(target) && target - now >= days * 86_400_000;
}
export function forecastPendingCopy(kind: "weather" | "air"): string {
  return kind === "weather"
    ? "The kickoff forecast will appear closer to matchday. Forecast models do not reach this date yet."
    : "The kickoff air-quality outlook will appear closer to matchday. It cannot be measured this far ahead.";
}
