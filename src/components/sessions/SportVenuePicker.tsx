import { useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import { ChevronRight, MapPin } from "lucide-react";
import { cn } from "@/lib/utils";
import { useRegionContext } from "@/lib/region-context";
import { useGeoStore } from "@/lib/geo";
import { VenuePickerSheet, type SelectedVenue } from "./VenuePickerSheet";
import { VenueMeta } from "./VenueMeta";
import type { VenueSocial } from "./VenueSocialProof";
import { formatDriveTime, type VenueBadgeKind } from "@/lib/venues-utils";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";

export type SportVenuePickerValue = {
  venue_id: string | null;
  venue_name: string;
  venue_address: string;
  venue_city?: string | null;
  venue_sport_slugs?: string[];
  lat: number | null;
  lng: number | null;
  venue_badge?: VenueBadgeKind;
  venue_social?: VenueSocial;
};

export function SportVenuePicker({
  sportId,
  sportSlug,
  sportLabel,
  value,
  onChange,
  openDropPinRequest = 0,
}: {
  sportId: string | null;
  sportSlug: string | null;
  sportLabel: string | null;
  value: SportVenuePickerValue;
  onChange: (v: SportVenuePickerValue) => void;
  /** Increment to open the picker directly at its existing drop-pin map. */
  openDropPinRequest?: number;
}) {
  const [open, setOpen] = useState(false);
  const seenDropPinRequest = useRef(openDropPinRequest);
  const { region } = useRegionContext();
  // Reuse the globally warmed geolocation (cached + live) so the venue sheet
  // gets nearby→far ranking without re-prompting for permission.
  const lat = useGeoStore((s) => s.lat);
  const lng = useGeoStore((s) => s.lng);
  const geoStatus = useGeoStore((s) => s.status);
  const lastGeoRequestedAt = useGeoStore((s) => s.lastRequestedAt);
  const requestLocation = useGeoStore((s) => s.request);
  const geo = useMemo(() => (lat != null && lng != null ? { lat, lng } : null), [lat, lng]);
  const hasVenue = !!(value.lat != null && value.lng != null);
  const requestedLocationOnEntry = useRef(false);

  useEffect(() => {
    if (requestedLocationOnEntry.current) return;
    requestedLocationOnEntry.current = true;
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      useGeoStore.setState({ status: "unavailable" });
      return;
    }
    // A shared request may already have been made by the application shell or
    // this flow. Do not prompt twice on the sheet / pin panel's first render.
    if (lastGeoRequestedAt != null && Date.now() - lastGeoRequestedAt < 5 * 60_000) return;
    requestLocation();
  }, [lastGeoRequestedAt, requestLocation]);

  useEffect(() => {
    if (openDropPinRequest <= seenDropPinRequest.current) return;
    seenDropPinRequest.current = openDropPinRequest;
    setOpen(true);
  }, [openDropPinRequest]);

  // Re-apply a venue created via the fullscreen /sessions/new/pin route.
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem("ilwir.pendingPinVenue");
      if (!raw) return;
      const v = JSON.parse(raw) as {
        id: string;
        name: string;
        address: string | null;
        city: string | null;
        lat: number;
        lng: number;
        sport_slugs: string[];
      };
      sessionStorage.removeItem("ilwir.pendingPinVenue");
      onChange({
        venue_id: v.id,
        venue_name: v.name,
        venue_address: v.address ?? "",
        venue_city: v.city,
        venue_sport_slugs: v.sport_slugs,
        lat: v.lat,
        lng: v.lng,
      });
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleSelect(v: SelectedVenue) {
    onChange({
      venue_id: v.id,
      venue_name: v.name,
      venue_address: v.address ?? "",
      venue_city: v.city,
      venue_sport_slugs: v.sport_slugs,
      lat: v.lat,
      lng: v.lng,
    });
  }

  return (
    <div>
      <motion.button
        type="button"
        whileTap={{ scale: 0.985 }}
        onClick={() => setOpen(true)}
        disabled={!sportId}
        className={cn(
          "w-full text-left rounded-2xl border px-4 py-3 transition flex items-center gap-3",
          "bg-white/[0.02] border-white/10 hover:border-emerald-core/40 hover:bg-emerald-core/[0.04]",
          hasVenue && "border-emerald-core/50 bg-emerald-core/[0.06] glow-emerald-sm",
          !sportId && "opacity-50 cursor-not-allowed",
        )}
      >
        <div
          className={cn(
            "h-11 w-11 rounded-2xl grid place-items-center shrink-0",
            hasVenue ? "bg-emerald-core/15 text-emerald-core" : "bg-white/5 text-muted-foreground",
          )}
        >
          <MapPin className="h-5 w-5" />
        </div>
        <div className="flex-1 min-w-0">
          {hasVenue ? (
            <>
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-sm font-medium text-foreground truncate">
                  {value.venue_name || "Selected venue"}
                </span>
                <VenueMeta
                  venue_badge={value.venue_badge}
                  venue_social={undefined}
                  venueId={value.venue_id ?? undefined}
                  bucket="picker-selected"
                  showSocial={false}
                  fallback="none"
                  className="shrink-0"
                />
              </div>
              <div className="text-[12px] text-muted-foreground truncate">
                {[
                  value.venue_city || value.venue_address,
                  geo && value.lat != null && value.lng != null
                    ? formatDriveTime(
                        ((): number => {
                          const R = 6371;
                          const toRad = (n: number) => (n * Math.PI) / 180;
                          const dLat = toRad((value.lat ?? 0) - geo.lat);
                          const dLng = toRad((value.lng ?? 0) - geo.lng);
                          const a =
                            Math.sin(dLat / 2) ** 2 +
                            Math.cos(toRad(geo.lat)) *
                              Math.cos(toRad(value.lat ?? 0)) *
                              Math.sin(dLng / 2) ** 2;
                          return 2 * R * Math.asin(Math.sqrt(a));
                        })(),
                      )
                    : null,
                ]
                  .filter(Boolean)
                  .join(" · ") || "Tap to change"}
              </div>
              <VenueMeta
                venue_badge={undefined}
                venue_social={value.venue_social}
                venueId={value.venue_id ?? undefined}
                bucket="picker-selected"
                showBadge={false}
                fallback="placeholder"
                className="mt-0.5"
              />
            </>
          ) : (
            <>
              <div className="text-sm font-medium text-foreground truncate">
                {sportId ? `Pick a ${sportLabel ?? "venue"}` : "Pick a sport first"}
              </div>
              <div className="text-[12px] text-muted-foreground truncate flex items-center gap-1">
                <DiamondIcon className="h-3 w-3 text-amber-300" />
                {sportId
                  ? "ILWIR knows the best venues for your sport"
                  : "Sport unlocks sport-aware venue suggestions"}
              </div>
            </>
          )}
        </div>
        <ChevronRight className="h-4 w-4 text-muted-foreground" />
      </motion.button>

      {(geoStatus === "denied" || geoStatus === "unavailable") && !hasVenue && (
        <div
          role="status"
          className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300/25 bg-amber-300/[0.06] px-3 py-2 text-[11px] text-amber-100"
          data-testid="venue-location-recovery"
        >
          <span>
            {geoStatus === "denied"
              ? "Location permission was denied. Search or drop a pin manually, or retry location."
              : "Location is unavailable on this device. Search or drop a pin manually."}
          </span>
          {geoStatus === "denied" && (
            <button
              type="button"
              onClick={requestLocation}
              className="min-h-11 rounded-lg border border-amber-200/30 px-3 font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow"
              data-testid="venue-location-retry"
            >
              Retry location
            </button>
          )}
        </div>
      )}

      <VenuePickerSheet
        open={open}
        onOpenChange={setOpen}
        sportId={sportId}
        sportSlug={sportSlug}
        sportLabel={sportLabel}
        geo={geo}
        country={region.country}
        city={region.city}
        selectedId={value.venue_id}
        onSelect={handleSelect}
        openDropPinRequest={openDropPinRequest}
      />
    </div>
  );
}
