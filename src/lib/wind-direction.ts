/** Compass headings for Open-Meteo wind_direction_10m (degrees *from* North). */
export function validWindDirection(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 360
    ? value % 360
    : null;
}

const DIRECTIONS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"] as const;
export function windCardinal(degrees: number): string {
  const valid = validWindDirection(degrees);
  return valid === null ? "—" : DIRECTIONS[Math.floor((valid + 22.5) / 45) % 8];
}
