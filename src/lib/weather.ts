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
};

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
  "https://api.open-meteo.com/v1/forecast?hourly=temperature_2m,precipitation_probability,wind_speed_10m,uv_index,weather_code&forecast_days=3&timezone=auto";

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
      time?: string[];
      temperature_2m?: number[];
      precipitation_probability?: number[];
      wind_speed_10m?: number[];
      uv_index?: number[];
      weather_code?: number[];
    };
  };
  const h = json.hourly;
  if (!h?.time?.length) return null;

  // Find closest hour to the session start
  const target = when.getTime();
  let bestIdx = 0;
  let bestDelta = Number.POSITIVE_INFINITY;
  for (let i = 0; i < h.time.length; i += 1) {
    const t = new Date(h.time[i]!).getTime();
    const d = Math.abs(t - target);
    if (d < bestDelta) {
      bestDelta = d;
      bestIdx = i;
    }
  }
  // Stale forecast (>24h away) — return null so the UI hides the card.
  if (bestDelta > 24 * 60 * 60 * 1000) return null;

  const code = h.weather_code?.[bestIdx] ?? null;
  const prob = h.precipitation_probability?.[bestIdx] ?? null;
  const wind = h.wind_speed_10m?.[bestIdx] ?? null;
  return {
    tempC: h.temperature_2m?.[bestIdx] ?? null,
    precipitationProb: prob,
    windKph: wind,
    uvIndex: h.uv_index?.[bestIdx] ?? null,
    weatherCode: code,
    condition: describeCode(code),
    tone: deriveRainTone(prob, code, wind),
    forecastFor: h.time[bestIdx]!,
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
        return "Clear conditions — travel safely and arrive prepared.";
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
      return "Clear skies expected near kickoff.";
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

export type AqiBand = "good" | "fair" | "moderate" | "poor" | "very_poor";
export type AqiScale = "eu" | "us";

export type VenueAirQuality = {
  /** European AQI (0–100+ scale). Higher = worse. */
  aqi: number | null;
  /** US AQI (0–500 scale). Higher = worse. May be null if upstream omitted. */
  usAqi: number | null;
  band: AqiBand;
  /** US-scale band, derived independently from US AQI cutoffs. */
  usBand: AqiBand;
  forecastFor: string;
};

/** EU AQI banding — see https://aqicn.org/scale/ (European Environment Agency). */
export function deriveAqiBand(aqi: number | null): AqiBand {
  if (aqi == null) return "good";
  if (aqi <= 20) return "good";
  if (aqi <= 40) return "fair";
  if (aqi <= 60) return "moderate";
  if (aqi <= 80) return "poor";
  return "very_poor";
}

/** US AQI banding — EPA breakpoints, collapsed to our 5-band scale. */
export function deriveUsAqiBand(aqi: number | null): AqiBand {
  if (aqi == null) return "good";
  if (aqi <= 50) return "good";
  if (aqi <= 100) return "fair";
  if (aqi <= 150) return "moderate";
  if (aqi <= 200) return "poor";
  return "very_poor";
}

export function aqiLabel(band: AqiBand): string {
  switch (band) {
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
): { value: number | null; band: AqiBand } {
  if (scale === "us") return { value: air.usAqi, band: air.usBand };
  return { value: air.aqi, band: air.band };
}

const OPEN_METEO_AQI =
  "https://air-quality-api.open-meteo.com/v1/air-quality?hourly=european_aqi,us_aqi&forecast_days=3&timezone=auto";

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
      time?: string[];
      european_aqi?: (number | null)[];
      us_aqi?: (number | null)[];
    };
  };
  const h = json.hourly;
  if (!h?.time?.length) return null;

  const target = when.getTime();
  let bestIdx = 0;
  let bestDelta = Number.POSITIVE_INFINITY;
  for (let i = 0; i < h.time.length; i += 1) {
    const t = new Date(h.time[i]!).getTime();
    const d = Math.abs(t - target);
    if (d < bestDelta) {
      bestDelta = d;
      bestIdx = i;
    }
  }
  if (bestDelta > 24 * 60 * 60 * 1000) return null;

  const aqi = h.european_aqi?.[bestIdx] ?? null;
  const usAqi = h.us_aqi?.[bestIdx] ?? null;
  return {
    aqi,
    usAqi,
    band: deriveAqiBand(aqi),
    usBand: deriveUsAqiBand(usAqi),
    forecastFor: h.time[bestIdx]!,
  };
}


/** Calm, athlete-tone advisory when AQI is unhealthy. Returns null when air is fine. */
export function getAirQualityCopy(band: AqiBand): string | null {
  switch (band) {
    case "very_poor":
      return "Air quality is very poor — sensitive athletes should sit this one out.";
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

export function aqiAccent(band: AqiBand): { text: string; dot: string } {
  switch (band) {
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
