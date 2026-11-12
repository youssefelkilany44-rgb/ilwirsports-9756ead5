/** A global Golden Week grouping key.
 *
 * Prefer explicit country + city. Never guess country from an address string.
 * For legacy records with no city, use a small geospatial cell from the
 * session/venue coordinates (not a fabricated city name).
 */
export type GoldenRegionLocation = {
  city?: string | null;
  country_code?: string | null;
  lat?: number | null;
  lng?: number | null;
  venue_city?: string | null;
  venue_country?: string | null;
  venue_lat?: number | null;
  venue_lng?: number | null;
};

function normalize(value: string | null | undefined): string {
  return typeof value === "string"
    ? value.normalize("NFKC").trim().replace(/\s+/g, " ").toLocaleLowerCase("en")
    : "";
}

export function goldenRegionKey(location: GoldenRegionLocation): string | null {
  const city = normalize(location.city) || normalize(location.venue_city);
  const country = normalize(location.country_code) || normalize(location.venue_country);
  const lat = Number.isFinite(location.lat) ? location.lat : location.venue_lat;
  const lng = Number.isFinite(location.lng) ? location.lng : location.venue_lng;
  const hasCoords = typeof lat === "number" && Number.isFinite(lat)
    && lat >= -90 && lat <= 90 && typeof lng === "number"
    && Number.isFinite(lng) && lng >= -180 && lng <= 180
    && !(lat === 0 && lng === 0);

  // Explicit country/city has priority, so several venues in one city share
  // a single weekly pick even if their coordinates straddle grid boundaries.
  if (city && country) return `city:${country}:${city}`;
  if (hasCoords) {
    // Quarter-degree cells (~25 km latitude); never presented as a "city".
    const latCell = Math.floor(lat * 4);
    const lngCell = Math.floor(lng * 4);
    if (city) return `city-geo:${city}:${latCell}:${lngCell}`;
    return `geo:${latCell}:${lngCell}`;
  }
  // A bare "Springfield" without country or coordinates is unsafe for a
  // worldwide city-scoped promotion: skip it instead of mixing countries.
  return null;
}
