import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

type Marker = { id: string; lat: number; lng: number; title: string };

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
  const mapRef = useRef<L.Map | null>(null);

  useEffect(() => {
    if (!ref.current || mapRef.current) return;
    const map = L.map(ref.current, { zoomControl: false }).setView(
      [center.lat, center.lng],
      12,
    );
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "© OSM",
      maxZoom: 19,
    }).addTo(map);
    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.eachLayer((l) => {
      if ((l as any)._latlng && (l as L.Marker).getPopup) map.removeLayer(l);
    });
    const icon = L.divIcon({
      className: "",
      html: `<div style="width:18px;height:18px;border-radius:9999px;background:#10b981;box-shadow:0 0 0 4px rgba(16,185,129,.25);"></div>`,
      iconSize: [18, 18],
      iconAnchor: [9, 9],
    });
    markers.forEach((m) => {
      const mk = L.marker([m.lat, m.lng], { icon }).addTo(map).bindPopup(m.title);
      if (onSelect) mk.on("click", () => onSelect(m.id));
    });
  }, [markers, onSelect]);

  useEffect(() => {
    mapRef.current?.setView([center.lat, center.lng]);
  }, [center.lat, center.lng]);

  return (
    <div
      ref={ref}
      className="w-full overflow-hidden rounded-3xl border border-border"
      style={{ height }}
    />
  );
}
