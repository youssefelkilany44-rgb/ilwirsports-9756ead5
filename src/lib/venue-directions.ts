/**
 * Canonical external map/directions handoff.
 *
 * NOTE: destinations are built as **OpenStreetMap** URLs, not Google Maps. We
 * moved off google.com because some networks/browsers block it outright, which
 * surfaced to users as a full-page ERR_BLOCKED_BY_RESPONSE screen (google.com
 * sets X-Frame-Options: DENY when the app frame is redirected to it). See
 * `buildVenueDirectionsUrl` below for the exact URL shapes.
 *
 * Rules (see BATCH 1B-A):
 *  - Prefer coordinates → place_id → confirmed formatted address.
 *  - Return null when no source-backed destination exists — callers MUST disable
 *    the action and show honest fallback copy.
 *  - Never use router.navigate / <Link> / window.location for these URLs.
 *  - `openVenueDirections` launches externally in a new tab with noopener, so
 *    the app frame is never itself navigated to an external map host.
 */

export type VenueDirectionsInput = {
  latitude?: number | null;
  longitude?: number | null;
  placeId?: string | null;
  formattedAddress?: string | null;
  venueName?: string | null;
  travelMode?: "driving" | "walking" | "bicycling" | "transit";
};

function isFiniteCoord(n: unknown): n is number {
  return typeof n === "number" && Number.isFinite(n);
}

/**
 * Build a directions URL. Prefers OpenStreetMap (universally reachable — some
 * networks / browsers block google.com entirely, which surfaced as an
 * ERR_BLOCKED_BY_RESPONSE screen when we used Google Maps). Falls back to
 * Google Maps search only when we lack coordinates and only have a name.
 */
export function buildVenueDirectionsUrl(input: VenueDirectionsInput): string | null {
  const { latitude, longitude, placeId, formattedAddress } = input;

  if (isFiniteCoord(latitude) && isFiniteCoord(longitude)) {
    // OSM directions with destination marker. `route=;<lat>,<lng>` = "from
    // current location to lat,lng"; the empty `from` prompts OSM to ask for
    // origin (or use browser geolocation).
    return `https://www.openstreetmap.org/directions?from=&to=${latitude}%2C${longitude}#map=17/${latitude}/${longitude}`;
  }
  const q = (formattedAddress && formattedAddress.trim()) || (placeId && placeId.trim()) || "";
  if (!q) return null;
  return `https://www.openstreetmap.org/search?query=${encodeURIComponent(q)}`;
}

/** Anchor props that reliably open the URL in an external tab / native maps app. */
export function venueDirectionsAnchorProps(input: VenueDirectionsInput): {
  href: string;
  target: "_blank";
  rel: "noopener noreferrer";
  "aria-label": string;
} | null {
  const href = buildVenueDirectionsUrl(input);
  if (!href) return null;
  const name = input.venueName?.trim() || input.formattedAddress?.trim() || "venue";
  return {
    href,
    target: "_blank",
    rel: "noopener noreferrer",
    "aria-label": `Open directions to ${name} on OpenStreetMap (opens in new tab)`,
  };
}

/**
 * Imperative launch for handler-based buttons. Uses a synthetic anchor click
 * so the browser treats it as a user-initiated external navigation and never
 * loads google.com inside the current frame (which triggers
 * ERR_BLOCKED_BY_RESPONSE due to Google's X-Frame-Options: DENY header).
 */
export function openVenueDirections(input: VenueDirectionsInput): boolean {
  if (typeof window === "undefined") return false;
  const href = buildVenueDirectionsUrl(input);
  if (!href) return false;
  try {
    const a = document.createElement("a");
    a.href = href;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.style.display = "none";
    document.body.appendChild(a);
    a.click();
    a.remove();
    return true;
  } catch {
    try {
      window.open(href, "_blank", "noopener,noreferrer");
      return true;
    } catch {
      return false;
    }
  }
}
