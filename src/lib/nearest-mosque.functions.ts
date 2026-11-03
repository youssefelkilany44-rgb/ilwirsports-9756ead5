/**
 * getNearestMosque — honest, key-less mosque lookup around a venue.
 *
 * Data source: OpenStreetMap Overpass API (free, no key). We query
 * `amenity=place_of_worship` filtered by `religion=muslim` within a
 * radius around the venue coordinates and return the closest one with a
 * name.
 *
 * NEVER fabricate a mosque. If Overpass fails, times out, or returns no
 * hits, we return `{ found: false }` so the UI can render an honest
 * "No nearby mosque found yet" fallback. Session-detail pages must not
 * block on this call.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

export type NearestMosqueHit = {
  found: true;
  name: string;
  distance_m: number;
  lat: number;
  lng: number;
  address: string | null;
  osm_url: string;
  /** Where this response was served from — useful for reliability dashboards. */
  cache_source?: "memory" | "db" | "overpass";
  /** Overpass round-trip time in ms (null when served from cache). */
  overpass_latency_ms?: number | null;
};
export type NearestMosqueMiss = {
  found: false;
  reason: "no_results" | "unavailable";
  cache_source?: "memory" | "db" | "overpass";
  overpass_latency_ms?: number | null;
};
export type NearestMosqueResult = NearestMosqueHit | NearestMosqueMiss;

// Two-layer cache:
//  1. In-process Map (per-worker, ms-fast). Wiped on restart.
//  2. Postgres table `nearest_mosque_cache` — persists across server
//     restarts and is shared across worker instances. Mosques rarely
//     move, so hits are cached for 30 days; misses / failures use a
//     shorter TTL so a transient Overpass outage clears quickly.
const HIT_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const MISS_TTL_MS = 30 * 60 * 1000; // 30 minutes — a genuine "nothing here"
// A failed lookup is not evidence that no mosque exists. Cache outages briefly
// so one Overpass wobble does not hide the mosque for half an hour.
const UNAVAILABLE_TTL_MS = 5 * 60 * 1000;

/**
 * Overpass is a shared free API and each instance goes down independently.
 * Rotating mirrors on retry is the difference between "Couldn't reach the
 * mosque directory" and a result.
 */
const OVERPASS_ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
] as const;
const cache = new Map<string, { at: number; ttl: number; value: NearestMosqueResult }>();

// --- Rate limiting + backoff for Overpass ---------------------------------
// Overpass is a shared free API; hammering it triggers 429/504. We use a
// simple token bucket (max 1 concurrent request, 1 req / 1.5s sustained)
// plus in-flight de-duplication so bursts of identical lookups collapse.
const RATE_INTERVAL_MS = 1500;
const MAX_RETRIES = 2;
let lastOverpassAt = 0;
let overpassChain: Promise<unknown> = Promise.resolve();
const inflight = new Map<string, Promise<NearestMosqueResult>>();

function scheduleOverpass<T>(fn: () => Promise<T>): Promise<T> {
  const run = overpassChain.then(async () => {
    const wait = Math.max(0, RATE_INTERVAL_MS - (Date.now() - lastOverpassAt));
    if (wait) await new Promise((r) => setTimeout(r, wait));
    try {
      return await fn();
    } finally {
      lastOverpassAt = Date.now();
    }
  });
  overpassChain = run.catch(() => undefined);
  return run;
}

function cacheKey(lat: number, lng: number, radiusM: number): string {
  return `${lat.toFixed(3)}:${lng.toFixed(3)}:${radiusM}`;
}

function haversineMeters(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(bLat - aLat);
  const dLng = toRad(bLng - aLng);
  const lat1 = toRad(aLat);
  const lat2 = toRad(bLat);
  const h = Math.sin(dLat / 2) ** 2 + Math.sin(dLng / 2) ** 2 * Math.cos(lat1) * Math.cos(lat2);
  return 2 * R * Math.asin(Math.sqrt(h));
}

export type OverpassElement = {
  type: "node" | "way" | "relation";
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
};

function buildAddress(tags: Record<string, string> | undefined): string | null {
  if (!tags) return null;
  const parts = [
    tags["addr:housenumber"],
    tags["addr:street"],
    tags["addr:suburb"] ?? tags["addr:neighbourhood"],
    tags["addr:city"] ?? tags["addr:town"] ?? tags["addr:village"],
  ].filter(Boolean);
  const joined = parts.join(", ").trim();
  return joined || tags["addr:full"] || null;
}

export const getNearestMosque = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) =>
    z
      .object({
        lat: z.number().finite().min(-90).max(90),
        lng: z.number().finite().min(-180).max(180),
        radius_m: z.number().int().min(200).max(10000).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data }): Promise<NearestMosqueResult> => {
    const radius = data.radius_m ?? 3000;
    const key = cacheKey(data.lat, data.lng, radius);
    const now = Date.now();

    // 1. In-process cache
    const mem = cache.get(key);
    if (mem && now - mem.at < mem.ttl) {
      return { ...mem.value, cache_source: "memory", overpass_latency_ms: null };
    }

    // De-duplicate concurrent identical lookups.
    const pending = inflight.get(key);
    if (pending) return pending;
    const p = runLookup(data.lat, data.lng, radius, key, now).finally(() => inflight.delete(key));
    inflight.set(key, p);
    return p;
  });

async function runLookup(
  lat: number,
  lng: number,
  radius: number,
  key: string,
  now: number,
): Promise<NearestMosqueResult> {
  const data = { lat, lng };

  // 2. Persistent DB cache (shared across worker instances / restarts)
  let admin:
    | Awaited<typeof import("@/integrations/supabase/client.server")>["supabaseAdmin"]
    | null = null;
  try {
    const mod = await import("@/integrations/supabase/client.server");
    admin = mod.supabaseAdmin;
    const { data: row } = await (admin as any)
      .from("nearest_mosque_cache")
      .select("payload, fetched_at, ttl_ms")
      .eq("cache_key", key)
      .maybeSingle();
    if (row) {
      const ageMs = now - new Date(row.fetched_at as string).getTime();
      if (ageMs < Number(row.ttl_ms)) {
        const value = row.payload as NearestMosqueResult;
        cache.set(key, { at: now, ttl: Number(row.ttl_ms) - ageMs, value });
        return { ...value, cache_source: "db", overpass_latency_ms: null };
      }
    }
  } catch {
    // DB unavailable — fall through to Overpass.
  }

  // 3. Overpass fetch
  const query = `
      [out:json][timeout:10];
      (
        node["amenity"="place_of_worship"]["religion"~"^(muslim|islam)$",i](around:${radius},${data.lat},${data.lng});
        way["amenity"="place_of_worship"]["religion"~"^(muslim|islam)$",i](around:${radius},${data.lat},${data.lng});
      );
      out center tags 25;
    `.trim();

  let json: { elements?: OverpassElement[] } | null = null;
  const startedAt = Date.now();
  let latencyMs = 0;
  try {
    json = await scheduleOverpass(async () => {
      let lastErr: unknown = null;
      for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
        const controller = new AbortController();
        const t = setTimeout(() => controller.abort(), 8000);
        const endpoint = OVERPASS_ENDPOINTS[attempt % OVERPASS_ENDPOINTS.length]!;
        try {
          const res = await fetch(endpoint, {
            method: "POST",
            headers: {
              "content-type": "application/x-www-form-urlencoded",
              "user-agent": "ilwir-sports/1.0 (mosque lookup)",
            },
            body: `data=${encodeURIComponent(query)}`,
            signal: controller.signal,
          });
          clearTimeout(t);
          if (res.status === 429 || res.status === 504 || res.status === 503) {
            throw new Error(`overpass ${res.status}`);
          }
          if (!res.ok) throw new Error(`overpass ${res.status}`);
          return (await res.json()) as { elements?: OverpassElement[] };
        } catch (err) {
          clearTimeout(t);
          lastErr = err;
          if (attempt < MAX_RETRIES) {
            const backoff = 800 * Math.pow(2, attempt) + Math.random() * 400;
            await new Promise((r) => setTimeout(r, backoff));
            continue;
          }
        }
      }
      throw lastErr ?? new Error("overpass failed");
    });
    latencyMs = Date.now() - startedAt;
  } catch {
    latencyMs = Date.now() - startedAt;
    const miss: NearestMosqueMiss = {
      found: false,
      reason: "unavailable",
      cache_source: "overpass",
      overpass_latency_ms: latencyMs,
    };
    cache.set(key, { at: now, ttl: UNAVAILABLE_TTL_MS, value: miss });
    // Best-effort persist the miss so the next server also sees it.
    if (admin) {
      await (admin as any)
        .from("nearest_mosque_cache")
        .upsert(
          {
            cache_key: key,
            found: false,
            payload: miss,
            fetched_at: new Date(now).toISOString(),
            ttl_ms: UNAVAILABLE_TTL_MS,
          },
          { onConflict: "cache_key" },
        )
        .then(
          () => undefined,
          () => undefined,
        );
    }
    return miss;
  }

  const elements = json?.elements ?? [];
  let best: NearestMosqueHit | null = null;
  for (const el of elements) {
    const lat = el.lat ?? el.center?.lat;
    const lng = el.lon ?? el.center?.lon;
    const name = el.tags?.name?.trim();
    if (typeof lat !== "number" || typeof lng !== "number" || !name) continue;
    const distance = haversineMeters(data.lat, data.lng, lat, lng);
    if (!best || distance < best.distance_m) {
      best = {
        found: true,
        name,
        distance_m: Math.round(distance),
        lat,
        lng,
        address: buildAddress(el.tags),
        osm_url: `https://www.openstreetmap.org/${el.type}/${el.id}`,
      };
    }
  }

  const base: NearestMosqueResult = best ?? { found: false, reason: "no_results" };
  const value: NearestMosqueResult = {
    ...base,
    cache_source: "overpass",
    overpass_latency_ms: latencyMs,
  };
  const ttl = value.found ? HIT_TTL_MS : MISS_TTL_MS;
  cache.set(key, { at: now, ttl, value });
  if (admin) {
    await (admin as any)
      .from("nearest_mosque_cache")
      .upsert(
        {
          cache_key: key,
          found: value.found,
          payload: value,
          fetched_at: new Date(now).toISOString(),
          ttl_ms: ttl,
        },
        { onConflict: "cache_key" },
      )
      .then(
        () => undefined,
        () => undefined,
      );
  }
  return value;
}

// ─── listNearbyMosques ────────────────────────────────────────────────────
// Returns up to `limit` nearby mosques (nearest first) for map markers.
// Reuses the same Overpass rate-limiter/backoff and shares the persistent
// `nearest_mosque_cache` table under a `list:` cache-key prefix so it can
// never collide with the single-nearest cache.
export type NearbyMosque = {
  name: string;
  lat: number;
  lng: number;
  distance_m: number;
  osm_url: string;
  address: string | null;
};
export type NearbyMosquesResult = {
  mosques: NearbyMosque[];
  /** Present when the directory could not be reached; an empty successful search omits it. */
  reason?: "unavailable";
  attribution: "OpenStreetMap";
  cache_source: "memory" | "db" | "overpass";
  overpass_latency_ms: number | null;
};

/**
 * Convert raw Overpass elements into map markers without inventing identity.
 * OSM elements without a name are deliberately omitted: a generic label such
 * as "Mosque" would present an unnamed place as verified mosque data.
 */
export function normaliseNearbyMosques(
  elements: OverpassElement[],
  lat: number,
  lng: number,
  limit: number,
): NearbyMosque[] {
  const mosques: NearbyMosque[] = [];
  for (const el of elements) {
    const mlat = el.lat ?? el.center?.lat;
    const mlng = el.lon ?? el.center?.lon;
    const name = el.tags?.name?.trim();
    if (typeof mlat !== "number" || typeof mlng !== "number" || !name) continue;
    mosques.push({
      name,
      lat: mlat,
      lng: mlng,
      distance_m: Math.round(haversineMeters(lat, lng, mlat, mlng)),
      osm_url: `https://www.openstreetmap.org/${el.type}/${el.id}`,
      address: buildAddress(el.tags),
    });
  }
  mosques.sort((a, b) => a.distance_m - b.distance_m);
  return mosques.slice(0, limit);
}

const listCache = new Map<string, { at: number; ttl: number; value: NearbyMosquesResult }>();
const listInflight = new Map<string, Promise<NearbyMosquesResult>>();

export const listNearbyMosques = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) =>
    z
      .object({
        lat: z.number().finite().min(-90).max(90),
        lng: z.number().finite().min(-180).max(180),
        radius_m: z.number().int().min(200).max(10000).optional(),
        limit: z.number().int().min(1).max(25).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data }): Promise<NearbyMosquesResult> => {
    const radius = data.radius_m ?? 3000;
    const limit = data.limit ?? 12;
    const key = `list:${cacheKey(data.lat, data.lng, radius)}:${limit}`;
    const now = Date.now();

    const mem = listCache.get(key);
    if (mem && now - mem.at < mem.ttl) {
      return { ...mem.value, cache_source: "memory", overpass_latency_ms: null };
    }
    const pending = listInflight.get(key);
    if (pending) return pending;
    const p = runList(data.lat, data.lng, radius, limit, key, now).finally(() =>
      listInflight.delete(key),
    );
    listInflight.set(key, p);
    return p;
  });

async function runList(
  lat: number,
  lng: number,
  radius: number,
  limit: number,
  key: string,
  now: number,
): Promise<NearbyMosquesResult> {
  let admin:
    | Awaited<typeof import("@/integrations/supabase/client.server")>["supabaseAdmin"]
    | null = null;
  try {
    const mod = await import("@/integrations/supabase/client.server");
    admin = mod.supabaseAdmin;
    const { data: row } = await (admin as any)
      .from("nearest_mosque_cache")
      .select("payload, fetched_at, ttl_ms")
      .eq("cache_key", key)
      .maybeSingle();
    if (row) {
      const ageMs = now - new Date(row.fetched_at as string).getTime();
      if (ageMs < Number(row.ttl_ms)) {
        const value = row.payload as NearbyMosquesResult;
        listCache.set(key, {
          at: now,
          ttl: Number(row.ttl_ms) - ageMs,
          value,
        });
        return { ...value, cache_source: "db", overpass_latency_ms: null };
      }
    }
  } catch {
    /* fall through */
  }

  const query = `
    [out:json][timeout:10];
    (
      node["amenity"="place_of_worship"]["religion"~"^(muslim|islam)$",i](around:${radius},${lat},${lng});
      way["amenity"="place_of_worship"]["religion"~"^(muslim|islam)$",i](around:${radius},${lat},${lng});
    );
    out center tags 25;
  `.trim();

  const startedAt = Date.now();
  let latencyMs = 0;
  let json: { elements?: OverpassElement[] } | null = null;
  try {
    json = await scheduleOverpass(async () => {
      let lastErr: unknown = null;
      for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
        const controller = new AbortController();
        const t = setTimeout(() => controller.abort(), 8000);
        const endpoint = OVERPASS_ENDPOINTS[attempt % OVERPASS_ENDPOINTS.length]!;
        try {
          const res = await fetch(endpoint, {
            method: "POST",
            headers: {
              "content-type": "application/x-www-form-urlencoded",
              "user-agent": "ilwir-sports/1.0 (mosque list)",
            },
            body: `data=${encodeURIComponent(query)}`,
            signal: controller.signal,
          });
          clearTimeout(t);
          if (res.status === 429 || res.status === 503 || res.status === 504) {
            throw new Error(`overpass ${res.status}`);
          }
          if (!res.ok) throw new Error(`overpass ${res.status}`);
          return (await res.json()) as { elements?: OverpassElement[] };
        } catch (err) {
          clearTimeout(t);
          lastErr = err;
          if (attempt < MAX_RETRIES) {
            const backoff = 800 * Math.pow(2, attempt) + Math.random() * 400;
            await new Promise((r) => setTimeout(r, backoff));
            continue;
          }
        }
      }
      throw lastErr ?? new Error("overpass failed");
    });
    latencyMs = Date.now() - startedAt;
  } catch {
    latencyMs = Date.now() - startedAt;
    const miss: NearbyMosquesResult = {
      mosques: [],
      reason: "unavailable",
      attribution: "OpenStreetMap",
      cache_source: "overpass",
      overpass_latency_ms: latencyMs,
    };
    listCache.set(key, { at: now, ttl: UNAVAILABLE_TTL_MS, value: miss });
    if (admin) {
      await (admin as any)
        .from("nearest_mosque_cache")
        .upsert(
          {
            cache_key: key,
            found: false,
            payload: miss,
            fetched_at: new Date(now).toISOString(),
            ttl_ms: UNAVAILABLE_TTL_MS,
          },
          { onConflict: "cache_key" },
        )
        .then(
          () => undefined,
          () => undefined,
        );
    }
    return miss;
  }

  const trimmed = normaliseNearbyMosques(json?.elements ?? [], lat, lng, limit);

  const value: NearbyMosquesResult = {
    mosques: trimmed,
    attribution: "OpenStreetMap",
    cache_source: "overpass",
    overpass_latency_ms: latencyMs,
  };
  const ttl = trimmed.length > 0 ? HIT_TTL_MS : MISS_TTL_MS;
  listCache.set(key, { at: now, ttl, value });
  if (admin) {
    await (admin as any)
      .from("nearest_mosque_cache")
      .upsert(
        {
          cache_key: key,
          found: trimmed.length > 0,
          payload: value,
          fetched_at: new Date(now).toISOString(),
          ttl_ms: ttl,
        },
        { onConflict: "cache_key" },
      )
      .then(
        () => undefined,
        () => undefined,
      );
  }
  return value;
}
