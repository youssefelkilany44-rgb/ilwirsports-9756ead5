import { useEffect, useRef, useState } from "react";
import type * as LeafletNS from "leaflet";
import { Search } from "lucide-react";

export function VenueMapPicker({
  value,
  onChange,
}: {
  value: { lat: number | null; lng: number | null; address?: string | null };
  onChange: (v: { lat: number; lng: number; address?: string | null }) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LeafletNS.Map | null>(null);
  const markerRef = useRef<LeafletNS.Marker | null>(null);
  const LRef = useRef<typeof LeafletNS | null>(null);
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    let cancelled = false;
    (async () => {
      const [{ default: L }] = await Promise.all([
        import("leaflet"),
        import("leaflet/dist/leaflet.css"),
      ]);
      if (cancelled || !ref.current || mapRef.current) return;
      LRef.current = L;
      const start: [number, number] =
        value.lat != null && value.lng != null ? [value.lat, value.lng] : [3.139, 101.6869];
      const map = L.map(ref.current).setView(start, 12);
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "© OSM",
        maxZoom: 19,
      }).addTo(map);
      mapRef.current = map;
      if (value.lat != null && value.lng != null) {
        markerRef.current = L.marker([value.lat, value.lng]).addTo(map);
      }
      map.on("click", (e: LeafletNS.LeafletMouseEvent) => {
        const { lat, lng } = e.latlng;
        placeMarker(lat, lng);
        onChange({ lat, lng, address: value.address });
        reverseGeocode(lat, lng).then((addr) => {
          if (addr) onChange({ lat, lng, address: addr });
        });
      });
    })();
    return () => {
      cancelled = true;
      mapRef.current?.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function placeMarker(lat: number, lng: number) {
    const map = mapRef.current;
    const L = LRef.current;
    if (!map || !L) return;
    if (markerRef.current) markerRef.current.setLatLng([lat, lng]);
    else markerRef.current = L.marker([lat, lng]).addTo(map);
    map.panTo([lat, lng]);
  }

  async function search() {
    if (!query.trim()) return;
    setSearching(true);
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(query)}`,
      );
      const data = await res.json();
      if (data?.[0]) {
        const lat = parseFloat(data[0].lat);
        const lng = parseFloat(data[0].lon);
        placeMarker(lat, lng);
        mapRef.current?.setView([lat, lng], 15);
        onChange({ lat, lng, address: data[0].display_name });
      }
    } finally {
      setSearching(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 rounded-full border border-border bg-card px-4 py-2.5">
        <Search className="h-4 w-4 text-mist" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), search())}
          placeholder="Search venue or address…"
          className="w-full bg-transparent text-sm text-pearl placeholder:text-mist focus:outline-none"
        />
        <button
          type="button"
          onClick={search}
          disabled={searching}
          className="rounded-full bg-emerald-core/15 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.18em] text-emerald-glow"
        >
          {searching ? "…" : "Find"}
        </button>
      </div>
      <div ref={ref} className="h-72 w-full overflow-hidden rounded-3xl border border-border" />
      <p className="text-[11px] text-mist">Tap on the map to drop a pin.</p>
    </div>
  );
}

async function reverseGeocode(lat: number, lng: number): Promise<string | null> {
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}`,
    );
    const data = await res.json();
    return data?.display_name ?? null;
  } catch {
    return null;
  }
}
