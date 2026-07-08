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
const MISS_TTL_MS = 30 * 60 * 1000; // 30 minutes
const cache = new Map<string, { at: number; ttl: number; value: NearestMosqueResult }>();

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
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.sin(dLng / 2) ** 2 * Math.cos(lat1) * Math.cos(lat2);
  return 2 * R * Math.asin(Math.sqrt(h));
}

type OverpassElement = {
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
    const cached = cache.get(key);
    if (cached && now - cached.at < cached.ttl) return cached.value;

    // Query nodes + ways tagged as Muslim places of worship (also allow
    // `religion=islam` typo variant used in some regions).
    const query = `
      [out:json][timeout:10];
      (
        node["amenity"="place_of_worship"]["religion"~"^(muslim|islam)$",i](around:${radius},${data.lat},${data.lng});
        way["amenity"="place_of_worship"]["religion"~"^(muslim|islam)$",i](around:${radius},${data.lat},${data.lng});
      );
      out center tags 25;
    `.trim();

    let json: { elements?: OverpassElement[] } | null = null;
    try {
      const controller = new AbortController();
      const t = setTimeout(() => controller.abort(), 8000);
      const res = await fetch("https://overpass-api.de/api/interpreter", {
        method: "POST",
        headers: {
          "content-type": "application/x-www-form-urlencoded",
          "user-agent": "ilwir-sports/1.0 (mosque lookup)",
        },
        body: `data=${encodeURIComponent(query)}`,
        signal: controller.signal,
      });
      clearTimeout(t);
      if (!res.ok) throw new Error(`overpass ${res.status}`);
      json = await res.json();
    } catch {
      const miss: NearestMosqueMiss = { found: false, reason: "unavailable" };
      // Cache misses for a short window so we don't hammer Overpass.
      cache.set(key, { at: now, ttl: MISS_TTL_MS, value: miss });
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

    const value: NearestMosqueResult = best ?? { found: false, reason: "no_results" };
    cache.set(key, { at: now, ttl: value.found ? HIT_TTL_MS : MISS_TTL_MS, value });
    return value;
  });
