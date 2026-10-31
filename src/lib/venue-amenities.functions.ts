/**
 * Venue amenities — real OpenStreetMap data via the public Overpass API.
 *
 * We only return values when OSM has them. If Overpass is unreachable or
 * returns nothing, every field is null and the UI hides the chip — we
 * NEVER fabricate amenities.
 *
 * Cached in-memory per (lat,lng) for 24h to be a polite Overpass citizen.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const OVERPASS_ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
] as const;

const InputSchema = z.object({
  lat: z.number().gte(-90).lte(90),
  lng: z.number().gte(-180).lte(180),
});

export type VenueAmenities = {
  /** Closest mosque within 1 km — distance in meters. Null if none/unknown. */
  nearestMosqueMeters: number | null;
  nearestMosqueName: string | null;
  nearestMosqueLat: number | null;
  nearestMosqueLng: number | null;
  /** True if any parking polygon/point exists within ~250m of the venue. */
  parkingNearby: boolean | null;
  parkingMeters: number | null;
};

const TTL_MS = 24 * 60 * 60 * 1000;
const cache = new Map<string, { at: number; v: VenueAmenities }>();

function haversine(aLat: number, aLng: number, bLat: number, bLng: number) {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(bLat - aLat);
  const dLng = toRad(bLng - aLng);
  const x =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(x)));
}

export const getVenueAmenitiesFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => InputSchema.parse(d))
  .handler(async ({ data }): Promise<VenueAmenities> => {
    const key = `${data.lat.toFixed(4)},${data.lng.toFixed(4)}`;
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < TTL_MS) return hit.v;

    const empty: VenueAmenities = {
      nearestMosqueMeters: null,
      nearestMosqueName: null,
      nearestMosqueLat: null,
      nearestMosqueLng: null,
      parkingNearby: null,
      parkingMeters: null,
    };

    // Overpass QL: mosques within 1km, parking within 250m.
    const query = `
      [out:json][timeout:8];
      (
        node["amenity"="place_of_worship"]["religion"="muslim"](around:1000,${data.lat},${data.lng});
        way["amenity"="place_of_worship"]["religion"="muslim"](around:1000,${data.lat},${data.lng});
        node["amenity"="parking"](around:250,${data.lat},${data.lng});
        way["amenity"="parking"](around:250,${data.lat},${data.lng});
      );
      out center tags;
    `.trim();

    let json: { elements?: any[] } | null = null;
    for (let attempt = 0; attempt < OVERPASS_ENDPOINTS.length; attempt++) {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 8000);
      const endpoint = OVERPASS_ENDPOINTS[attempt];
      try {
        const res = await fetch(endpoint, {
          method: "POST",
          body: "data=" + encodeURIComponent(query),
          headers: {
            "Content-Type": "application/x-www-form-urlencoded",
            "User-Agent": "ilwir-sports/1.0 (venue amenities)",
          },
          signal: ctrl.signal,
        });
        clearTimeout(t);
        if (res.status === 429 || res.status === 503 || res.status === 504) {
          throw new Error(`overpass_${res.status}`);
        }
        if (!res.ok) throw new Error(`overpass_${res.status}`);
        json = (await res.json()) as { elements?: any[] };
        break;
      } catch {
        clearTimeout(t);
        if (attempt < OVERPASS_ENDPOINTS.length - 1) {
          const backoff = 600 * Math.pow(2, attempt) + Math.random() * 300;
          await new Promise((r) => setTimeout(r, backoff));
        }
      }
    }

    if (!json) {
      cache.set(key, { at: Date.now(), v: empty });
      return empty;
    }

    let bestMosque: { d: number; name: string | null; lat: number; lng: number } | null = null;
    let bestParking: { d: number } | null = null;

    for (const el of json.elements ?? []) {
      const lat = el.lat ?? el.center?.lat;
      const lng = el.lon ?? el.center?.lon;
      if (typeof lat !== "number" || typeof lng !== "number") continue;
      const d = haversine(data.lat, data.lng, lat, lng);
      const tags = el.tags ?? {};
      if (tags.amenity === "place_of_worship" && tags.religion === "muslim") {
        if (!bestMosque || d < bestMosque.d) {
          bestMosque = { d, name: tags.name ?? null, lat, lng };
        }
      } else if (tags.amenity === "parking") {
        if (!bestParking || d < bestParking.d) bestParking = { d };
      }
    }

    const result: VenueAmenities = {
      nearestMosqueMeters: bestMosque ? Math.round(bestMosque.d) : null,
      nearestMosqueName: bestMosque?.name ?? null,
      nearestMosqueLat: bestMosque?.lat ?? null,
      nearestMosqueLng: bestMosque?.lng ?? null,
      parkingNearby: bestParking ? true : null,
      parkingMeters: bestParking ? Math.round(bestParking.d) : null,
    };
    cache.set(key, { at: Date.now(), v: result });
    return result;
  });
