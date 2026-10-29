/**
 * Canonical external map / directions hand-off.
 *
 * History: this module used to build OpenStreetMap URLs because an earlier
 * build navigated the app frame straight to google.com, which Google answers
 * with `X-Frame-Options: DENY` (surfacing as ERR_BLOCKED_BY_RESPONSE). That
 * workaround traded one failure for another: the OpenStreetMap directions
 * endpoint is rate-limited behind Varnish, so live users hit `429 Unknown Error`.
 *
 * The correct shape is a *platform universal link opened in a new tab*:
 *  - Google Maps (`/maps/dir/?api=1&destination=…`) hands off to the installed
 *    Google Maps app on Android/iOS and to the web app elsewhere.
 *  - Waze (`waze.com/ul?ll=…&navigate=yes`) hands off to the Waze app when
 *    installed and to Waze web otherwise.
 * Neither is loaded inside the app frame, so X-Frame-Options never applies.
 *
 * Rules:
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

export type ExternalNavigationLinks = {
  google: string;
  waze: string;
};

function isFiniteCoord(n: unknown): n is number {
  return typeof n === "number" && Number.isFinite(n);
}

function isValidLatLng(lat: unknown, lng: unknown): lat is number {
  return (
    isFiniteCoord(lat) &&
    isFiniteCoord(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

/**
 * Both navigation links for a destination, or null when the coordinates are
 * unusable. Google carries the travel mode; Waze only supports driving.
 */
export function externalNavigationLinks(
  to: { lat: unknown; lng: unknown },
  profile: "driving" | "walking" = "driving",
): ExternalNavigationLinks | null {
  if (!isValidLatLng(to.lat, to.lng)) return null;
  const pair = `${to.lat},${to.lng}`;
  return {
    google: `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(pair)}&travelmode=${profile}`,
    waze: `https://waze.com/ul?ll=${encodeURIComponent(pair)}&navigate=yes&zoom=17`,
  };
}

/**
 * Build a directions URL. Prefers a Google Maps universal link from real
 * coordinates; falls back to a Google Maps search only when we have no
 * coordinates but do have a confirmed address or place id.
 */
export function buildVenueDirectionsUrl(input: VenueDirectionsInput): string | null {
  const { latitude, longitude, placeId, formattedAddress } = input;

  const links = externalNavigationLinks(
    { lat: latitude, lng: longitude },
    input.travelMode === "walking" ? "walking" : "driving",
  );
  if (links) return links.google;

  const q = (formattedAddress && formattedAddress.trim()) || (placeId && placeId.trim()) || "";
  if (!q) return null;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
}

/** Both links for a "Navigate" sheet; null when the venue has no coordinates. */
export function buildVenueNavigationLinks(
  input: VenueDirectionsInput,
): ExternalNavigationLinks | null {
  return externalNavigationLinks(
    { lat: input.latitude, lng: input.longitude },
    input.travelMode === "walking" ? "walking" : "driving",
  );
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
    "aria-label": `Open directions to ${name} in Google Maps (opens in new tab)`,
  };
}

/**
 * Imperative launch for handler-based buttons. Uses a synthetic anchor click
 * so the browser treats it as a user-initiated external navigation and never
 * loads the map host inside the current frame.
 */
export function openVenueDirections(input: VenueDirectionsInput): boolean {
  if (typeof window === "undefined") return false;
  const href = buildVenueDirectionsUrl(input);
  if (!href) return false;
  return openExternalUrl(href);
}

/** Open an already-built navigation URL in a new tab. */
export function openExternalUrl(href: string): boolean {
  if (typeof window === "undefined") return false;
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
