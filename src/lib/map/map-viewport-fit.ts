/**
 * Map layout always reserves the top search/filter chrome and bottom sheet.
 * A point may be geographically inside the map viewport but hidden under the
 * sheet; framing within the padded rectangle makes it visibly discoverable.
 * This does not change the user's GPS, region or session distances.
 */
export type LatLngPoint = { lat: number; lng: number };
export type SessionMapScope = "discover" | "hosting";

export function buildMapFitCoordinates(
  scope: SessionMapScope,
  center: LatLngPoint,
  markers: ReadonlyArray<LatLngPoint>,
  selectedId: string | null,
): Array<[number, number]> {
  if (selectedId || !markers.length) return [];
  const positions = markers
    .filter((m) => Number.isFinite(m.lat) && Number.isFinite(m.lng) && Math.abs(m.lat) <= 90 && Math.abs(m.lng) <= 180)
    .map((m): [number, number] => [m.lat, m.lng]);
  if (!positions.length) return [];
  // Discover keeps the chosen GPS/region search origin in view with the
  // sessions. Hosting is global and never uses the viewer's local origin.
  return scope === "discover"
    ? [[center.lat, center.lng], ...positions]
    : positions;
}

export function mapFitPadding(
  viewportWidth: number,
  viewportHeight: number,
): { paddingTopLeft: [number, number]; paddingBottomRight: [number, number] } {
  const w = Math.max(220, Number.isFinite(viewportWidth) ? viewportWidth : 375);
  const h = Math.max(360, Number.isFinite(viewportHeight) ? viewportHeight : 878);
  const side = Math.min(32, Math.round(w * 0.08));
  const top = Math.max(110, Math.min(160, Math.round(h * 0.22)));
  // Mid-sheet occupies half the viewport; leave a safety gutter above it.
  const bottom = Math.min(Math.round(h * 0.54), Math.max(0, h - top - 88));
  return { paddingTopLeft: [side, top], paddingBottomRight: [side, bottom] };
}
