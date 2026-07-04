import { useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  attachResizeListeners,
  createInvalidator,
  installModalLock,
} from "@/lib/leaflet-resize";
import { notifyOutdoorWeatherRisk } from "@/lib/weather-alerts.functions";
import { buildVenueDirectionsUrl } from "@/lib/venue-directions";
import {
  isLikelySingapore,
  isValidIanaTimezone,
  localDateInTz,
  resolveDiyanetDistrict,
  resolveJakimZone,
  resolvePrayerMethod,
  type PrayerMethod,
} from "@/lib/prayer-reference";
import { getJakimOfficialTimes } from "@/lib/prayer-jakim.functions";
import { getMuisOfficialTimes } from "@/lib/prayer-muis.functions";
import { getDiyanetOfficialTimes } from "@/lib/prayer-diyanet.functions";
import {
  EMPTY_VENUE_DRAFT,
  getVenueDirectionsLink,
  toVenueCoordinates,
  VENUE_DIRECTIONS_UNAVAILABLE_COPY,
} from "@/lib/venue-model";
import {
  Navigation,
  ExternalLink,
  Compass,
  MoonStar,
  Sparkles,
  Wind,
  Flame,
  MapPin,
  Droplets,
  Sunset,
  Sun,
  Thermometer,
  ShieldAlert,
  ShieldCheck,
  CloudRain,
  CloudLightning,
  Cloud,
  CloudSnow,
  CloudFog,
  CloudSun,
  BellRing,
} from "lucide-react";

type Props = {
  sessionId: string;
  lat: number;
  lng: number;
  title: string;
  venueName?: string | null;
  venueAddress?: string | null;
  sport?: string | null;
  startAt?: string | null;
  endAt?: string | null;
  playFormat?: string | null;
  joinedCount?: number;
  capacity?: number;
  isHost?: boolean;
  height?: number;
};

const MECCA = { lat: 21.4225, lng: 39.8262 };

function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const x =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((a.lat * Math.PI) / 180) *
      Math.cos((b.lat * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

function qiblaBearing(from: { lat: number; lng: number }) {
  const φ1 = (from.lat * Math.PI) / 180;
  const φ2 = (MECCA.lat * Math.PI) / 180;
  const Δλ = ((MECCA.lng - from.lng) * Math.PI) / 180;
  const y = Math.sin(Δλ) * Math.cos(φ2);
  const x =
    Math.cos(φ1) * Math.sin(φ2) -
    Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

// ── Weather code mapping (Open-Meteo WMO codes) ────────────────────────
type WxKind = "clear" | "partly" | "cloudy" | "fog" | "rain" | "snow" | "storm";

function weatherKind(code: number): WxKind {
  if (code === 0) return "clear";
  if (code === 1 || code === 2) return "partly";
  if (code === 3) return "cloudy";
  if (code === 45 || code === 48) return "fog";
  if (code >= 51 && code <= 67) return "rain";
  if (code >= 71 && code <= 77) return "snow";
  if (code >= 80 && code <= 82) return "rain";
  if (code >= 95) return "storm";
  return "clear";
}

function weatherLabel(code: number): string {
  switch (weatherKind(code)) {
    case "clear": return "Clear sky";
    case "partly": return "Mostly clear";
    case "cloudy": return "Cloudy";
    case "fog": return "Foggy";
    case "rain": return "Rain";
    case "snow": return "Snow";
    case "storm": return "Thunderstorm";
  }
}

function WeatherGlyph({ kind, className }: { kind: WxKind; className?: string }) {
  const cls = `h-4 w-4 ${className ?? ""}`;
  switch (kind) {
    case "clear":  return <Sun className={cls} />;
    case "partly": return <CloudSun className={cls} />;
    case "cloudy": return <Cloud className={cls} />;
    case "fog":    return <CloudFog className={cls} />;
    case "rain":   return <CloudRain className={cls} />;
    case "snow":   return <CloudSnow className={cls} />;
    case "storm":  return <CloudLightning className={cls} />;
  }
}

// ── Outdoor detection ──────────────────────────────────────────────────
const OUTDOOR_HINTS = [
  "outdoor", "trail", "hike", "hiking", "cycling", "bike", "ride",
  "football", "soccer", "park", "beach", "rooftop", "open", "field",
  "court", "run", "running", "skate", "surf", "golf",
];
const INDOOR_HINTS = ["indoor", "studio", "gym", "hall", "arena (indoor)"];

function isOutdoorContext(sport: string | null | undefined, venue: string | null | undefined, address: string | null | undefined) {
  const haystack = `${sport ?? ""} ${venue ?? ""} ${address ?? ""}`.toLowerCase();
  if (INDOOR_HINTS.some((h) => haystack.includes(h))) return false;
  return OUTDOOR_HINTS.some((h) => haystack.includes(h));
}

// ── Session-window forecast analysis ───────────────────────────────────
type HourlyForecast = {
  time: string[];
  precipitation_probability: number[];
  weather_code: number[];
  wind_speed_10m: number[];
  uv_index: number[];
  apparent_temperature: number[];
  relative_humidity_2m: number[];
};

type CurrentWx = {
  temp: number;
  feels: number;
  humidity: number;
  code: number;
  wind: number;
  uv: number;
  sunrise: string | null;
  sunset: string | null;
};

type RiskTone = "ideal" | "low" | "moderate" | "storm";

type SessionRisk = {
  tone: RiskTone;
  badge: string;
  message: string;
  comfort: number; // 0-100
  rainPct: number | null;
  hasStorm: boolean;
  maxWind: number | null;
  maxUv: number | null;
  feels: number | null;
};

/** Metric truth table for this map surface.
 * - Distance: browser geolocation → haversine; rendered only as straight-line.
 * - Forecast/current weather: Open-Meteo response for venue coordinates and
 *   session window; probabilistic copy only, hidden/error-labelled if fetch fails.
 * - Mosque/prayer/Qibla: Aladhan/Overpass + coordinate math; no attendance or
 *   venue quality claims are derived from these signals.
 * - Roster: joinedCount/capacity props from the session detail payload; copy
 *   says Active roster, never attended/no-show.
 */

function analyzeWindow(
  hourly: HourlyForecast | null,
  startAt: string | null | undefined,
  endAt: string | null | undefined,
  current: CurrentWx | null,
  sport: string | null | undefined,
): SessionRisk | null {
  if (!hourly || !hourly.time?.length) return null;
  const start = startAt ? new Date(startAt) : new Date();
  const end = endAt ? new Date(endAt) : new Date(start.getTime() + 2 * 60 * 60 * 1000);

  let firstIdx = -1;
  let lastIdx = -1;
  for (let i = 0; i < hourly.time.length; i++) {
    const t = new Date(hourly.time[i]).getTime();
    if (t < start.getTime() - 60 * 60 * 1000) continue;
    if (t > end.getTime() + 60 * 60 * 1000) break;
    if (firstIdx === -1) firstIdx = i;
    lastIdx = i;
  }
  if (firstIdx === -1) {
    firstIdx = 0;
    lastIdx = Math.min(2, hourly.time.length - 1);
  }

  let rainPct = 0;
  let earlyRain = 0;
  let lateRain = 0;
  let hasStorm = false;
  let maxWind = 0;
  let maxUv = 0;
  let feelsSum = 0;
  let count = 0;
  const mid = Math.floor((firstIdx + lastIdx) / 2);

  for (let i = firstIdx; i <= lastIdx; i++) {
    const pct = hourly.precipitation_probability?.[i] ?? 0;
    rainPct = Math.max(rainPct, pct);
    if (i <= mid) earlyRain = Math.max(earlyRain, pct);
    else lateRain = Math.max(lateRain, pct);
    const code = hourly.weather_code?.[i] ?? 0;
    if (weatherKind(code) === "storm") hasStorm = true;
    maxWind = Math.max(maxWind, hourly.wind_speed_10m?.[i] ?? 0);
    maxUv = Math.max(maxUv, hourly.uv_index?.[i] ?? 0);
    feelsSum += hourly.apparent_temperature?.[i] ?? current?.feels ?? 0;
    count++;
  }
  const feels = count ? feelsSum / count : current?.feels ?? null;

  // Decide tone (probabilistic — never claim certainty)
  let tone: RiskTone = "ideal";
  if (hasStorm || rainPct >= 70) tone = "storm";
  else if (rainPct >= 40 || maxWind >= 35 || (feels != null && (feels >= 35 || feels <= 2))) tone = "moderate";
  else if (rainPct >= 20 || maxWind >= 22) tone = "low";

  const sportLabel = (sport ?? "session").toLowerCase();

  // Compose message from forecast — no certainty claims, no marketing verdicts.
  let message = `Open-Meteo forecast near session time for your ${sportLabel}.`;
  let badge = "Forecast";

  if (tone === "storm") {
    badge = "Storm watch";
    message = hasStorm
      ? "Possible thunderstorm in the area — keep an eye on the sky."
      : "High chance of rain through the session — bring backup gear.";
  } else if (tone === "moderate") {
    badge = "Moderate weather risk";
    if (lateRain >= 40 && earlyRain < 30) {
      message = "Rain likely in the second half of the forecast window.";
    } else if (earlyRain >= 40 && lateRain < 30) {
      message = "Showers possible early in the forecast window.";
    } else if (rainPct >= 40) {
      message = "Rain expected during your session window — pack a layer.";
    } else if (maxWind >= 35) {
      message = "Strong wind expected in the forecast — long passes may drift.";
    } else if (feels != null && feels >= 35) {
      message = "Hot conditions forecast — hydrate early and pace yourself.";
    } else if (feels != null && feels <= 2) {
      message = "Cold conditions forecast — warm up longer than usual.";
    }
  } else if (tone === "low") {
    badge = "Low rain risk";
    if (rainPct >= 20) message = `Light chance of showers in the forecast for your ${sportLabel}.`;
    else if (maxWind >= 22) message = "Breezy conditions in the forecast window.";
    else message = `Low rain risk in the forecast for your ${sportLabel}.`;
  } else {
    badge = "Forecast";
    const hour = start.getHours();
    if (hour >= 18 || hour < 6) message = "Cool evening conditions in the forecast window.";
    else if (maxUv >= 7) message = `High UV forecast for your ${sportLabel} — sun protection recommended.`;
    else message = `Open-Meteo forecast near session time for your ${sportLabel}.`;
  }

  // Comfort score (0-100) — purely heuristic, never shown as precise %
  let comfort = 100;
  comfort -= Math.min(50, rainPct * 0.6);
  if (hasStorm) comfort -= 30;
  if (maxWind >= 22) comfort -= Math.min(20, (maxWind - 22) * 1.5);
  if (feels != null) {
    if (feels >= 30) comfort -= Math.min(25, (feels - 30) * 3);
    if (feels <= 8) comfort -= Math.min(25, (8 - feels) * 2.5);
  }
  if (maxUv >= 8) comfort -= 8;
  comfort = Math.max(15, Math.min(100, Math.round(comfort)));

  return {
    tone,
    badge,
    message,
    comfort,
    rainPct: Math.round(rainPct),
    hasStorm,
    maxWind: Math.round(maxWind),
    maxUv: Math.round(maxUv * 10) / 10,
    feels: feels != null ? Math.round(feels) : null,
  };
}

// ── Prayer helpers ─────────────────────────────────────────────────────
function to12h(hhmm: string): string {
  const [hStr, mStr] = hhmm.split(":");
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return hhmm;
  const period = h >= 12 ? "PM" : "AM";
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${String(m).padStart(2, "0")} ${period}`;
}

/** Short timezone label (e.g. "GMT+8", "PDT") for a given IANA tz. */
export function tzShortName(tz: string | null | undefined): string {
  if (!tz) return "";
  try {
    const parts = new Intl.DateTimeFormat("en", {
      timeZone: tz,
      timeZoneName: "short",
    }).formatToParts(new Date());
    return parts.find((p) => p.type === "timeZoneName")?.value ?? "";
  } catch {
    return "";
  }
}

/** Cardinal direction text from a compass bearing (0..360). */
export function cardinalFromBearing(deg: number): string {
  const d = ((deg % 360) + 360) % 360;
  const names = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];
  return names[Math.round(d / 45) % 8];
}


/**
 * Prayer window relative to a reference time (defaults to now).
 * When a session `startAt` is provided we anchor to session start so the
 * card reads as "prayer around session time" rather than a floating clock.
 */
function nextPrayer(
  timings: Record<string, string> | null,
  reference: Date = new Date(),
) {
  if (!timings) return null;
  const order = ["Fajr", "Dhuhr", "Asr", "Maghrib", "Isha"] as const;
  for (const name of order) {
    const t = timings[name];
    if (!t) continue;
    const [h, m] = t.split(":").map(Number);
    const d = new Date(reference);
    d.setHours(h, m, 0, 0);
    if (d.getTime() > reference.getTime()) {
      const mins = Math.round((d.getTime() - reference.getTime()) / 60000);
      return { name: String(name), at: t, mins };
    }
  }
  return { name: "Fajr", at: timings["Fajr"] ?? "", mins: null as number | null };
}

const PRAYER_ENCOURAGEMENT: Record<string, string> = {
  Fajr: "Victory begins with intention.",
  Dhuhr: "Pause. Reset. Pray.",
  Asr: "Protect your salah between matches.",
  Maghrib: "Barakah in discipline.",
  Isha: "End the day with light.",
};

// ── Qibla guidance from arrow rotation (Δ in degrees, -180..180) ───────
function qiblaGuidance(deltaDeg: number): string {
  const d = ((deltaDeg + 540) % 360) - 180; // normalize to -180..180
  const a = Math.abs(d);
  if (a < 8) return "Facing Qibla";
  if (a >= 170) return "Qibla behind you";
  if (d > 0) {
    if (a < 35) return "Qibla slightly right";
    if (a < 80) return "Qibla ahead-right";
    if (a < 110) return "Qibla to your right";
    return "Qibla behind-right";
  } else {
    if (a < 35) return "Qibla slightly left";
    if (a < 80) return "Qibla ahead-left";
    if (a < 110) return "Qibla to your left";
    return "Qibla behind-left";
  }
}

function pulseIconHTML() {
  return `
  <div class="psm-marker">
    <span class="psm-pulse psm-pulse-1"></span>
    <span class="psm-pulse psm-pulse-2"></span>
    <span class="psm-core"></span>
  </div>`;
}

export function PremiumSessionMap(props: Props) {
  const {
    lat,
    lng,
    title,
    venueName,
    venueAddress,
    sport,
    startAt,
    endAt,
    playFormat,
    joinedCount = 0,
    capacity = 0,
    isHost = false,
    height = 320,
  } = props;

  const ref = useRef<HTMLDivElement>(null);
  const mapRef = useRef<any>(null);

  const [userPos, setUserPos] = useState<{ lat: number; lng: number } | null>(null);
  const [current, setCurrent] = useState<CurrentWx | null>(null);
  const [hourly, setHourly] = useState<HourlyForecast | null>(null);
  const [wxStatus, setWxStatus] = useState<"loading" | "ready" | "error">("loading");
  const [timings, setTimings] = useState<Record<string, string> | null>(null);
  const [prayerTz, setPrayerTz] = useState<string | null>(null);
  const [prayerMethod, setPrayerMethod] = useState<PrayerMethod | null>(null);
  const [prayerFetchedAt, setPrayerFetchedAt] = useState<number | null>(null);
  const [prayerAuthority, setPrayerAuthority] = useState<
    | { kind: "official"; label: string; sublabel: string }
    | { kind: "calculated"; method: PrayerMethod }
    | null
  >(null);
  const [mosque, setMosque] = useState<{ name: string; lat: number; lng: number; km: number } | null>(null);

  // Device heading (for live compass). Falls back to bearing-from-north.
  const [heading, setHeading] = useState<number | null>(null);
  const [orientReady, setOrientReady] = useState(false);

  // Lazy-mount map
  useEffect(() => {
    let cancelled = false;
    let cleanup: (() => void) | undefined;
    (async () => {
      if (!ref.current) return;
      const L = (await import("leaflet")).default;
      await import("leaflet/dist/leaflet.css");
      if (cancelled || !ref.current) return;
      if (!mapRef.current) {
        mapRef.current = L.map(ref.current, {
          zoomControl: false,
          attributionControl: false,
          scrollWheelZoom: true,
          touchZoom: true,
          dragging: true,
          doubleClickZoom: true,
        }).setView([lat, lng], 14);
        L.tileLayer(
          "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png",
          { maxZoom: 19, subdomains: "abcd" },
        ).addTo(mapRef.current);

        const icon = L.divIcon({
          className: "psm-divicon",
          html: pulseIconHTML(),
          iconSize: [56, 56],
          iconAnchor: [28, 28],
        });
        L.marker([lat, lng], { icon }).addTo(mapRef.current);

        mapRef.current.on("dblclick", () => mapRef.current?.flyTo([lat, lng], 16, { duration: 0.8 }));
      }
      const invalidate = createInvalidator(() => mapRef.current);
      const detachResize = attachResizeListeners(ref.current, invalidate);
      const detachLock = installModalLock(() => mapRef.current);
      cleanup = () => {
        detachResize();
        detachLock();
        mapRef.current?.remove();
        mapRef.current = null;
      };
    })();
    return () => {
      cancelled = true;
      cleanup?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lat, lng]);

  // Geolocation
  useEffect(() => {
    if (typeof navigator === "undefined" || !navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => setUserPos({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      () => {},
      { enableHighAccuracy: false, maximumAge: 5 * 60 * 1000, timeout: 5000 },
    );
  }, []);

  // Weather — current + hourly forecast over next 24h
  useEffect(() => {
    const ctrl = new AbortController();
    setWxStatus("loading");
    (async () => {
      try {
        const url =
          `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}` +
          `&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,uv_index` +
          `&hourly=precipitation_probability,weather_code,wind_speed_10m,uv_index,apparent_temperature,relative_humidity_2m` +
          `&daily=sunrise,sunset&forecast_days=2&timezone=auto`;
        const r = await fetch(url, { signal: ctrl.signal });
        if (!r.ok) throw new Error("forecast fetch failed");
        const j = await r.json();
        setCurrent({
          temp: Math.round(j.current?.temperature_2m ?? 0),
          feels: Math.round(j.current?.apparent_temperature ?? j.current?.temperature_2m ?? 0),
          humidity: Math.round(j.current?.relative_humidity_2m ?? 0),
          code: Number(j.current?.weather_code ?? 0),
          wind: Math.round(j.current?.wind_speed_10m ?? 0),
          uv: Number(j.current?.uv_index ?? 0),
          sunrise: j.daily?.sunrise?.[0] ?? null,
          sunset: j.daily?.sunset?.[0] ?? null,
        });
        setHourly({
          time: j.hourly?.time ?? [],
          precipitation_probability: j.hourly?.precipitation_probability ?? [],
          weather_code: j.hourly?.weather_code ?? [],
          wind_speed_10m: j.hourly?.wind_speed_10m ?? [],
          uv_index: j.hourly?.uv_index ?? [],
          apparent_temperature: j.hourly?.apparent_temperature ?? [],
          relative_humidity_2m: j.hourly?.relative_humidity_2m ?? [],
        });
        setWxStatus("ready");
      } catch (e: any) {
        if (e?.name === "AbortError") return;
        setWxStatus("error");
      }
    })();
    return () => ctrl.abort();
  }, [lat, lng]);

  // Prayer times — Batch 1D+:
  //  1. Malaysia mapped JAKIM zone → official e-Solat (period=week, target
  //     date computed in Asia/KL from session startAt so midnight-crossing
  //     sessions get the correct calendar day).
  //  2. Singapore box → official MUIS (target date in Asia/Singapore).
  //  3. Everything else / any upstream failure → deterministic AlAdhan
  //     calculation method labelled as CALCULATED REFERENCE.
  // Stale state is cleared on every coord/startAt change.
  useEffect(() => {
    setTimings(null);
    setPrayerTz(null);
    setPrayerFetchedAt(null);
    setPrayerAuthority(null);
    const method = resolvePrayerMethod(lat, lng);
    setPrayerMethod(method);
    const jakimZone = resolveJakimZone(lat, lng);
    const sgVenue = isLikelySingapore(lat, lng);
    const trDistrict = resolveDiyanetDistrict(lat, lng);

    const ref = startAt ? new Date(startAt) : new Date();
    const validRef = !Number.isNaN(ref.getTime());
    const ctrl = new AbortController();
    (async () => {
      // Path 1a — official JAKIM (Malaysia)
      if (jakimZone && validRef) {
        try {
          const targetKl = localDateInTz(ref, "Asia/Kuala_Lumpur");
          const off = await getJakimOfficialTimes({ data: { zone: jakimZone.code, date: targetKl } });
          if (off?.ok) {
            setTimings(off.timings);
            setPrayerTz(off.timezone);
            setPrayerAuthority({
              kind: "official",
              label: off.source,
              sublabel: `zone ${jakimZone.code}`,
            });
            setPrayerFetchedAt(Date.now());
            return;
          }
        } catch { /* fall through */ }
      }

      // Path 1b — official MUIS (Singapore)
      if (sgVenue && validRef) {
        try {
          const targetSg = localDateInTz(ref, "Asia/Singapore");
          const off = await getMuisOfficialTimes({ data: { date: targetSg } });
          if (off?.ok) {
            setTimings(off.timings);
            setPrayerTz(off.timezone);
            setPrayerAuthority({ kind: "official", label: off.source, sublabel: targetSg });
            setPrayerFetchedAt(Date.now());
            return;
          }
        } catch { /* fall through */ }
      }

      // Path 1c — Diyanet (Turkey). Fetched from the public ezanvakti mirror
      // (ezanvakti.emushaf.net), which is NOT the official Diyanet API. We
      // therefore surface these timings as a calculation reference, never as
      // "official". If the mirror fails, we fall through to AlAdhan below.
      if (trDistrict && validRef) {
        try {
          const targetTr = localDateInTz(ref, "Europe/Istanbul");
          const off = await getDiyanetOfficialTimes({ data: { districtId: trDistrict.id, date: targetTr } });
          if (off?.ok) {
            setTimings(off.timings);
            setPrayerTz(off.timezone);
            setPrayerAuthority({ kind: "calculated", method: { id: 13, name: `Diyanet method · ${trDistrict.name}` } });
            setPrayerFetchedAt(Date.now());
            return;
          }
        } catch { /* fall through */ }
      }

      // Path 2 — calculated reference via AlAdhan
      try {
        if (!validRef) return;
        const yyyy = ref.getUTCFullYear();
        const mm = String(ref.getUTCMonth() + 1).padStart(2, "0");
        const dd = String(ref.getUTCDate()).padStart(2, "0");
        const utcDate = `${dd}-${mm}-${yyyy}`;
        const url = `https://api.aladhan.com/v1/timings/${utcDate}?latitude=${lat}&longitude=${lng}&method=${method.id}`;
        const r = await fetch(url, { signal: ctrl.signal });
        if (!r.ok) return;
        const j = await r.json();
        const tz: string | null = j?.data?.meta?.timezone ?? null;
        const validTz = isValidIanaTimezone(tz) ? tz : null;

        if (validTz) {
          const localYmd = localDateInTz(ref, validTz);
          const [ly, lm, ld] = localYmd.split("-");
          const localDate = `${ld}-${lm}-${ly}`;
          if (localDate !== utcDate) {
            const r2 = await fetch(
              `https://api.aladhan.com/v1/timings/${localDate}?latitude=${lat}&longitude=${lng}&method=${method.id}`,
              { signal: ctrl.signal },
            );
            if (r2.ok) {
              const j2 = await r2.json();
              setTimings(j2?.data?.timings ?? null);
              setPrayerTz(validTz);
              setPrayerAuthority({ kind: "calculated", method });
              setPrayerFetchedAt(Date.now());
              return;
            }
          }
        }
        setTimings(j?.data?.timings ?? null);
        setPrayerTz(validTz);
        setPrayerAuthority({ kind: "calculated", method });
        setPrayerFetchedAt(Date.now());
      } catch { /* silent */ }
    })();
    return () => ctrl.abort();
  }, [lat, lng, startAt]);

  // Nearest mosque
  useEffect(() => {
    const ctrl = new AbortController();
    (async () => {
      try {
        const radius = 5000;
        const query = `[out:json][timeout:8];(node["amenity"="place_of_worship"]["religion"="muslim"](around:${radius},${lat},${lng}););out 8;`;
        const r = await fetch("https://overpass-api.de/api/interpreter", {
          method: "POST",
          body: query,
          signal: ctrl.signal,
        });
        if (!r.ok) return;
        const j = await r.json();
        const items: any[] = j?.elements ?? [];
        if (!items.length) return;
        const ranked = items
          .map((it) => ({
            name: it.tags?.name ?? "Local mosque",
            lat: it.lat,
            lng: it.lon,
            km: haversineKm({ lat, lng }, { lat: it.lat, lng: it.lon }),
          }))
          .sort((a, b) => a.km - b.km);
        setMosque(ranked[0] ?? null);
      } catch { /* silent */ }
    })();
    return () => ctrl.abort();
  }, [lat, lng]);

  // Device orientation (smoothed) for Qibla compass
  useEffect(() => {
    if (typeof window === "undefined") return;
    let smoothed: number | null = null;
    const handler = (ev: DeviceOrientationEvent) => {
      // iOS uses webkitCompassHeading (true heading), others use alpha
      const anyEv = ev as any;
      let h: number | null = null;
      if (typeof anyEv.webkitCompassHeading === "number") h = anyEv.webkitCompassHeading;
      else if (typeof ev.alpha === "number") h = 360 - ev.alpha;
      if (h == null || Number.isNaN(h)) return;
      h = ((h % 360) + 360) % 360;
      // exponential smoothing
      if (smoothed == null) smoothed = h;
      else {
        let delta = h - smoothed;
        if (delta > 180) delta -= 360;
        if (delta < -180) delta += 360;
        smoothed = ((smoothed + delta * 0.18) + 360) % 360;
      }
      setHeading(smoothed);
      setOrientReady(true);
    };
    // iOS gating: only attach if permission granted (or not required)
    const anyDOE = (typeof DeviceOrientationEvent !== "undefined" ? (DeviceOrientationEvent as any) : null);
    if (anyDOE && typeof anyDOE.requestPermission === "function") {
      // We can't auto-prompt without a user gesture. Listener is attached on tap (see button).
      return;
    }
    window.addEventListener("deviceorientationabsolute" as any, handler as any, true);
    window.addEventListener("deviceorientation", handler as any, true);
    return () => {
      window.removeEventListener("deviceorientationabsolute" as any, handler as any, true);
      window.removeEventListener("deviceorientation", handler as any, true);
    };
  }, []);

  const enableCompass = async () => {
    try {
      const anyDOE = (typeof DeviceOrientationEvent !== "undefined" ? (DeviceOrientationEvent as any) : null);
      if (anyDOE && typeof anyDOE.requestPermission === "function") {
        const res = await anyDOE.requestPermission();
        if (res !== "granted") return;
      }
      const handler = (ev: DeviceOrientationEvent) => {
        const anyEv = ev as any;
        let h: number | null = null;
        if (typeof anyEv.webkitCompassHeading === "number") h = anyEv.webkitCompassHeading;
        else if (typeof ev.alpha === "number") h = 360 - ev.alpha;
        if (h == null || Number.isNaN(h)) return;
        h = ((h % 360) + 360) % 360;
        setHeading((prev) => {
          if (prev == null) return h!;
          let delta = h! - prev;
          if (delta > 180) delta -= 360;
          if (delta < -180) delta += 360;
          return ((prev + delta * 0.18) + 360) % 360;
        });
        setOrientReady(true);
      };
      window.addEventListener("deviceorientationabsolute" as any, handler as any, true);
      window.addEventListener("deviceorientation", handler as any, true);
    } catch { /* silent */ }
  };

  // Derived
  const dist = userPos ? haversineKm(userPos, { lat, lng }) : null;
  // Drive-time intentionally removed — no routing provider is wired, so a
  // fixed-speed estimate would fabricate ETA. Distance below is haversine
  // and is labelled as straight-line.
  const driveMin: number | null = null;
  const qibla = useMemo(() => qiblaBearing({ lat, lng }), [lat, lng]);
  const qiblaRound = Math.round(qibla);

  // Arrow rotation: when we have heading, arrow points to actual Qibla from current facing
  const arrowDeg = heading != null ? (qibla - heading + 360) % 360 : qibla;
  // Graceful guidance fallback when device heading isn't available:
  // give walkers a usable cardinal direction instead of a raw bearing.
  const cardinal = useMemo(() => cardinalFromBearing(qibla), [qibla]);
  const guidance =
    heading != null
      ? qiblaGuidance(arrowDeg)
      : `Face ${cardinal}`;

  const outdoor = isOutdoorContext(sport, venueName, venueAddress);

  // Session-window relevance: show weather only when the session is
  // happening soon (≤ 12h before start), live, or ended < 2h ago.
  // Outside this window the forecast isn't actionable, so we hide it.
  const inWindow = useMemo(() => {
    const now = Date.now();
    const start = startAt ? new Date(startAt).getTime() : null;
    const end = endAt ? new Date(endAt).getTime() : null;
    if (start == null) return true; // no time → always relevant
    if (end != null && now > end + 2 * 60 * 60 * 1000) return false; // long over
    if (now < start - 12 * 60 * 60 * 1000) return false; // far future
    return true;
  }, [startAt, endAt]);
  const risk = useMemo(
    () => analyzeWindow(hourly, startAt, endAt, current, sport),
    [hourly, startAt, endAt, current, sport],
  );
  // Gating: weather intelligence shows for ALL sports (outdoor and indoor)
  // as long as we're inside the relevant session forecast window.
  const showOutdoorIntel = risk != null;

  // Animation class tied to the computed risk tone (NOT the raw wx kind):
  // storm → flash, moderate → rain fall, low/ideal → drift/spin.
  const wxAnimClass = useMemo(() => {
    if (!risk) return current ? `psm-wx-${weatherKind(current.code) === "clear" ? "clear" : "cloudy"}` : "";
    if (risk.tone === "storm") return "psm-wx-storm";
    if (risk.tone === "moderate") return "psm-wx-rain";
    if (risk.tone === "low") return "psm-wx-cloudy";
    return "psm-wx-clear";
  }, [risk, current]);

  // Host alert wiring
  const notifyFn = useServerFn(notifyOutdoorWeatherRisk);
  const [alerting, setAlerting] = useState(false);
  const sendAlert = async () => {
    if (!risk || !isHost) return;
    if (risk.tone !== "moderate" && risk.tone !== "storm") return;
    setAlerting(true);
    try {
      const res = await notifyFn({
        data: {
          sessionId: props.sessionId,
          tone: risk.tone,
          badge: risk.badge,
          message: risk.message,
        },
      });
      if (res?.sent && res.sent > 0) {
        toast.success(`Weather alert sent to ${res.sent} player${res.sent === 1 ? "" : "s"}.`);
      } else if (res?.skipped === "filtered") {
        toast("Alert filtered for some players.", {
          description: "Quiet hours, cooldowns, or notification preferences applied.",
        });
      } else {
        toast("No one to notify yet.");
      }
    } catch (e: any) {
      toast.error(e?.message ?? "Could not send alert.");
    } finally {
      setAlerting(false);
    }
  };

  const wxKind = current ? weatherKind(current.code) : null;
  const wxLabel = current ? weatherLabel(current.code) : null;

  // Sunset hint
  const sunsetHint = useMemo(() => {
    if (!current?.sunset) return null;
    const sun = new Date(current.sunset);
    const now = new Date();
    const diffMin = Math.round((sun.getTime() - now.getTime()) / 60000);
    if (diffMin > 0 && diffMin < 120) return `Sunset in ${diffMin} min`;
    if (diffMin <= 0 && diffMin > -180) return "Floodlights · after sunset";
    return null;
  }, [current?.sunset]);

  const prayerRef = useMemo(() => {
    if (!startAt) return new Date();
    const d = new Date(startAt);
    return Number.isNaN(d.getTime()) ? new Date() : d;
  }, [startAt]);
  const prayer = useMemo(() => nextPrayer(timings, prayerRef), [timings, prayerRef]);
  const prayerAnchoredToSession = !!startAt;
  const prayerNearTime = prayer?.mins != null && prayer.mins <= 30;
  const prayerMsg = prayer ? PRAYER_ENCOURAGEMENT[prayer.name] : null;

  // Tone classes
  const riskTone = risk?.tone ?? "ideal";
  const toneClasses: Record<RiskTone, { ring: string; chip: string; dot: string; text: string }> = {
    ideal:    { ring: "border-emerald-core/40", chip: "bg-emerald-core/15 text-emerald-glow border-emerald-core/30", dot: "bg-emerald-glow", text: "text-emerald-glow" },
    low:      { ring: "border-emerald-core/30", chip: "bg-emerald-core/10 text-emerald-glow border-emerald-core/20", dot: "bg-emerald-glow", text: "text-emerald-glow" },
    moderate: { ring: "border-amber-300/40", chip: "bg-amber-300/10 text-amber-100 border-amber-300/30", dot: "bg-amber-300", text: "text-amber-100" },
    storm:    { ring: "border-rose-500/50", chip: "bg-rose-500/10 text-rose-200 border-rose-500/30", dot: "bg-rose-400", text: "text-rose-200" },
  };
  const t = toneClasses[riskTone];

  const directionsLink = getVenueDirectionsLink({
    ...EMPTY_VENUE_DRAFT,
    name: venueName ?? title ?? null,
    formattedAddress: venueAddress ?? null,
    coordinates: toVenueCoordinates(lat, lng),
  });
  const directionsHref = directionsLink.available ? directionsLink.href : null;

  return (
    <div className="relative">
      <style>{`
        .psm-divicon { background: transparent; border: 0; }
        .psm-marker { position: relative; width: 56px; height: 56px; }
        .psm-pulse {
          position: absolute; inset: 0; margin: auto; width: 56px; height: 56px;
          border-radius: 9999px; border: 2px solid rgba(52,211,153,0.55);
          box-shadow: 0 0 24px 4px rgba(52,211,153,0.35);
          animation: psm-pulse 2.4s ease-out infinite;
        }
        .psm-pulse-2 { animation-delay: 1.2s; border-color: rgba(245,200,99,0.55); box-shadow: 0 0 22px 4px rgba(245,200,99,0.30); }
        .psm-core {
          position: absolute; inset: 0; margin: auto; width: 18px; height: 18px;
          border-radius: 9999px;
          background: radial-gradient(circle at 30% 30%, #fef3c7, #f5c863 45%, #10b981 100%);
          box-shadow: 0 0 14px 3px rgba(245,200,99,0.7), 0 0 28px 6px rgba(16,185,129,0.45);
        }
        @keyframes psm-pulse {
          0% { transform: scale(0.6); opacity: 0.9; }
          80% { transform: scale(1.9); opacity: 0; }
          100% { transform: scale(1.9); opacity: 0; }
        }
        .psm-ambient {
          position: absolute; inset: -20%; pointer-events: none;
          background:
            radial-gradient(40% 40% at 30% 30%, rgba(16,185,129,0.18), transparent 60%),
            radial-gradient(40% 40% at 70% 70%, rgba(245,200,99,0.14), transparent 60%);
          filter: blur(20px);
          animation: psm-drift 14s ease-in-out infinite alternate;
        }
        @keyframes psm-drift {
          0% { transform: translate(-2%, -2%) scale(1); }
          100% { transform: translate(2%, 2%) scale(1.05); }
        }
        .psm-shell { box-shadow: inset 0 0 0 1px rgba(245,200,99,0.18), 0 20px 60px -20px rgba(16,185,129,0.35); }

        /* Weather animations */
        @keyframes psm-cloud-drift { 0%,100% { transform: translateX(-2px); } 50% { transform: translateX(2px); } }
        @keyframes psm-rain-fall   { 0% { transform: translateY(-2px); opacity: 0.4 } 50% { opacity: 1 } 100% { transform: translateY(3px); opacity: 0.4 } }
        @keyframes psm-storm-flash { 0%,92%,100% { opacity: 1 } 94% { opacity: 0.35 } 96% { opacity: 1 } }
        @keyframes psm-sun-spin    { from { transform: rotate(0) } to { transform: rotate(360deg) } }
        .psm-wx-clear  { animation: psm-sun-spin 18s linear infinite; }
        .psm-wx-cloudy { animation: psm-cloud-drift 6s ease-in-out infinite; }
        .psm-wx-rain   { animation: psm-rain-fall 1.6s ease-in-out infinite; }
        .psm-wx-storm  { animation: psm-storm-flash 3.6s ease-in-out infinite; }

        /* Qibla compass */
        .psm-compass-ring {
          background:
            conic-gradient(from 0deg,
              rgba(52,211,153,0.55), rgba(245,200,99,0.35), rgba(52,211,153,0.55));
          padding: 2px; border-radius: 9999px;
        }
        .psm-compass-face {
          background: radial-gradient(circle at 50% 30%, rgba(16,185,129,0.12), rgba(0,0,0,0.7) 70%);
          border-radius: 9999px;
        }
        .psm-kaaba-glow {
          box-shadow: 0 0 14px 3px rgba(245,200,99,0.55), 0 0 0 1px rgba(245,200,99,0.6);
        }
        @keyframes psm-kaaba-breathe {
          0%,100% { opacity: 0.85; transform: scale(1) }
          50%     { opacity: 1;    transform: scale(1.08) }
        }
        .psm-kaaba-breathe { animation: psm-kaaba-breathe 2.6s ease-in-out infinite; }
        .psm-arrow { transition: transform 280ms cubic-bezier(0.22,1,0.36,1); transform-origin: 50% 75%; }

        /* Prayer breathing pulse near time */
        @keyframes psm-prayer-pulse {
          0%,100% { box-shadow: 0 0 0 0 rgba(245,200,99,0.0), inset 0 0 0 1px rgba(245,200,99,0.25); }
          50%     { box-shadow: 0 0 22px 0 rgba(245,200,99,0.35), inset 0 0 0 1px rgba(245,200,99,0.5); }
        }
        .psm-prayer-pulse { animation: psm-prayer-pulse 3.2s ease-in-out infinite; }

        /* Comfort meter */
        .psm-meter-track { background: linear-gradient(90deg, rgba(244,63,94,0.45), rgba(245,200,99,0.45), rgba(52,211,153,0.55)); }
      `}</style>

      {/* Map shell */}
      <div
        className="psm-shell relative overflow-hidden rounded-3xl border border-white/5 bg-black"
        style={{ height }}
      >
        <div ref={ref} style={{ height: "100%", width: "100%" }} role="region" aria-label={`Live map for ${title}`} />
        <div className="psm-ambient" aria-hidden />

        {/* Top-right chips */}
        <div className="pointer-events-none absolute right-3 top-3 flex flex-col items-end gap-2">
          {current && wxKind && (
            <div className={`pointer-events-auto flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-medium backdrop-blur-xl ${t.chip}`}>
              <span className={wxAnimClass}>
                <WeatherGlyph kind={wxKind} className="" />
              </span>
              <span>{current.temp}°</span>
              <span className="opacity-70">· {wxLabel}</span>
            </div>
          )}
          {current && (
            <div className="pointer-events-auto flex items-center gap-2 rounded-full border border-white/10 bg-black/55 px-3 py-1 text-[11px] text-mist backdrop-blur-xl">
              <span className="inline-flex items-center gap-1"><Thermometer className="h-3 w-3 text-emerald-glow/80" />feels {current.feels}°</span>
              <span className="h-3 w-px bg-white/15" />
              <span className="inline-flex items-center gap-1"><Droplets className="h-3 w-3 text-emerald-glow/80" />{current.humidity}%</span>
            </div>
          )}
          {current && (
            <div className="pointer-events-auto flex items-center gap-1.5 rounded-full border border-white/10 bg-black/55 px-3 py-1 text-[11px] text-mist backdrop-blur-xl">
              <Wind className="h-3 w-3 text-emerald-glow/80" />
              <span>{current.wind} km/h</span>
            </div>
          )}
          {sunsetHint && (
            <div className="pointer-events-auto flex items-center gap-1.5 rounded-full border border-amber-300/30 bg-amber-300/10 px-3 py-1 text-[11px] text-amber-100 backdrop-blur-xl">
              <Sunset className="h-3 w-3" />
              <span>{sunsetHint}</span>
            </div>
          )}
          {dist != null && (
            <div
              className="pointer-events-auto flex items-center gap-1.5 rounded-full border border-gold/30 bg-gold/10 px-3 py-1 text-[11px] font-semibold text-gold backdrop-blur-xl"
              title="Straight-line distance from your location"
            >
              <Navigation className="h-3 w-3" />
              <span>{dist.toFixed(1)} km</span>
              <span className="opacity-70">· straight-line</span>
            </div>
          )}
        </div>

        {/* Floating glass venue card */}
        <div className="absolute inset-x-3 bottom-3 rounded-2xl border border-white/10 bg-black/55 p-3 backdrop-blur-2xl">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.22em] text-emerald-glow">
                <Flame className="h-3 w-3" />
                <span>Live venue</span>
                {playFormat && (
                  <span className="rounded-full bg-emerald-core/15 px-2 py-0.5 text-[9px] text-emerald-glow">
                    {playFormat}
                  </span>
                )}
              </div>
              <div className="mt-1 truncate text-sm font-semibold text-pearl">
                {venueName ?? title}
              </div>
              {venueAddress && (
                <div className="mt-0.5 flex items-center gap-1 truncate text-[11px] text-mist">
                  <MapPin className="h-3 w-3 shrink-0" />
                  <span className="truncate">{venueAddress}</span>
                </div>
              )}
              {risk && (
                <p className={`mt-2 inline-flex items-start gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-medium ${t.chip}`}>
                  {riskTone === "storm" ? <ShieldAlert className="mt-px h-3 w-3 shrink-0" /> : riskTone === "moderate" ? <CloudRain className="mt-px h-3 w-3 shrink-0" /> : <ShieldCheck className="mt-px h-3 w-3 shrink-0" />}
                  <span className="truncate">{risk.message}</span>
                </p>
              )}
            </div>
            <div className="flex shrink-0 flex-col gap-1.5">
              {directionsHref ? (
                <a
                  href={directionsHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`Open directions to ${venueName ?? title} in Google Maps (opens in new tab)`}
                  className="inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-emerald-core to-emerald-glow px-3 py-1.5 text-[11px] font-bold text-black shadow-lg shadow-emerald-core/30 active:scale-95"
                >
                  <Navigation className="h-3 w-3" />
                  Navigate
                </a>
              ) : (
                <span
                  className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-[11px] font-medium text-mist/60"
                  title={VENUE_DIRECTIONS_UNAVAILABLE_COPY}
                >
                  <Navigation className="h-3 w-3" />
                  Directions unavailable
                </span>
              )}
            </div>
          </div>
          {isHost && dist != null && (
            <div className="mt-2 flex items-center gap-2 rounded-xl border border-emerald-core/20 bg-emerald-core/5 px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-emerald-glow">
              <span className="inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-glow" />
              Active roster · {joinedCount}/{capacity}
            </div>
          )}
        </div>
      </div>

      {/* ─── Outdoor Session Intelligence ─── */}
      {!risk && wxStatus === "loading" && (
        <div className="mt-3 flex items-center gap-3 rounded-2xl border border-white/10 bg-card/60 p-3.5">
          <span className="grid h-7 w-7 place-items-center rounded-full border border-emerald-core/30 bg-emerald-core/10">
            <Sparkles className="h-3.5 w-3.5 animate-pulse text-emerald-glow" />
          </span>
          <div>
            <div className="text-[9px] font-bold uppercase tracking-[0.22em] text-mist">Forecast window</div>
            <div className="text-[12px] font-semibold text-pearl/90">Fetching forecast…</div>
          </div>
        </div>
      )}
      {!risk && wxStatus === "error" && (
        <div className="mt-3 flex items-center gap-3 rounded-2xl border border-amber-400/20 bg-amber-400/5 p-3.5">
          <span className="grid h-7 w-7 place-items-center rounded-full border border-amber-400/30 bg-amber-400/10">
            <ShieldAlert className="h-3.5 w-3.5 text-amber-300" />
          </span>
          <div>
            <div className="text-[9px] font-bold uppercase tracking-[0.22em] text-mist">Forecast window</div>
            <div className="text-[12px] font-semibold text-pearl/90">Weather forecast unavailable</div>
            <div className="text-[10.5px] text-mist">We'll retry automatically — check again shortly.</div>
          </div>
        </div>
      )}
      {showOutdoorIntel && risk && (
        <div className={`mt-3 overflow-hidden rounded-2xl border ${t.ring} bg-gradient-to-br from-black/40 via-card to-card p-3.5 shadow-[0_20px_50px_-30px_rgba(16,185,129,0.4)]`}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className={`grid h-7 w-7 place-items-center rounded-full ${t.chip} border ${wxAnimClass}`}>
                {wxKind ? <WeatherGlyph kind={wxKind} className="h-3.5 w-3.5" /> : <Sparkles className="h-3.5 w-3.5" />}
              </span>
              <div>
                <div className="text-[9px] font-bold uppercase tracking-[0.22em] text-mist">Forecast window</div>
                <div className={`text-[12px] font-semibold ${t.text}`}>{risk.badge.toUpperCase()}</div>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <span className={`inline-block h-1.5 w-1.5 rounded-full ${t.dot} ${riskTone === "storm" ? "animate-pulse" : ""}`} />
              <span className="text-[10px] uppercase tracking-[0.18em] text-mist">{risk.tone === "ideal" ? "Forecast" : risk.tone === "low" ? "Low risk" : risk.tone === "moderate" ? "Caution" : "Risk"}</span>
            </div>
          </div>

          <p className="mt-2.5 text-[12.5px] leading-relaxed text-pearl">{risk.message}</p>

          {/* Comfort meter */}
          <div className="mt-3">
            <div className="flex items-center justify-between text-[10px] text-mist">
              <span className="uppercase tracking-[0.18em]">Session comfort</span>
              <span className="font-semibold text-pearl">{risk.comfort}/100</span>
            </div>
            <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-white/5">
              <div className="psm-meter-track h-full rounded-full transition-all duration-700" style={{ width: `${risk.comfort}%` }} />
            </div>
          </div>

          {/* Stat chips */}
          <div className="mt-3 flex flex-wrap gap-1.5">
            {risk.rainPct != null && (
              <IntelChip icon={<CloudRain className="h-3 w-3" />} label={`${risk.rainPct}% rain`} tone={risk.rainPct >= 60 ? "rose" : risk.rainPct >= 30 ? "amber" : "emerald"} />
            )}
            {risk.hasStorm && (
              <IntelChip icon={<CloudLightning className="h-3 w-3" />} label="Storm possible" tone="rose" />
            )}
            {risk.feels != null && (
              <IntelChip icon={<Thermometer className="h-3 w-3" />} label={`feels ${risk.feels}°`} tone="emerald" />
            )}
            {risk.maxWind != null && risk.maxWind >= 15 && (
              <IntelChip icon={<Wind className="h-3 w-3" />} label={`${risk.maxWind} km/h wind`} tone={risk.maxWind >= 35 ? "amber" : "emerald"} />
            )}
            {risk.maxUv != null && risk.maxUv >= 6 && (
              <IntelChip icon={<Sun className="h-3 w-3" />} label={`UV ${risk.maxUv}`} tone={risk.maxUv >= 8 ? "amber" : "emerald"} />
            )}
            {current && current.humidity >= 70 && (
              <IntelChip icon={<Droplets className="h-3 w-3" />} label={`humid ${current.humidity}%`} tone="amber" />
            )}
          </div>
          <p className="mt-2 text-[10px] italic text-mist/80">Forecast is probabilistic — conditions may change closer to the session.</p>

          {isHost && (risk.tone === "moderate" || risk.tone === "storm") && (
            <button
              type="button"
              onClick={sendAlert}
              disabled={alerting}
              className={`mt-3 inline-flex w-full items-center justify-center gap-2 rounded-full border px-3 py-2 text-[11px] font-bold uppercase tracking-[0.18em] transition active:scale-[0.98] disabled:opacity-60 ${t.chip}`}
            >
              <BellRing className="h-3.5 w-3.5" />
              {alerting ? "Sending…" : "Warn players about weather"}
            </button>
          )}
        </div>
      )}

      {/* ─── Deen strip: Prayer · Mosque · Qibla compass ─── */}
      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
        {/* Premium prayer card */}
        {prayer && prayerTz && prayerAuthority && (
          <div className={`relative overflow-hidden rounded-2xl border border-emerald-core/25 bg-gradient-to-br from-emerald-core/12 via-black/30 to-transparent p-3 ${prayerNearTime ? "psm-prayer-pulse" : ""}`}>
            <div className="pointer-events-none absolute -right-6 -top-6 h-20 w-20 rounded-full bg-amber-300/15 blur-2xl" />
            <div className="relative">
              <div className="flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-[0.22em] text-emerald-glow">
                <MoonStar className="h-3 w-3" />
                {prayerAnchoredToSession ? "Prayer near session" : "Next prayer"}
              </div>
              <div className="mt-1 font-display text-base font-bold text-pearl">
                {prayer.name} · {prayer.at ? to12h(prayer.at) : "—"}
                {tzShortName(prayerTz) && (
                  <span className="ml-1 text-[10px] font-medium text-mist">{tzShortName(prayerTz)}</span>
                )}
              </div>
              {prayer.mins != null && (
                <div className="text-[11px] text-mist">
                  {prayerAnchoredToSession ? `${prayer.mins} min after session start` : `in ${prayer.mins} min`}
                </div>
              )}
              <p className="mt-2 text-[10px] leading-relaxed text-mist/80">
                {prayerAuthority.kind === "official"
                  ? `${prayerAuthority.label} · ${prayerAuthority.sublabel}`
                  : `Calculation reference · ${prayerAuthority.method.name}`}
              </p>
            </div>
          </div>
        )}

        {/* Mosque */}
        {mosque && (
          <a
            href={buildVenueDirectionsUrl({ latitude: mosque.lat, longitude: mosque.lng, venueName: "Nearest masjid" }) ?? "#"}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-2xl border border-gold/20 bg-gradient-to-br from-gold/10 to-transparent p-3 active:scale-[0.99]"
          >
            <div className="flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-[0.22em] text-gold">
              <MoonStar className="h-3 w-3" />
              Nearest masjid
            </div>
            <div className="mt-1 truncate font-display text-sm font-bold text-pearl">
              {mosque.name}
            </div>
            <div className="text-[11px] text-mist">{mosque.km.toFixed(1)} km away</div>
          </a>
        )}

        {/* Qibla compass — premium */}
        <div className="rounded-2xl border border-emerald-core/20 bg-gradient-to-br from-black/40 to-black/10 p-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-[0.22em] text-mist">
              <Compass className="h-3 w-3" />
              Qibla
            </div>
            {!orientReady && typeof window !== "undefined" && (
              <button
                type="button"
                onClick={enableCompass}
                className="rounded-full border border-emerald-core/30 bg-emerald-core/10 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-emerald-glow"
              >
                Enable
              </button>
            )}
          </div>

          <div className="mt-2 flex items-center gap-3">
            <div className="psm-compass-ring shrink-0">
              <div className="psm-compass-face relative grid h-20 w-20 place-items-center">
                {/* Cardinal markers */}
                <span className="absolute top-1 text-[8px] font-bold text-mist">N</span>
                <span className="absolute bottom-1 text-[8px] font-bold text-mist/70">S</span>
                <span className="absolute left-1 text-[8px] font-bold text-mist/70">W</span>
                <span className="absolute right-1 text-[8px] font-bold text-mist/70">E</span>

                {/* Kaabah glyph at top (Qibla target) */}
                <div
                  className="psm-arrow absolute inset-0"
                  style={{ transform: `rotate(${arrowDeg}deg)` }}
                  aria-hidden
                >
                  <div className="absolute left-1/2 top-1 -translate-x-1/2">
                    <div className="psm-kaaba-glow psm-kaaba-breathe grid h-4 w-4 place-items-center rounded-sm bg-gradient-to-b from-amber-200 to-amber-500 text-[9px] font-black text-black">
                      ﷽
                    </div>
                  </div>
                  {/* Arrow shaft from center → Kaabah */}
                  <svg viewBox="0 0 80 80" className="absolute inset-0 h-full w-full">
                    <defs>
                      <linearGradient id="qiblaArrow" x1="0" y1="1" x2="0" y2="0">
                        <stop offset="0%" stopColor="rgba(52,211,153,0.0)" />
                        <stop offset="60%" stopColor="rgba(52,211,153,0.9)" />
                        <stop offset="100%" stopColor="rgba(245,200,99,1)" />
                      </linearGradient>
                    </defs>
                    <line x1="40" y1="42" x2="40" y2="12" stroke="url(#qiblaArrow)" strokeWidth="2.5" strokeLinecap="round" />
                    <circle cx="40" cy="42" r="2.5" fill="rgba(52,211,153,0.9)" />
                  </svg>
                </div>
              </div>
            </div>

            <div className="min-w-0">
              <div className="text-[12px] font-semibold text-pearl">{guidance}</div>
              <div className="mt-0.5 text-[10.5px] text-mist">
                {heading != null
                  ? `Bearing ${qiblaRound}° · heading ${Math.round(heading)}°`
                  : `${qiblaRound}° from true north · ${cardinal}`}
              </div>
              {!orientReady && (
                <div className="mt-1 text-[10px] text-mist/80">
                  No compass — face {cardinal}, or tap Enable for live guidance.
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function IntelChip({
  icon,
  label,
  tone = "emerald",
}: {
  icon: React.ReactNode;
  label: string;
  tone?: "emerald" | "amber" | "rose";
}) {
  const cls =
    tone === "rose"
      ? "border-rose-500/30 bg-rose-500/10 text-rose-200"
      : tone === "amber"
        ? "border-amber-300/35 bg-amber-300/10 text-amber-100"
        : "border-emerald-core/30 bg-emerald-core/10 text-emerald-glow";
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${cls}`}>
      {icon}
      {label}
    </span>
  );
}
