import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { ChevronRight, MapPin, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { useRegionContext } from "@/lib/region-context";
import { VenuePickerSheet, type SelectedVenue } from "./VenuePickerSheet";

export type SportVenuePickerValue = {
  venue_id: string | null;
  venue_name: string;
  venue_address: string;
  venue_city?: string | null;
  venue_sport_slugs?: string[];
  lat: number | null;
  lng: number | null;
};

export function SportVenuePicker({
  sportId,
  sportSlug,
  sportLabel,
  value,
  onChange,
}: {
  sportId: string | null;
  sportSlug: string | null;
  sportLabel: string | null;
  value: SportVenuePickerValue;
  onChange: (v: SportVenuePickerValue) => void;
}) {
  const [open, setOpen] = useState(false);
  const [geo, setGeo] = useState<{ lat: number; lng: number } | null>(null);
  const { region } = useRegionContext();
  const hasVenue = !!(value.lat != null && value.lng != null);

  // Try to grab geolocation lazily so distance ranking works.
  useEffect(() => {
    if (typeof navigator === "undefined" || !navigator.geolocation || geo) return;
    navigator.geolocation.getCurrentPosition(
      (p) => setGeo({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => {},
      { maximumAge: 5 * 60 * 1000, timeout: 4000 },
    );
  }, [geo]);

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
              <div className="text-sm font-medium text-foreground truncate">
                {value.venue_name || "Selected venue"}
              </div>
              <div className="text-[12px] text-muted-foreground truncate">
                {value.venue_city || value.venue_address || "Tap to change"}
              </div>
            </>
          ) : (
            <>
              <div className="text-sm font-medium text-foreground truncate">
                {sportId ? `Pick a ${sportLabel ?? "venue"}` : "Pick a sport first"}
              </div>
              <div className="text-[12px] text-muted-foreground truncate flex items-center gap-1">
                <Sparkles className="h-3 w-3 text-amber-300" />
                {sportId
                  ? "ILWIR knows the best venues for your sport"
                  : "Sport unlocks sport-aware venue suggestions"}
              </div>
            </>
          )}
        </div>
        <ChevronRight className="h-4 w-4 text-muted-foreground" />
      </motion.button>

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
      />
    </div>
  );
}
