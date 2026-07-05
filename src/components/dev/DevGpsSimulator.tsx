/**
 * Staff-only floating GPS simulator for the home feed. Lets us verify:
 *   - the "Nearby" fallback when geo is null
 *   - the "X.X KM AWAY" distance pill when geo is available
 *
 * Uses the same useGeoStore that the real GPS flow writes into, so cards
 * receive identical props whether the location came from navigator or
 * from this panel.
 */
import * as React from "react";
import { useGeoStore } from "@/lib/geo";
import { MapPin, X } from "lucide-react";

const PRESETS: Array<{ label: string; lat: number; lng: number }> = [
  { label: "Kuala Lumpur", lat: 3.139, lng: 101.6869 },
  { label: "Singapore", lat: 1.3521, lng: 103.8198 },
  { label: "Dubai", lat: 25.2048, lng: 55.2708 },
  { label: "Istanbul", lat: 41.0082, lng: 28.9784 },
  { label: "London", lat: 51.5072, lng: -0.1276 },
];

export function DevGpsSimulator() {
  const [open, setOpen] = React.useState(false);
  const lat = useGeoStore((s) => s.lat);
  const lng = useGeoStore((s) => s.lng);
  const area = useGeoStore((s) => s.area);
  const setGeo = useGeoStore((s) => s.set);

  const clearGeo = () =>
    useGeoStore.setState({
      lat: null,
      lng: null,
      accuracy: null,
      area: null,
      areaStatus: "idle",
      status: "idle",
      confidence: "none",
      fromCache: false,
      lastUpdated: null,
    });

  return (
    <div className="fixed bottom-24 right-4 z-[60] flex flex-col items-end gap-2">
      {open && (
        <div className="w-64 rounded-2xl border border-emerald-core/30 bg-onyx/95 p-3 text-[11px] text-pearl shadow-emerald-soft backdrop-blur-md">
          <div className="mb-2 flex items-center justify-between">
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-emerald-glow">
              GPS Simulator
            </p>
            <button
              onClick={() => setOpen(false)}
              aria-label="Close GPS simulator"
              className="rounded p-1 text-mist hover:text-pearl"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <p className="mb-2 text-[10px] text-mist">
            {lat != null && lng != null
              ? `Active · ${lat.toFixed(3)}, ${lng.toFixed(3)}${area ? ` · ${area}` : ""}`
              : "No fix — cards show the “Nearby” fallback"}
          </p>
          <div className="grid grid-cols-2 gap-1.5">
            {PRESETS.map((p) => (
              <button
                key={p.label}
                onClick={() => setGeo(p.lat, p.lng)}
                className="rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1.5 text-left text-[10px] font-medium text-pearl hover:border-emerald-core/40 hover:text-emerald-glow"
              >
                {p.label}
              </button>
            ))}
          </div>
          <button
            onClick={clearGeo}
            className="mt-2 w-full rounded-lg border border-rose-400/30 bg-rose-500/10 px-2 py-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-rose-200 hover:bg-rose-500/20"
          >
            Clear GPS (Nearby fallback)
          </button>
        </div>
      )}
      <button
        onClick={() => setOpen((v) => !v)}
        aria-label="Toggle GPS simulator"
        className="inline-flex items-center gap-1.5 rounded-full border border-emerald-core/40 bg-onyx/90 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.2em] text-emerald-glow shadow-emerald-soft backdrop-blur-md"
      >
        <MapPin className="h-3 w-3" />
        {lat != null ? "GPS Sim: ON" : "GPS Sim"}
      </button>
    </div>
  );
}
