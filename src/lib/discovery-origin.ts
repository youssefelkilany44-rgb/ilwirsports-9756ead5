/**
 * One truthful origin for Home radar and Sessions search.
 * A manually chosen region wins over old/incorrect GPS cache, while a fresh
 * device location wins automatically until the user chooses another region.
 * Never label a regional city centre as the user's precise GPS position.
 */
import { create } from "zustand";
import { lookupCity } from "@/lib/admin-cities";
import { COUNTRY_NAMES, type Region } from "@/lib/location";
import { useRegionContext } from "@/lib/region-context";
import { useGeoStore, type GeoConfidence } from "@/lib/geo";

export type DiscoveryMode = "follow" | "device" | "region";
export type DiscoveryOrigin = {
  lat: number | null;
  lng: number | null;
  label: string;
  source: "gps" | "region" | "unknown";
  /**
   * R192: why the region branch was chosen - "user" when the person picked it,
   * anything else when it was detected. The label must not claim a choice nobody made.
   */
  regionSource?: string | null;
  confidence: GeoConfidence | "region";
  /** Regional coordinates are an approximate discovery centre, not device GPS. */
  approximate: boolean;
};

const MODE_KEY = "ilwir.discovery.mode.v1";
type ModeStore = { mode: DiscoveryMode; setMode: (next: DiscoveryMode) => void; hydrate: () => void };
export const useDiscoveryMode = create<ModeStore>((set) => ({
  mode: "follow",
  setMode: (next) => {
    set({ mode: next });
    try { if (typeof window !== "undefined") localStorage.setItem(MODE_KEY, next); } catch { /* quota */ }
  },
  hydrate: () => {
    try {
      const next = typeof window !== "undefined" ? localStorage.getItem(MODE_KEY) : null;
      if (next === "follow" || next === "device" || next === "region") set({ mode: next });
    } catch { /* no storage */ }
  },
}));

const DEFAULT_CITIES: Record<string, string> = {
  MY: "Kuala Lumpur", ID: "Jakarta", SG: "Singapore", TH: "Bangkok",
  PH: "Manila", VN: "Ho Chi Minh City", AE: "Dubai", QA: "Doha",
  SA: "Riyadh", GB: "London", FR: "Paris", DE: "Berlin", ES: "Madrid",
  IT: "Rome", NL: "Amsterdam", US: "New York", CA: "Toronto",
  AU: "Sydney", NZ: "Auckland", JP: "Tokyo", KR: "Seoul",
  CN: "Beijing", HK: "Hong Kong", TW: "Taipei", IN: "Mumbai",
  PK: "Karachi", BD: "Dhaka", EG: "Cairo", TR: "Istanbul",
  NG: "Lagos", KE: "Nairobi", ZA: "Johannesburg",
};

/** Pure resolver makes conflicts and denied-location recovery testable. */
export function resolveDiscoveryOrigin({
  region, manualOverride, mode, lat, lng, status, fromCache, confidence, area, gpsCountry = null,
}: {
  region: Region;
  manualOverride: boolean;
  mode: DiscoveryMode;
  lat: number | null;
  lng: number | null;
  status: "idle" | "loading" | "granted" | "denied" | "unavailable";
  fromCache: boolean;
  confidence: GeoConfidence;
  area: string | null;
  gpsCountry?: string | null;
}): DiscoveryOrigin {
  const validGps = status === "granted" && !fromCache
    && lat != null && lng != null && Number.isFinite(lat) && Number.isFinite(lng)
    && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
  const preferRegion = mode === "region" || (mode === "follow" && manualOverride);
  // A selected country is not a command to measure every local game from its
  // capital. When Nominatim confirms the device is in that same country,
  // calculate actual venue distances from the device. A different country,
  // denied GPS, or unresolved country must not silently override the choice.
  const deviceInSelectedCountry = !!gpsCountry && gpsCountry === region.country;
  if (validGps && (!preferRegion || deviceInSelectedCountry)) {
    return { lat, lng, label: area || "your current location", source: "gps", confidence, approximate: false };
  }

  const preferred = region.city || DEFAULT_CITIES[region.country];
  const resolved = lookupCity(preferred);
  const fallback = lookupCity(DEFAULT_CITIES[region.country]);
  const countryName = COUNTRY_NAMES[region.country] ?? region.country;
  // Only use coordinates that belong to the chosen country; never allow a
  // stale mismatched profile city to silently route Malaysia searches to Jakarta.
  const usable = resolved?.country === countryName ? resolved : fallback?.country === countryName ? fallback : null;
  if (usable) {
    return {
      lat: usable.lat,
      lng: usable.lng,
      label: usable === resolved ? (preferred ?? countryName) : (DEFAULT_CITIES[region.country] ?? countryName),
      source: "region", regionSource: region.source, confidence: "region", approximate: true,
    };
  }
  return { lat: null, lng: null, label: countryName, source: "unknown", regionSource: region.source, confidence: "none", approximate: true };
}

export function useDiscoveryOrigin(): DiscoveryOrigin {
  const { region, manualOverride } = useRegionContext();
  const mode = useDiscoveryMode((s) => s.mode);
  const lat = useGeoStore((s) => s.lat);
  const lng = useGeoStore((s) => s.lng);
  const status = useGeoStore((s) => s.status);
  const fromCache = useGeoStore((s) => s.fromCache);
  const confidence = useGeoStore((s) => s.confidence);
  const area = useGeoStore((s) => s.area);
  const gpsCountry = useGeoStore((s) => s.countryCode);
  return resolveDiscoveryOrigin({ region, manualOverride, mode, lat, lng, status, fromCache, confidence, area, gpsCountry });
}
