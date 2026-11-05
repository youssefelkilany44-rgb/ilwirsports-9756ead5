/**
 * Lightweight weather companion for outdoor sessions.
 *
 * Uses Open-Meteo (no API key, no auth) and returns a single, athlete-tone
 * snapshot of conditions near the session's kickoff hour. Designed to be
 * called from React Query with a long staleTime — never blocks render.
 */
export type RainTone = "ideal" | "light" | "medium" | "high" | "storm";

export type VenueForecast = {
  tempC: number | null;
  precipitationProb: number | null; // 0-100
  windKph: number | null;
  uvIndex: number | null;
  condition: string;
  weatherCode: number | null;
  tone: RainTone;
  forecastFor: string; // ISO timestamp of the hour returned
  timezone?: string | null;
  fetchedAt?: number;
  /** The next available forecast hours after the kickoff-aligned hour. */
  hourlyForecast?: Array<{
    at: string;
    tempC: number | null;
    precipitationProb: number | null;
  }>;
};

function finiteNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function openMeteoTimeMs(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return value * 1000;
}

/** WMO weather code → short human label. */
function describeCode(code: number | null): string {
  if (code == null) return "—";
  if (code === 0) return "Clear";
  if (code <= 2) return "Partly cloudy";
  if (code === 3) return "Overcast";
  if (code <= 48) return "Fog";
  if (code <= 57) return "Drizzle";
  if (code <= 67) return "Rain";
  if (code <= 77) return "Snow";
  if (code <= 82) return "Showers";
  if (code <= 86) return "Snow showers";
  if (code >= 95) return "Thunderstorm";
  return "Mixed";
}

export function deriveRainTone(
  precipitationProb: number | null,
  weatherCode: number | null,
  windKph: number | null,
): RainTone {
  if (weatherCode != null && weatherCode >= 95) return "storm";
  const p = precipitationProb ?? 0;
  const w = windKph ?? 0;
  if (p >= 80 || w >= 45) return "high";
  if (p >= 55) return "medium";
  if (p >= 30) return "light";
  return "ideal";
}

const OPEN_METEO =
  "https://api.open-meteo.com/v1/forecast?hourly=temperature_2m,precipitation_probability,wind_speed_10m,uv_index,weather_code&forecast_days=3&timezone=auto&timeformat=unixtime";

export async function fetchVenueForecast({
  lat,
  lng,
  at,
  signal,
}: {
  lat: number;
  lng: number;
  at: string | Date;
  signal?: AbortSignal;
}): Promise<VenueForecast | null> {
  const when = typeof at === "string" ? new Date(at) : at;
  if (Number.isNaN(when.getTime())) return null;
  const url = `${OPEN_METEO}&latitude=${lat.toFixed(3)}&longitude=${lng.toFixed(3)}`;
  let res: Response;
  try {
    res = await fetch(url, { signal });
  } catch {
    return null;
  }
  if (!res.ok) return null;
  const json = (await res.json()) as {
    hourly?: {
      time?: number[];
      temperature_2m?: (number | null)[];
      precipitation_probability?: (number | null)[];
      wind_speed_10m?: (number | null)[];
      uv_index?: (number | null)[];
      weather_code?: (number | null)[];
    };
    timezone?: string;
  };
  const h = json.hourly;
  if (!h?.time?.length) return null;

  // Find closest hour to the session start
  const target = when.getTime();
  let bestIdx = 0;
  let bestDelta = Number.POSITIVE_INFINITY;
  let targetHourMs: number | null = null;
  for (let i = 0; i < h.time.length; i += 1) {
    const t = openMeteoTimeMs(h.time[i]);
    if (t == null) continue;
    const d = Math.abs(t - target);
    if (d < bestDelta) {
      bestDelta = d;
      bestIdx = i;
      targetHourMs = t;
    }
  }
  // Keep kickoff conditions tied to a nearby hourly point. Never show a
  // previous-day forecast as though it described kickoff.
  if (targetHourMs == null || bestDelta > 90 * 60 * 1000) return null;

  const code = finiteNumber(h.weather_code?.[bestIdx]);
  const prob = finiteNumber(h.precipitation_probability?.[bestIdx]);
  const wind = finiteNumber(h.wind_speed_10m?.[bestIdx]);
  // The summary tone is based on the weather code / rain probability. If
  // neither exists, keep the card unavailable instead of saying "ideal".
  if (code == null && prob == null) return null;
  const hourlyForecast = h.time.slice(bestIdx + 1, bestIdx + 7).flatMap((at, offset) => {
    const timeMs = openMeteoTimeMs(at);
    if (timeMs == null) return [];
    const idx = bestIdx + 1 + offset;
    return [{
      at: new Date(timeMs).toISOString(),
      tempC: finiteNumber(h.temperature_2m?.[idx]),
      precipitationProb: finiteNumber(h.precipitation_probability?.[idx]),
    }];
  });
  return {
    tempC: finiteNumber(h.temperature_2m?.[bestIdx]),
    precipitationProb: prob,
    windKph: wind,
    uvIndex: finiteNumber(h.uv_index?.[bestIdx]),
    weatherCode: code,
    condition: describeCode(code),
    tone: deriveRainTone(prob, code, wind),
    forecastFor: new Date(targetHourMs).toISOString(),
    timezone: json.timezone ?? null,
    fetchedAt: Date.now(),
    hourlyForecast,
  };
}

/** Calm, athlete-tone guidance string. Softer copy under Ramadan. */
export function getWeatherCopy({
  tone,
  isRamadan = false,
}: {
  tone: RainTone;
  isRamadan?: boolean;
}): string {
  if (isRamadan) {
    switch (tone) {
      case "ideal":
        return "No major weather disruption indicated near session time. Travel safely.";
      case "light":
        return "A light layer wouldn't hurt. Travel safely.";
      case "medium":
        return "Weather may slow travel tonight. Leave a little earlier.";
      case "high":
        return "Heavy rain likely near session time. Drive gently and stay safe.";
      case "storm":
        return "Storms expected. Please travel safely — your host may adjust the plan.";
    }
  }
  switch (tone) {
    case "ideal":
      return "No major weather disruption indicated near kickoff.";
    case "light":
      return "Possible rain near kickoff — bring a light layer.";
    case "medium":
      return "Weather may affect travel time. Leave slightly earlier.";
    case "high":
      return "High rain probability near session time. Allow extra travel.";
    case "storm":
      return "Storms expected. Please travel safely — your host may adjust the plan.";
  }
}

export function toneAccent(tone: RainTone): {
  ring: string;
  bg: string;
  text: string;
  dot: string;
} {
  switch (tone) {
    case "storm":
      return {
        ring: "border-rose-400/40",
        bg: "bg-rose-400/10",
        text: "text-rose-200",
        dot: "bg-rose-400",
      };
    case "high":
      return {
        ring: "border-amber-300/40",
        bg: "bg-amber-300/10",
        text: "text-amber-200",
        dot: "bg-amber-300",
      };
    case "medium":
      return {
        ring: "border-amber-200/30",
        bg: "bg-amber-200/5",
        text: "text-amber-100",
        dot: "bg-amber-200",
      };
    case "light":
      return {
        ring: "border-sky-300/30",
        bg: "bg-sky-300/5",
        text: "text-sky-100",
        dot: "bg-sky-300",
      };
    case "ideal":
    default:
      return {
        ring: "border-emerald-core/30",
        bg: "bg-emerald-core/10",
        text: "text-emerald-glow",
        dot: "bg-emerald-core",
      };
  }
}

/* -------------------------------------------------------------------------- */
/*  Air quality                                                               */
/* -------------------------------------------------------------------------- */

export type AqiBand = "good" | "fair" | "moderate" | "poor" | "very_poor" | "extremely_poor";
export type AqiScale = "eu" | "us";

export type VenueAirQuality = {
  /** European AQI (0–100+ scale). Higher = worse. */
  aqi: number | null;
  /** US AQI (0–500 scale). Higher = worse. May be null if upstream omitted. */
  usAqi: number | null;
  band: AqiBand | null;
  /** US-scale band, derived independently from US AQI cutoffs. */
  usBand: AqiBand | null;
  forecastFor: string;
  timezone?: string | null;
  /** Browser retrieval time, distinct from the forecast timestamp. */
  fetchedAt?: number;
};

/** EU AQI bands published by Open-Meteo from EEA thresholds. */
export function deriveAqiBand(aqi: number | null): AqiBand | null {
  if (aqi == null || !Number.isFinite(aqi) || aqi < 0) return null;
  if (aqi <= 20) return "good";
  if (aqi <= 40) return "fair";
  if (aqi <= 60) return "moderate";
  if (aqi <= 80) return "poor";
  if (aqi <= 100) return "very_poor";
  return "extremely_poor";
}

/** US AQI ranges aligned to the EPA categories. */
export function deriveUsAqiBand(aqi: number | null): AqiBand | null {
  if (aqi == null || !Number.isFinite(aqi) || aqi < 0) return null;
  if (aqi <= 50) return "good";
  if (aqi <= 100) return "fair";
  if (aqi <= 150) return "moderate";
  if (aqi <= 200) return "poor";
  if (aqi <= 300) return "very_poor";
  return "extremely_poor";
}

export function aqiLabel(
  band: AqiBand | null,
  scale: AqiScale = "eu",
  value: number | null = null,
): string {
  if (value == null || band == null) return "Unavailable";
  if (scale === "us") {
    if (value <= 50) return "Good";
    if (value <= 100) return "Moderate";
    if (value <= 150) return "Unhealthy for sensitive groups";
    if (value <= 200) return "Unhealthy";
    if (value <= 300) return "Very unhealthy";
    return "Hazardous";
  }
  switch (band) {
    case "extremely_poor":
      return "Extremely poor";
    case "very_poor":
      return "Very poor";
    case "poor":
      return "Poor";
    case "moderate":
      return "Moderate";
    case "fair":
      return "Fair";
    case "good":
    default:
      return "Good";
  }
}

/** Resolve the active band + numeric value for a chosen scale. */
export function pickAqi(
  air: VenueAirQuality,
  scale: AqiScale,
): { value: number | null; band: AqiBand | null } {
  if (scale === "us") return { value: air.usAqi, band: air.usBand };
  return { value: air.aqi, band: air.band };
}

const OPEN_METEO_AQI =
  "https://air-quality-api.open-meteo.com/v1/air-quality?hourly=european_aqi,us_aqi&forecast_days=3&timezone=auto&timeformat=unixtime";

export async function fetchVenueAirQuality({
  lat,
  lng,
  at,
  signal,
}: {
  lat: number;
  lng: number;
  at: string | Date;
  signal?: AbortSignal;
}): Promise<VenueAirQuality | null> {
  const when = typeof at === "string" ? new Date(at) : at;
  if (Number.isNaN(when.getTime())) return null;
  const url = `${OPEN_METEO_AQI}&latitude=${lat.toFixed(3)}&longitude=${lng.toFixed(3)}`;
  let res: Response;
  try {
    res = await fetch(url, { signal });
  } catch {
    return null;
  }
  if (!res.ok) return null;
  const json = (await res.json()) as {
    hourly?: {
      time?: number[];
      european_aqi?: (number | null)[];
      us_aqi?: (number | null)[];
    };
    timezone?: string;
  };
  const h = json.hourly;
  if (!h?.time?.length) return null;

  const target = when.getTime();
  let bestIdx = 0;
  let bestDelta = Number.POSITIVE_INFINITY;
  for (let i = 0; i < h.time.length; i += 1) {
    const t = openMeteoTimeMs(h.time[i]);
    if (t == null) continue;
    const d = Math.abs(t - target);
    if (d < bestDelta) {
      bestDelta = d;
      bestIdx = i;
    }
  }
  if (bestDelta > 90 * 60 * 1000) return null;

  const aqi = finiteNumber(h.european_aqi?.[bestIdx]);
  const usAqi = finiteNumber(h.us_aqi?.[bestIdx]);
  if (aqi == null && usAqi == null) return null;
  return {
    aqi,
    usAqi,
    band: deriveAqiBand(aqi),
    usBand: deriveUsAqiBand(usAqi),
    forecastFor: new Date(openMeteoTimeMs(h.time[bestIdx])!).toISOString(),
    timezone: json.timezone ?? null,
    fetchedAt: Date.now(),
  };
}

/** Calm, athlete-tone advisory when AQI is unhealthy. Returns null when air is fine. */
export function getAirQualityCopy(band: AqiBand | null): string | null {
  if (band == null) return null;
  switch (band) {
    case "extremely_poor":
    case "very_poor":
      return "Air quality is very poor near kickoff — check local public-health guidance.";
    case "poor":
      return "Air quality is poor near kickoff — ease your pace and hydrate well.";
    case "moderate":
      return "Air quality is moderate — bring extra water.";
    case "fair":
    case "good":
    default:
      return null;
  }
}

export function aqiAccent(band: AqiBand | null): { text: string; dot: string } {
  if (band == null) return { text: "text-mist", dot: "bg-mist/40" };
  switch (band) {
    case "extremely_poor":
      return { text: "text-rose-100", dot: "bg-rose-300" };
    case "very_poor":
      return { text: "text-rose-200", dot: "bg-rose-400" };
    case "poor":
      return { text: "text-amber-200", dot: "bg-amber-300" };
    case "moderate":
      return { text: "text-amber-100", dot: "bg-amber-200" };
    case "fair":
      return { text: "text-sky-100", dot: "bg-sky-300" };
    case "good":
    default:
      return { text: "text-emerald-glow", dot: "bg-emerald-core" };
  }
}
