/**
 * Spec 026 T026 — the route line, its ETA and the hand-off to a navigation app.
 *
 * Pure functions only: the Leaflet component owns the map, this module owns the
 * decisions that must not be guessed at render time. Two rules matter:
 *
 *  - `prefers-reduced-motion` gets a static line. The draw-on animation is a
 *    transition on `stroke-dashoffset`; without motion the line is simply there.
 *  - the external links are built from real venue coordinates. A button that
 *    opens a search for an address we do not have would be a lie, so it returns
 *    null instead.
 */
export type LatLngTuple = [number, number];

export type RouteLineStyle = {
  /** Leaflet `className` for the polyline. */
  className: string;
  /** Non-null only when the draw-on animation is allowed. */
  dashArray: string | null;
  color: string;
  weight: number;
  opacity: number;
};

const ROUTE_COLOR = "var(--emerald-glow)";

function isCoord(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/**
 * `reducedMotion` must come from the caller's media query, not from a guess:
 * this function is pure so the behaviour is testable without a browser.
 */
export function routeLineStyle(reducedMotion: boolean): RouteLineStyle {
  if (reducedMotion) {
    return { className: "ilwir-route-line", dashArray: null, color: ROUTE_COLOR, weight: 5, opacity: 0.95 };
  }
  return {
    className: "ilwir-route-line ilwir-route-line--draw",
    dashArray: "12 10",
    color: ROUTE_COLOR,
    weight: 5,
    opacity: 0.95,
  };
}

/** "45 s" reads badly on a chip; anything under a minute is "1 min". */
export function formatEta(durationS: number): string | null {
  if (!isCoord(durationS) || durationS <= 0) return null;
  const minutes = Math.max(1, Math.round(durationS / 60));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours} h` : `${hours} h ${String(rest).padStart(2, "0")}`;
}

export function formatDistance(distanceM: number): string | null {
  if (!isCoord(distanceM) || distanceM <= 0) return null;
  if (distanceM < 1000) return `${Math.round(distanceM)} m`;
  return `${(distanceM / 1000).toFixed(1)} km`;
}

export type ExternalRouteLinks = { google: string; waze: string };

/** Both links carry the destination only; the app asks for the origin itself. */
export function externalRouteLinks(
  to: { lat: unknown; lng: unknown },
  profile: "driving" | "walking" = "driving",
): ExternalRouteLinks | null {
  if (!isCoord(to.lat) || !isCoord(to.lng)) return null;
  if (to.lat < -90 || to.lat > 90 || to.lng < -180 || to.lng > 180) return null;
  const pair = `${to.lat},${to.lng}`;
  return {
    google: `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(pair)}&travelmode=${profile}`,
    waze: `https://waze.com/ul?ll=${encodeURIComponent(pair)}&navigate=yes&zoom=17`,
  };
}

export type RouteChoice = {
  /** The points to draw. */
  coords: LatLngTuple[];
  style: RouteLineStyle;
  /** True only when the points came from a real directions call. */
  isRealRoute: boolean;
  eta: string | null;
  distance: string | null;
};

type DirectionsLike =
  | { ok: true; coords: LatLngTuple[]; durationS: number; distanceM: number }
  | { ok: false; code: string }
  | null
  | undefined;

const STRAIGHT_LINE_STYLE: RouteLineStyle = {
  className: "ilwir-route-glow",
  dashArray: "6 8",
  color: "var(--emerald-glow)",
  weight: 2,
  opacity: 0.55,
};

/**
 * What to draw between the player and the venue.
 *
 * A real route replaces the straight line completely — no "route" that is really
 * a straight line. When there is no route the straight line stays, with its own
 * dashed style and no ETA, because that is what it honestly is: a straight-line
 * distance, not a drive.
 */
export function routePolyline(
  route: DirectionsLike,
  fallback: { from: LatLngTuple; to: LatLngTuple },
  reducedMotion: boolean,
): RouteChoice {
  if (route && route.ok && Array.isArray(route.coords) && route.coords.length >= 2) {
    return {
      coords: route.coords,
      style: routeLineStyle(reducedMotion),
      isRealRoute: true,
      eta: formatEta(route.durationS),
      distance: formatDistance(route.distanceM),
    };
  }
  return {
    coords: [fallback.from, fallback.to],
    style: STRAIGHT_LINE_STYLE,
    isRealRoute: false,
    eta: null,
    distance: null,
  };
}
