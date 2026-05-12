import { useEffect, useRef } from "react";
import { attachResizeListeners, createInvalidator, installModalLock } from "@/lib/leaflet-resize";

type Marker = {
  id: string;
  lat: number;
  lng: number;
  title: string;
  /** Session visibility — drives marker color so users can read access at a glance. */
  visibility?: string | null;
};

const VISIBILITY_TONE: Record<
  string,
  { fill: string; ring: string; label: string }
> = {
  public: { fill: "oklch(0.78 0.16 156)", ring: "oklch(0.95 0.04 156)", label: "Public" },
  club: { fill: "oklch(0.72 0.13 200)", ring: "oklch(0.95 0.04 200)", label: "Club only" },
  private: { fill: "oklch(0.70 0.18 18)", ring: "oklch(0.95 0.04 18)", label: "Invite only" },
  unlisted: { fill: "oklch(0.72 0.18 295)", ring: "oklch(0.95 0.04 295)", label: "Unlisted" },
};

/**
 * Leaflet map view. Imports leaflet dynamically inside useEffect so the
 * `window`-dependent module never executes during SSR.
 *
 * Markers are rendered as color-coded circles whose tone matches the
 * session card privacy badges (Public = emerald, Club = cyan, Invite-only
 * = rose, Unlisted = violet) so users can read access at a glance from
 * the map view.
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
        const tone =
          VISIBILITY_TONE[(m.visibility ?? "public").toString()] ?? VISIBILITY_TONE.public;
        const mk = L.circleMarker([m.lat, m.lng], {
          radius: 9,
          color: tone.ring,
          weight: 2,
          fillColor: tone.fill,
          fillOpacity: 0.95,
        }).bindPopup(
          `<strong>${escapeHtml(m.title)}</strong><br/><span style="opacity:0.7">${tone.label}</span>`,
        );
        mk.bindTooltip(`${m.title} — ${tone.label}`, { direction: "top", offset: [0, -8] });
        if (onSelect) mk.on("click", () => onSelect(m.id));
        mk.addTo(markerLayerRef.current);
      });
      // Re-measure on container resize, tab visibility, orientation change,
      // and window resize so the map renders correctly when sheets/tabs open
      // or the device rotates.
      const map = mapRef.current!;
      const invalidate = () => {
        try { map.invalidateSize(false); } catch { /* unmounted */ }
      };
      const ro = typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => invalidate())
        : null;
      if (ro && ref.current) ro.observe(ref.current);
      const onVis = () => { if (!document.hidden) invalidate(); };
      window.addEventListener("resize", invalidate);
      window.addEventListener("orientationchange", invalidate);
      document.addEventListener("visibilitychange", onVis);
      // Initial post-mount kick (covers being mounted hidden inside a tab).
      const kick = window.setTimeout(invalidate, 0);
      cleanup = () => {
        window.clearTimeout(kick);
        ro?.disconnect();
        window.removeEventListener("resize", invalidate);
        window.removeEventListener("orientationchange", invalidate);
        document.removeEventListener("visibilitychange", onVis);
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

  return (
    <div
      ref={ref}
      role="region"
      aria-label={`Map showing ${markers.length} ${markers.length === 1 ? "session" : "sessions"}`}
      style={{ height, width: "100%", borderRadius: 16, overflow: "hidden" }}
    />
  );
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string,
  );
}
