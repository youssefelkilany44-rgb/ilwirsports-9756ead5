import { create } from "zustand";

/**
 * Confidence buckets used by UI copy & badges.
 *  - precise:     fresh high-accuracy GPS fix (<= 100m)
 *  - approximate: fast low-accuracy fix or coarse network position
 *  - cached:      restored from last-known location, no fresh fix yet
 *  - none:        nothing known
 */
export type GeoConfidence = "precise" | "approximate" | "cached" | "none";

type GeoState = {
  lat: number | null;
  lng: number | null;
  /** Reported horizontal accuracy in meters, when known. */
  accuracy: number | null;
  status: "idle" | "loading" | "granted" | "denied" | "unavailable";
  /** True when lat/lng came from a persisted last-known location (not a fresh fix). */
  fromCache: boolean;
  /** Derived confidence — read this in UI instead of fromCache+accuracy directly. */
  confidence: GeoConfidence;
  /** Epoch ms when current lat/lng was last applied (fresh fix or cache hydrate). */
  lastUpdated: number | null;
  /** Epoch ms when request() was last invoked. */
  lastRequestedAt: number | null;
  /** Time-to-first-fix in ms (stage 1 coarse fix). null until measured. */
  ttffMs: number | null;
  area: string | null;
  areaStatus: "idle" | "loading" | "ready" | "error";
  /** Hydrate from persisted last-known location without prompting. */
  hydrateFromCache: () => boolean;
  /** Trigger geolocation. Two-stage: fast coarse fix, then upgrade to precise. */
  request: () => void;
  set: (lat: number, lng: number) => void;
  loadArea: () => Promise<void>;
};

const LAST_LOC_KEY = "ilwir.geo.lastKnown.v1";
const LAST_LOC_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7d

function readLastKnown(): { lat: number; lng: number } | null {
  if (typeof localStorage === "undefined") return null;
  try {
    const raw = localStorage.getItem(LAST_LOC_KEY);
    if (!raw) return null;
    const j = JSON.parse(raw) as { lat: number; lng: number; ts: number };
    if (!j || typeof j.lat !== "number" || typeof j.lng !== "number") return null;
    if (Date.now() - (j.ts ?? 0) > LAST_LOC_TTL_MS) return null;
    return { lat: j.lat, lng: j.lng };
  } catch {
    return null;
  }
}

function writeLastKnown(lat: number, lng: number) {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(LAST_LOC_KEY, JSON.stringify({ lat, lng, ts: Date.now() }));
  } catch {
    /* quota — ignore */
  }
}

/**
 * Reverse-geocode cache + throttle.
 *
 * Nominatim's usage policy asks for ≤1 request/sec and aggressive client-side
 * caching. We:
 *   - snap (lat,lng) to a ~1km grid (3 decimal places) so tiny GPS jitter
 *     reuses the same cached label.
 *   - persist resolved labels in localStorage for 24h so reloads + slight
 *     location changes don't re-hit the network.
 *   - enforce a 1.2s minimum gap between outbound requests.
 */
const AREA_CACHE_KEY = "ilwir.geo.areaCache.v1";
const AREA_TTL_MS = 24 * 60 * 60 * 1000;
const MIN_REQUEST_GAP_MS = 1200;
const GRID_DECIMALS = 3; // ~111m at the equator

type AreaCacheEntry = { area: string | null; ts: number };
type AreaCache = Record<string, AreaCacheEntry>;

function gridKey(lat: number, lng: number): string {
  return `${lat.toFixed(GRID_DECIMALS)},${lng.toFixed(GRID_DECIMALS)}`;
}

function readCache(): AreaCache {
  if (typeof localStorage === "undefined") return {};
  try {
    return JSON.parse(localStorage.getItem(AREA_CACHE_KEY) || "{}") as AreaCache;
  } catch {
    return {};
  }
}

function writeCache(cache: AreaCache) {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(AREA_CACHE_KEY, JSON.stringify(cache));
  } catch {
    /* quota — ignore */
  }
}

let lastRequestAt = 0;
let inflight: Promise<string | null> | null = null;
let inflightKey: string | null = null;
let geoRequestSequence = 0;

export async function reverseGeocodeArea(lat: number, lng: number): Promise<string | null> {
  const key = gridKey(lat, lng);
  const cache = readCache();
  const hit = cache[key];
  if (hit && Date.now() - hit.ts < AREA_TTL_MS) return hit.area;

  if (inflight && inflightKey === key) return inflight;

  const wait = Math.max(0, MIN_REQUEST_GAP_MS - (Date.now() - lastRequestAt));
  inflightKey = key;
  inflight = (async () => {
    if (wait) await new Promise((r) => setTimeout(r, wait));
    lastRequestAt = Date.now();
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=12&lat=${lat}&lon=${lng}`,
        { headers: { Accept: "application/json" } },
      );
      if (!res.ok) throw new Error(`reverse-geocode ${res.status}`);
      const json = (await res.json()) as { address?: Record<string, string> };
      const a = json.address ?? {};
      const area =
        a.suburb || a.neighbourhood || a.city || a.town || a.village || a.county || a.state || null;
      const next = readCache();
      next[key] = { area, ts: Date.now() };
      writeCache(next);
      return area;
    } finally {
      inflight = null;
      inflightKey = null;
    }
  })();
  return inflight;
}

export const useGeoStore = create<GeoState>((set, get) => ({
  lat: null,
  lng: null,
  accuracy: null,
  status: "idle",
  fromCache: false,
  confidence: "none",
  lastUpdated: null,
  lastRequestedAt: null,
  ttffMs: null,
  area: null,
  areaStatus: "idle",
  hydrateFromCache: () => {
    const cached = readLastKnown();
    if (!cached) return false;
    // Don't override a fresh fix.
    const cur = get();
    if (cur.lat != null && cur.lng != null && !cur.fromCache) return true;
    set({
      lat: cached.lat,
      lng: cached.lng,
      fromCache: true,
      confidence: "cached",
      status: "granted",
      lastUpdated: Date.now(),
    });
    get().loadArea();
    return true;
  },
  set: (lat, lng) => {
    set({
      lat,
      lng,
      accuracy: null,
      status: "granted",
      fromCache: false,
      confidence: "approximate",
      lastUpdated: Date.now(),
    });
    writeLastKnown(lat, lng);
    get().loadArea();
  },
  request: () => {
    if (typeof window === "undefined" || !navigator.geolocation) {
      set({ status: "unavailable" });
      return;
    }
    // Prime UI immediately with last-known cache so nearby views are instant.
    const hydrated = get().hydrateFromCache();
    const existing = get();
    const hasUsableFix = hydrated || (existing.lat != null && existing.lng != null);
    const requestedAt = Date.now();
    set({
      status: hasUsableFix ? "granted" : "loading",
      lastRequestedAt: requestedAt,
      ttffMs: null,
    });

    const requestId = ++geoRequestSequence;
    let upgraded = false;
    let firstFixAt: number | null = null;
    const applyFix = (pos: GeolocationPosition, precise: boolean) => {
      if (requestId !== geoRequestSequence) return;
      const acc = pos.coords.accuracy ?? null;
      const now = Date.now();
      if (firstFixAt == null) firstFixAt = now;
      set({
        lat: pos.coords.latitude,
        lng: pos.coords.longitude,
        accuracy: acc,
        status: "granted",
        fromCache: false,
        confidence: precise || (acc != null && acc <= 100) ? "precise" : "approximate",
        lastUpdated: now,
        ttffMs: get().ttffMs ?? firstFixAt - requestedAt,
      });
      writeLastKnown(pos.coords.latitude, pos.coords.longitude);
      get().loadArea();
    };

    const handleFailure = (err: GeolocationPositionError, final: boolean) => {
      if (requestId !== geoRequestSequence) return;
      if (err.code === err.PERMISSION_DENIED) {
        set({ status: "denied" });
        return;
      }

      const current = get();
      if (current.lat != null && current.lng != null) {
        if (current.status === "loading") set({ status: "granted" });
        return;
      }

      // The coarse lookup is the UX deadline. Render the regional feed after
      // it expires while the precise lookup continues quietly in background.
      if (!final || current.status === "loading") set({ status: "unavailable" });
    };

    // Stage 1 — fast, low-accuracy fix. Short timeout so the badge can flip
    // from "Locating" → "Cached"/"Approximate" quickly rather than spinning.
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (!upgraded) applyFix(pos, false);
      },
      (err) => {
        handleFailure(err, false);
      },
      { enableHighAccuracy: false, timeout: 2500, maximumAge: 5 * 60_000 },
    );

    // Stage 2 — high-accuracy upgrade. Replaces the coarse fix when ready.
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        upgraded = true;
        applyFix(pos, true);
      },
      (err) => {
        handleFailure(err, true);
      },
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 30_000 },
    );
  },
  loadArea: async () => {
    const { lat, lng, areaStatus, area: prevArea } = get();
    if (lat == null || lng == null) return;
    if (areaStatus === "loading") return;
    set({ areaStatus: "loading" });
    try {
      const area = await reverseGeocodeArea(lat, lng);
      // Keep last known good label if the new lookup returns null but we had one.
      const finalArea = area ?? prevArea ?? null;
      set({ area: finalArea, areaStatus: finalArea ? "ready" : "error" });
    } catch {
      set({ areaStatus: "error" });
    }
  },
}));

export function haversine(lat1: number, lng1: number, lat2: number, lng2: number) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}
