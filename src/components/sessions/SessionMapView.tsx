import { useEffect, useRef } from "react";

type Marker = { id: string; lat: number; lng: number; title: string };

/**
 * Leaflet map view. Imports leaflet dynamically inside useEffect so the
 * `window`-dependent module never executes during SSR.
 */
export function SessionMapView({
  center,
  markers,
  onSelect,
  height = 320,
}: {
  center: { lat: number; lng: number };
  markers: Marker[];
  onSelect?: (id: string) => void;
  height?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const mapRef = useRef<any>(null);
  const markerLayerRef = useRef<any>(null);

  useEffect(() => {
    let cancelled = false;
    let cleanup: (() => void) | undefined;
    (async () => {
      if (!ref.current) return;
      const L = (await import("leaflet")).default;
      await import("leaflet/dist/leaflet.css");
      if (cancelled || !ref.current) return;
      if (!mapRef.current) {
        mapRef.current = L.map(ref.current, { zoomControl: false }).setView(
          [center.lat, center.lng],
          12,
        );
        L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
          attribution: "© OSM",
          maxZoom: 19,
        }).addTo(mapRef.current);
      }
      if (markerLayerRef.current) markerLayerRef.current.clearLayers();
      markerLayerRef.current = L.layerGroup().addTo(mapRef.current);
      markers.forEach((m) => {
        const mk = L.marker([m.lat, m.lng]).bindPopup(m.title);
        if (onSelect) mk.on("click", () => onSelect(m.id));
        mk.addTo(markerLayerRef.current);
      });
      cleanup = () => {
        mapRef.current?.remove();
        mapRef.current = null;
      };
    })();
    return () => {
      cancelled = true;
      cleanup?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [center.lat, center.lng, JSON.stringify(markers)]);

  return <div ref={ref} style={{ height, width: "100%", borderRadius: 16, overflow: "hidden" }} />;
}
