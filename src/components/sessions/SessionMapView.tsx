import { useEffect, useRef } from "react";
import { attachResizeListeners, createInvalidator, installModalLock } from "@/lib/leaflet-resize";
import { sportIcon } from "@/lib/sport-icons";
import { useI18n } from "@/lib/i18n";

type Marker = {
  id: string;
  lat: number;
  lng: number;
  title: string;
  /** Session visibility — drives marker color so users can read access at a glance. */
  visibility?: string | null;
  /** Primary sport slug — drives the glyph inside the pin (⚽, 🏸, 🎾, …). */
  sportSlug?: string | null;
};

const VISIBILITY_TONE: Record<string, { fill: string; ring: string; glow: string; labelKey: string }> =
  {
    public: {
      fill: "oklch(0.78 0.16 156)",
      ring: "oklch(0.95 0.04 156)",
      glow: "rgba(16,185,129,0.55)",
      labelKey: "sessions.map.visibility.public",
    },
    club: {
      fill: "oklch(0.72 0.13 200)",
      ring: "oklch(0.95 0.04 200)",
      glow: "rgba(56,189,248,0.55)",
      labelKey: "sessions.map.visibility.club",
    },
    private: {
      fill: "oklch(0.70 0.18 18)",
      ring: "oklch(0.95 0.04 18)",
      glow: "rgba(251,113,133,0.55)",
      labelKey: "sessions.map.visibility.private",
    },
    unlisted: {
      fill: "oklch(0.72 0.18 295)",
      ring: "oklch(0.95 0.04 295)",
      glow: "rgba(192,132,252,0.55)",
      labelKey: "sessions.map.visibility.unlisted",
    },
  };

/** Inject the glowing-pin keyframes once per page. */
function ensurePinStyles() {
  if (typeof document === "undefined") return;
  if (document.getElementById("ilwir-map-pin-styles")) return;
  const s = document.createElement("style");
  s.id = "ilwir-map-pin-styles";
  s.textContent = `
@keyframes ilwir-pin-pulse {
  0%   { box-shadow: 0 0 0 0 var(--pin-glow), 0 0 0 1px var(--pin-ring) inset; }
  70%  { box-shadow: 0 0 0 10px transparent, 0 0 0 1px var(--pin-ring) inset; }
  100% { box-shadow: 0 0 0 0 transparent, 0 0 0 1px var(--pin-ring) inset; }
}
.ilwir-pin {
  width: 34px; height: 34px;
  display: grid; place-items: center;
  border-radius: 9999px;
  background: radial-gradient(circle at 30% 30%, color-mix(in oklab, var(--pin-fill) 85%, white 15%), var(--pin-fill) 70%);
  color: white;
  font-size: 16px;
  line-height: 1;
  border: 2px solid var(--pin-ring);
  filter: drop-shadow(0 4px 10px var(--pin-glow));
  animation: ilwir-pin-pulse 2.4s ease-out infinite;
  transition: transform 200ms ease;
}
.ilwir-pin:hover { transform: scale(1.08); }
.ilwir-pin-emoji { filter: drop-shadow(0 1px 2px rgba(0,0,0,0.35)); }
`;
  document.head.appendChild(s);
}

/**
 * Leaflet map view. Imports leaflet dynamically inside useEffect so the
 * `window`-dependent module never executes during SSR.
 *
 * Markers are rendered as glowing, sport-aware divIcon pins. Color tone
 * matches the session's privacy badge (Public = emerald, Club = cyan,
 * Invite-only = rose, Unlisted = violet); the glyph inside is the sport's
 * icon (⚽, 🏸, 🎾, …) so users can read both access and sport at a glance.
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
  const { t } = useI18n();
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
      ensurePinStyles();
      if (!mapRef.current) {
        mapRef.current = L.map(ref.current, { zoomControl: false }).setView(
          [center.lat, center.lng],
          12,
        );
        L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
          attribution: "© OpenStreetMap contributors",
          maxZoom: 19,
        }).addTo(mapRef.current);
      }
      if (markerLayerRef.current) markerLayerRef.current.clearLayers();
      markerLayerRef.current = L.layerGroup().addTo(mapRef.current);
      markers.forEach((m) => {
        const tone =
          VISIBILITY_TONE[(m.visibility ?? "public").toString()] ?? VISIBILITY_TONE.public;
        const glyph = sportIcon(m.sportSlug ?? null);
        const toneLabel = t(tone.labelKey);
        const html = `<div class="ilwir-pin" style="--pin-fill:${tone.fill};--pin-ring:${tone.ring};--pin-glow:${tone.glow}" role="img" aria-label="${escapeAttr(m.title)} — ${toneLabel}"><span class="ilwir-pin-emoji">${glyph}</span></div>`;
        const icon = L.divIcon({
          html,
          className: "ilwir-pin-wrap",
          iconSize: [34, 34],
          iconAnchor: [17, 17],
          popupAnchor: [0, -16],
        });
        const mk = L.marker([m.lat, m.lng], { icon }).bindPopup(
          `<strong>${escapeHtml(m.title)}</strong><br/><span style="opacity:0.7">${toneLabel}</span>`,
        );
        mk.bindTooltip(`${m.title} — ${toneLabel}`, { direction: "top", offset: [0, -16] });
        if (onSelect) mk.on("click", () => onSelect(m.id));
        mk.addTo(markerLayerRef.current);
      });
      // rAF-batched resize + body.modal-open driven full input lock so the
      // map can't be panned/zoomed (mouse, wheel, touch, trackpad, keys)
      // while a sheet is open over it.
      const invalidate = createInvalidator(() => mapRef.current);
      const detachResize = attachResizeListeners(ref.current, invalidate);
      const detachLock = installModalLock(() => mapRef.current);
      cleanup = () => {
        detachResize();
        detachLock();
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
      aria-label={t("sessions.map.showing", {
        count: markers.length,
        plural: markers.length === 1 ? t("sessions.results.session") : t("sessions.results.sessions"),
      })}
      style={{ height, width: "100%", borderRadius: 16, overflow: "hidden" }}
    />
  );
}

function escapeHtml(s: string): string {
  return s.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string,
  );
}
function escapeAttr(s: string): string {
  return escapeHtml(s);
}
