/** How the map's city/GPS switch should describe its *current browse origin*. */
export type BrowseOrigin = { label: string; source: string };
export type ManualBrowsePlace = { label: string };

export function deriveMapBrowseLocation(
  origin: BrowseOrigin,
  manualPlace: ManualBrowsePlace | null | undefined,
): { shownBrowsePlace: string; browsingByGps: boolean } {
  const chosenPlace = manualPlace?.label?.trim();
  return {
    shownBrowsePlace: chosenPlace || origin.label,
    browsingByGps: origin.source === "gps" && !chosenPlace,
  };
}
