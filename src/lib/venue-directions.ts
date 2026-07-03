/**
 * Canonical external Google Maps directions handoff.
 *
 * Rules (see BATCH 1B-A):
 *  - Build ONLY the universal Directions URL: https://www.google.com/maps/dir/?api=1
 *  - Prefer coordinates → place_id → confirmed formatted address.
 *  - Return null when no source-backed destination exists — callers MUST disable
 *    the action and show honest fallback copy.
 *  - Never use router.navigate / <Link> / window.location for these URLs.
 *  - `openVenueDirections` launches externally in a new tab with noopener,
 *    avoiding the ERR_BLOCKED_BY_RESPONSE that happens when the app frame
 *    itself is redirected to google.com (which sets X-Frame-Options: DENY).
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

export function buildVenueDirectionsUrl(input: VenueDirectionsInput): string | null {
  const { latitude, longitude, placeId, formattedAddress, travelMode } = input;
  const params = new URLSearchParams({ api: "1" });

  let destination = "";
  if (isFiniteCoord(latitude) && isFiniteCoord(longitude)) {
    destination = `${latitude},${longitude}`;
  } else if (placeId && placeId.trim()) {
    destination = `place_id:${placeId.trim()}`;
  } else if (formattedAddress && formattedAddress.trim()) {
    destination = formattedAddress.trim();
  } else {
    return null;
  }

  params.set("destination", destination);
  if (placeId && placeId.trim()) {
    params.set("destination_place_id", placeId.trim());
  }
  if (travelMode) {
    params.set("travelmode", travelMode);
  }

  return `https://www.google.com/maps/dir/?api=1&${params.toString().replace(/^api=1&/, "")}`;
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
