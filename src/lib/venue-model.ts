/**
 * Shared venue model — BATCH 1B-B2 Part 2 / Part 4.
 *
 * ONE source-backed venue shape reused by:
 *   - Create Session venue picker/confirm
 *   - Manage Session Venue section
 *   - Player Session Detail
 *   - Host Overview / Host Info
 *   - PremiumSessionMap
 *   - VenueLiveMapCard
 *
 * Rules:
 *  - Fields mirror ONLY what the current schema persists.
 *      venues: name, address, lat, lng, city, state, country, indoor, region, neighborhood
 *      sessions.*: venue_id, venue_name, venue_address, lat, lng
 *    There is NO place_id column — it is a session-scoped provider hint on the
 *    Draft only, never persisted.
 *  - No fabricated coordinates from plain text.
 *  - No local-only "saved" success state — callers must reset the baseline
 *    with `applyPersistedVenueResult` from the server's returned row.
 *  - Directions eligibility flows through `getVenueLocationReadiness` — never
 *    render a Directions CTA without asking this helper first.
 */

import { buildVenueDirectionsUrl } from "./venue-directions";

/* ------------------------------------------------------------------ */
/* Coordinates                                                         */
/* ------------------------------------------------------------------ */

export type VenueCoordinates = {
  latitude: number;
  longitude: number;
};

export function isFiniteCoord(n: unknown): n is number {
  return typeof n === "number" && Number.isFinite(n);
}

/** Returns coordinates ONLY when both values are finite numbers in range. */
export function toVenueCoordinates(
  lat: number | null | undefined,
  lng: number | null | undefined,
): VenueCoordinates | null {
  if (!isFiniteCoord(lat) || !isFiniteCoord(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return { latitude: lat, longitude: lng };
}

/* ------------------------------------------------------------------ */
/* Place identity                                                      */
/* ------------------------------------------------------------------ */

/**
 * Provider-issued identity for a venue (currently Google Places place_id).
 * Session-scoped — not persisted to the sessions table. Kept on the Draft so
 * the picker can hand it to Directions helper for a better fallback.
 */
export type VenuePlaceIdentity = {
  placeId: string;
};

export function toVenuePlaceIdentity(
  placeId: string | null | undefined,
): VenuePlaceIdentity | null {
  const trimmed = placeId?.trim();
  return trimmed ? { placeId: trimmed } : null;
}

/* ------------------------------------------------------------------ */
/* VenueDraft — shared input model                                     */
/* ------------------------------------------------------------------ */

export type VenueDraft = {
  /** DB venues.id when the draft was chosen from an existing persisted venue. */
  venueId: string | null;
  /** Display name (sessions.venue_name / venues.name). Never invented. */
  name: string | null;
  /** Human formatted address (sessions.venue_address / venues.address). */
  formattedAddress: string | null;
  /** Real map location — null unless provider or DB gave both values. */
  coordinates: VenueCoordinates | null;
  /** Session-scoped provider identity — NOT persisted. */
  placeIdentity: VenuePlaceIdentity | null;
  city: string | null;
  state: string | null;
  country: string | null;
  /** Only when the current schema field is known (venues.indoor). */
  indoor: boolean | null;
};

export const EMPTY_VENUE_DRAFT: VenueDraft = {
  venueId: null,
  name: null,
  formattedAddress: null,
  coordinates: null,
  placeIdentity: null,
  city: null,
  state: null,
  country: null,
  indoor: null,
};

/** Immutable snapshot used as the dirty-guard baseline. */
export type VenueDraftSnapshot = Readonly<VenueDraft>;

export function snapshotVenueDraft(draft: VenueDraft): VenueDraftSnapshot {
  return Object.freeze({
    ...draft,
    coordinates: draft.coordinates ? { ...draft.coordinates } : null,
    placeIdentity: draft.placeIdentity ? { ...draft.placeIdentity } : null,
  });
}

/* ------------------------------------------------------------------ */
/* Selection state — Draft / Saved / Unsaved change / not confirmed    */
/* ------------------------------------------------------------------ */

export type VenueSelectionState =
  | "empty"
  | "draft_selection"
  | "saved_venue"
  | "unsaved_venue_change"
  | "location_not_confirmed";

/**
 * Derive the visible venue state. Callers pass the current Draft and the
 * persisted baseline snapshot (what the server last returned). No decorative
 * chips — only these four truthful states plus "empty".
 */
export function deriveVenueSelectionState(
  draft: VenueDraft,
  persisted: VenueDraftSnapshot | null,
): VenueSelectionState {
  const draftEmpty = !draft.name && !draft.formattedAddress && !draft.coordinates && !draft.venueId;
  if (draftEmpty && !persisted) return "empty";

  const diff = computeVenueDraftDiff(draft, persisted);
  if (diff.hasChanges) {
    // A draft exists but has not been saved. If the draft carries no map
    // location yet, surface the honest "location not confirmed" state.
    if (!draft.coordinates && !draft.placeIdentity) {
      return "location_not_confirmed";
    }
    return persisted ? "unsaved_venue_change" : "draft_selection";
  }
  return "saved_venue";
}

/* ------------------------------------------------------------------ */
/* Diff — cheap structural compare against the persisted snapshot      */
/* ------------------------------------------------------------------ */

export type VenueDraftDiff = {
  hasChanges: boolean;
  changedFields: Array<keyof VenueDraft>;
};

const COMPARE_FIELDS: Array<keyof VenueDraft> = [
  "venueId",
  "name",
  "formattedAddress",
  "city",
  "state",
  "country",
  "indoor",
];

function coordsEqual(a: VenueCoordinates | null, b: VenueCoordinates | null): boolean {
  if (!a && !b) return true;
  if (!a || !b) return false;
  // 6 decimal places ≈ 11 cm — well below any real venue precision noise.
  return (
    a.latitude.toFixed(6) === b.latitude.toFixed(6) &&
    a.longitude.toFixed(6) === b.longitude.toFixed(6)
  );
}

export function computeVenueDraftDiff(
  draft: VenueDraft,
  persisted: VenueDraftSnapshot | null,
): VenueDraftDiff {
  const changed: Array<keyof VenueDraft> = [];
  const base: VenueDraft = persisted ?? EMPTY_VENUE_DRAFT;
  for (const key of COMPARE_FIELDS) {
    if ((draft[key] ?? null) !== (base[key] ?? null)) changed.push(key);
  }
  if (!coordsEqual(draft.coordinates, base.coordinates)) changed.push("coordinates");
  return { hasChanges: changed.length > 0, changedFields: changed };
}

/* ------------------------------------------------------------------ */
/* Apply server result — resets the dirty baseline                     */
/* ------------------------------------------------------------------ */

/**
 * Persisted session-venue shape returned by the server after a save.
 * Mirrors the columns the sessions row actually stores.
 */
export type PersistedSessionVenue = {
  venue_id: string | null;
  venue_name: string | null;
  venue_address: string | null;
  lat: number | null;
  lng: number | null;
  city?: string | null;
  state?: string | null;
  country?: string | null;
  indoor?: boolean | null;
};

/**
 * Convert the server's returned session row into a fresh Draft baseline.
 * The Draft returned here is safe to feed back into `snapshotVenueDraft`
 * to reset the dirty-guard baseline after a successful save.
 */
export function applyPersistedVenueResult(row: PersistedSessionVenue): VenueDraft {
  return {
    venueId: row.venue_id ?? null,
    name: row.venue_name ?? null,
    formattedAddress: row.venue_address ?? null,
    coordinates: toVenueCoordinates(row.lat, row.lng),
    placeIdentity: null, // never persisted
    city: row.city ?? null,
    state: row.state ?? null,
    country: row.country ?? null,
    indoor: typeof row.indoor === "boolean" ? row.indoor : null,
  };
}

/* ------------------------------------------------------------------ */
/* SessionVenueValue adapter                                           */
/* ------------------------------------------------------------------ */

/**
 * Bridge for the existing `SessionVenueField` value shape so Create/Manage
 * can adopt the canonical model without refactoring every caller in one pass.
 */
export type SessionVenueValueLike = {
  venue_id: string | null;
  venue_name: string;
  venue_address: string;
  venue_city?: string | null;
  lat: number | null;
  lng: number | null;
  venue_type?: "indoor" | "outdoor" | null;
};

export function venueDraftFromSessionValue(v: SessionVenueValueLike): VenueDraft {
  return {
    venueId: v.venue_id ?? null,
    name: v.venue_name?.trim() ? v.venue_name : null,
    formattedAddress: v.venue_address?.trim() ? v.venue_address : null,
    coordinates: toVenueCoordinates(v.lat, v.lng),
    placeIdentity: null,
    city: v.venue_city ?? null,
    state: null,
    country: null,
    indoor: v.venue_type ? v.venue_type === "indoor" : null,
  };
}

/* ------------------------------------------------------------------ */
/* VenueLocationReadiness                                              */
/* ------------------------------------------------------------------ */

export type VenueLocationReadiness =
  | "confirmed_coordinates"
  | "address_only"
  | "place_identity_only"
  | "no_location";

/**
 * Single source of truth for "can we act on this venue's location?".
 * Used by Directions, distance, weather eligibility, and the future
 * nearby-mosque seam. Never invents readiness — inspects only source-backed
 * fields already present on the Draft.
 */
export function getVenueLocationReadiness(
  venue: Pick<VenueDraft, "coordinates" | "formattedAddress" | "placeIdentity"> | null | undefined,
): VenueLocationReadiness {
  if (!venue) return "no_location";
  if (venue.coordinates) return "confirmed_coordinates";
  if (venue.placeIdentity?.placeId) return "place_identity_only";
  if (venue.formattedAddress && venue.formattedAddress.trim()) return "address_only";
  return "no_location";
}

/* ------------------------------------------------------------------ */
/* VenueDirectionsLink — readiness-gated Directions handoff            */
/* ------------------------------------------------------------------ */

export type VenueDirectionsLink =
  | { available: true; href: string; readiness: Exclude<VenueLocationReadiness, "no_location"> }
  | { available: false; readiness: VenueLocationReadiness; reason: "no_location" };

/**
 * Build the readiness-gated Directions link. Callers use this instead of
 * calling `buildVenueDirectionsUrl` directly so the honest disabled state
 * flows through one code path.
 */
export function getVenueDirectionsLink(draft: VenueDraft | null | undefined): VenueDirectionsLink {
  const readiness = getVenueLocationReadiness(draft);
  if (readiness === "no_location" || !draft) {
    return { available: false, readiness: "no_location", reason: "no_location" };
  }
  const href = buildVenueDirectionsUrl({
    latitude: draft.coordinates?.latitude ?? null,
    longitude: draft.coordinates?.longitude ?? null,
    placeId: draft.placeIdentity?.placeId ?? null,
    formattedAddress: draft.formattedAddress ?? null,
    venueName: draft.name ?? null,
  });
  if (!href) return { available: false, readiness: "no_location", reason: "no_location" };
  return { available: true, href, readiness };
}

/**
 * Honest copy shown when Directions is not yet available.
 * Kept centralized so every surface uses the same wording.
 */
export const VENUE_DIRECTIONS_UNAVAILABLE_COPY =
  "Directions are available after a venue location is confirmed.";

export const VENUE_MOSQUE_UNAVAILABLE_COPY =
  "Nearby mosque search becomes available after venue location is confirmed.";

/* ------------------------------------------------------------------ */
/* VenueMapPresentation — small, honest map view descriptor            */
/* ------------------------------------------------------------------ */

export type VenueMapPresentation = {
  /** Whether the map should render a "Selected venue" marker at all. */
  showSelectedVenueMarker: boolean;
  /** Map center — null means callers should fall back to their own default. */
  center: VenueCoordinates | null;
  /** Suggested zoom — venue-level when coordinates confirmed, else null. */
  zoom: number | null;
};

export function getVenueMapPresentation(
  draft: VenueDraft | null | undefined,
): VenueMapPresentation {
  if (!draft || !draft.coordinates) {
    return { showSelectedVenueMarker: false, center: null, zoom: null };
  }
  return {
    showSelectedVenueMarker: true,
    center: draft.coordinates,
    zoom: 16,
  };
}
