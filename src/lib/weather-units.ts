/**
 * Weather units — the pure formatting layer over the existing metric read
 * (FR-074 to FR-076, contract C4).
 *
 * Conversion happens client-side over ONE cached Open-Meteo metric fetch.
 * The Open-Meteo `temperature_unit` parameter is deliberately NOT used — it
 * would double the cache keys and let the two unit variants desync (they are
 * the same forecast). Research R4.
 *
 * Contract: a bare number and a bare `°` are NOT representable return values.
 * `null` renders the em-dash WITH the unit — never a naked `—°` (FR-075,
 * FR-079a). Pure: no fetch, no storage, no locale side effects.
 */

export type UnitSystem = "metric" | "imperial";

/** Celsius → Fahrenheit, rounded consistently with the metric path. */
export function celsiusToFahrenheit(celsius: number): number {
  return Math.round((celsius * 9) / 5 + 32);
}

/**
 * `formatTemp(29, "metric")` → `"29°C"` · `formatTemp(29, "imperial")` → `"84°F"`.
 * `null` → `"—°C"` / `"—°F"`: the em-dash placeholder always carries the unit,
 * so a missing reading can never be misread as a unitless zero.
 */
export function formatTemp(celsius: number | null, unit: UnitSystem): string {
  const suffix = unit === "imperial" ? "°F" : "°C";
  if (celsius == null) return `—${suffix}`;
  const value = unit === "imperial" ? celsiusToFahrenheit(celsius) : Math.round(celsius);
  return `${value}${suffix}`;
}

/**
 * `formatWind(5, "metric")` → `"5 km/h"` · `formatWind(5, "imperial")` → `"3 mph"`.
 * km/h → mph: 1 km/h = 0.621371 mph. `null` → `"— km/h"` / `"— mph"`.
 */
export function formatWind(kmh: number | null, unit: UnitSystem): string {
  const suffix = unit === "imperial" ? "mph" : "km/h";
  if (kmh == null) return `— ${suffix}`;
  const value = unit === "imperial" ? Math.round(kmh * 0.621371) : Math.round(kmh);
  return `${value} ${suffix}`;
}

/**
 * Locale → default unit system (FR-076). The US is imperial; every other
 * supported locale (en covers Malaysia/UK, ms, ar, id, tr, ur, fr) is metric.
 */
export function defaultUnitForLocale(locale: string | null | undefined): UnitSystem {
  const l = (locale || "").toLowerCase();
  // en-US variants (en-US, en_US, en-us) are imperial; plain "en" is metric.
  if (l === "en-us" || l.startsWith("en-us") || l === "en_us") return "imperial";
  return "metric";
}
