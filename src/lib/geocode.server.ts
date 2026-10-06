/**
 * Spec 017 FR-017-21 — venue / address search for sessions (server-only).
 *
 * Provider order:
 *   1. Mapbox Geocoding v6 through Lovable's connector gateway (better POI and
 *      address coverage in Malaysia; the "ilwirsports Mapbox" workspace
 *      connection). Needs the connection LINKED to this project, which injects
 *      `MAPBOX_API_KEY` (the opaque connection key) next to `LOVABLE_API_KEY`.
 *   2. OpenStreetMap Photon (keyless) when Mapbox is not linked or fails.
 *
 * Every result carries `source` + a `maps_url` the host can open to double
 * check the pin ("Is this the location?"). Nothing is invented: a miss
 * returns an empty list.
 */

export type GeocodeHit = {
  name: string;
  address: string | null;
  city: string | null;
  country: string | null;
  lat: number;
  lng: number;
  source: "mapbox" | "osm";
  maps_url: string;
};

const MAPBOX_GATEWAY = "https://connector-gateway.lovable.dev/mapbox";

export function mapsUrl(lat: number, lng: number, label?: string | null): string {
  const q = label ? `${label} @${lat},${lng}` : `${lat},${lng}`;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${lat},${lng}`)}&query_place_id=&hl=en#${encodeURIComponent(q)}`;
}

function mapboxConnectionKey(): string | null {
  return (
    process.env.MAPBOX_API_KEY ||
    process.env.MAPBOX_CONNECTION_API_KEY ||
    process.env.LOVABLE_CONNECTOR_MAPBOX_API_KEY ||
    null
  );
}

export function mapboxConfigured(): boolean {
  return Boolean(process.env.LOVABLE_API_KEY && mapboxConnectionKey());
}

async function searchMapbox(q: string, opts: { country?: string; near?: { lat: number; lng: number }; limit: number }) {
  const lovableKey = process.env.LOVABLE_API_KEY;
  const connKey = mapboxConnectionKey();
  if (!lovableKey || !connKey) return null; // not linked → caller falls back
  const url = new URL(`${MAPBOX_GATEWAY}/search/geocode/v6/forward`);
  url.searchParams.set("q", q);
  url.searchParams.set("limit", String(Math.min(opts.limit, 10)));
  url.searchParams.set("language", "en");
  if (opts.country) url.searchParams.set("country", opts.country.toLowerCase());
  if (opts.near) url.searchParams.set("proximity", `${opts.near.lng},${opts.near.lat}`);
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 6000);
  try {
    const res = await fetch(url.toString(), {
      headers: { Authorization: `Bearer ${lovableKey}`, "X-Connection-Api-Key": connKey },
      signal: ctrl.signal,
    });
    if (!res.ok) return null;
    const body: any = await res.json();
    const feats: any[] = Array.isArray(body?.features) ? body.features : [];
    return feats
      .map((f): GeocodeHit | null => {
        const c = f?.geometry?.coordinates;
        if (!Array.isArray(c) || c.length < 2) return null;
        const lng = Number(c[0]);
        const lat = Number(c[1]);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
        const p = f.properties ?? {};
        const ctx = p.context ?? {};
        const name = String(p.name_preferred ?? p.name ?? p.full_address ?? "Place").slice(0, 160);
        return {
          name,
          address: p.full_address ?? p.place_formatted ?? null,
          city: ctx.place?.name ?? ctx.locality?.name ?? null,
          country: ctx.country?.country_code ? String(ctx.country.country_code).toUpperCase() : null,
          lat,
          lng,
          source: "mapbox",
          maps_url: mapsUrl(lat, lng, name),
        };
      })
      .filter((x): x is GeocodeHit => x !== null);
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

async function searchOsm(q: string, opts: { near?: { lat: number; lng: number }; limit: number }) {
  const url = new URL("https://photon.komoot.io/api");
  url.searchParams.set("q", q);
  url.searchParams.set("limit", String(opts.limit));
  url.searchParams.set("lang", "en");
  if (opts.near) {
    url.searchParams.set("lat", String(opts.near.lat));
    url.searchParams.set("lon", String(opts.near.lng));
  }
  try {
    const res = await fetch(url.toString(), {
      headers: { "User-Agent": "ILWIR/1.0 (https://ilwirsports.app)", Accept: "application/json" },
    });
    if (!res.ok) return [];
    const body: any = await res.json();
    return (Array.isArray(body?.features) ? body.features : [])
      .map((f: any): GeocodeHit | null => {
        const c = f?.geometry?.coordinates;
        if (!Array.isArray(c) || c.length < 2) return null;
        const lng = Number(c[0]);
        const lat = Number(c[1]);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
        const p = f.properties ?? {};
        const name = String(p.name || [p.street, p.housenumber].filter(Boolean).join(" ") || p.city || "Place").slice(0, 160);
        const address = [p.housenumber, p.street, p.district, p.postcode, p.city].filter(Boolean).join(", ") || null;
        return {
          name,
          address,
          city: p.city || p.town || p.village || null,
          country: p.countrycode ? String(p.countrycode).toUpperCase() : null,
          lat,
          lng,
          source: "osm",
          maps_url: mapsUrl(lat, lng, name),
        };
      })
      .filter((x: GeocodeHit | null): x is GeocodeHit => x !== null);
  } catch {
    return [];
  }
}

/** Mapbox first (if linked), OSM fallback. Malaysia-biased by default. */
export async function searchPlaces(
  q: string,
  opts: { country?: string; near?: { lat: number; lng: number }; limit?: number } = {},
): Promise<{ provider: "mapbox" | "osm"; hits: GeocodeHit[] }> {
  const limit = Math.max(1, Math.min(opts.limit ?? 5, 10));
  const country = opts.country ?? "MY";
  const near = opts.near ?? { lat: 3.139, lng: 101.6869 }; // Kuala Lumpur bias
  const mb = await searchMapbox(q, { country, near, limit });
  if (mb && mb.length) return { provider: "mapbox", hits: mb };
  const osm = await searchOsm(q, { near, limit });
  return { provider: "osm", hits: osm.filter((h: GeocodeHit) => !country || !h.country || h.country === country).slice(0, limit) };
}
