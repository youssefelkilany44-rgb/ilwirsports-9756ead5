/**
 * SessionVenueField — single shared venue field used by both the
 * Create Session wizard and the Manage Session edit sheet.
 *
 * Composes (does NOT reimplement) the existing premium pieces:
 *   • SportVenuePicker  — address search + nearby + favourites + drop-pin
 *   • VenueLiveMapCard  — live map preview
 *   • Address override input
 *   • Indoor/outdoor toggle
 *
 * Stateless / fully controlled: parent owns the VenueValue.
 */
import { useEffect, useMemo, useState } from "react";
import { AlertCircle } from "lucide-react";
import { SportVenuePicker } from "@/components/sessions/SportVenuePicker";
import { VenueLiveMapCard } from "@/components/sessions/VenueLiveMapCard";
import { VenueConfirmationCard } from "@/components/sessions/VenueConfirmationCard";
import { Skeleton } from "@/components/ui/skeleton";
import { getSportMeta } from "@/lib/allowed-sports";
import { useApp } from "@/lib/store";
import { venueDraftFromSessionValue, type VenueDraftSnapshot } from "@/lib/venue-model";

export type VenueFieldIssue = "venue_type" | "address" | "coords";

export type VenueValidation = {
  valid: boolean;
  issues: VenueFieldIssue[];
  message: string | null;
};

export function validateSessionVenueDetailed(v: SessionVenueValue): VenueValidation {
  const issues: VenueFieldIssue[] = [];
  if (!v.venue_type) issues.push("venue_type");
  if (!v.venue_address.trim()) issues.push("address");
  if (v.lat == null || v.lng == null) issues.push("coords");

  // venue_type-less drafts are allowed (parent decides when to show)
  if (!v.venue_type) {
    return { valid: issues.length === 0, issues, message: null };
  }

  let message: string | null = null;
  if (issues.includes("address") && issues.includes("coords")) {
    message = "Pick a venue, search an address, or drop a pin so players can find it.";
  } else if (issues.includes("coords")) {
    message = "Drop a pin or pick a nearby venue so we can show the map.";
  } else if (issues.includes("address")) {
    message = "Add a short address so players know where to go.";
  }
  return { valid: issues.length === 0, issues, message };
}

/** @deprecated use validateSessionVenueDetailed */
export function validateSessionVenue(v: SessionVenueValue): string | null {
  return validateSessionVenueDetailed(v).message;
}

export type SessionVenueValue = {
  venue_id: string | null;
  venue_name: string;
  venue_address: string;
  venue_city: string | null;
  venue_sport_slugs?: string[];
  lat: number | null;
  lng: number | null;
  venue_type: "indoor" | "outdoor";
};

export function SessionVenueField({
  value,
  onChange,
  sportId,
  sportSlug,
  sportLabel,
  onValidityChange,
  showError = false,
  persistedBaseline = null,
}: {
  value: SessionVenueValue;
  onChange: (v: SessionVenueValue) => void;
  sportId: string | null;
  sportSlug: string | null;
  sportLabel: string | null;
  onValidityChange?: (state: {
    valid: boolean;
    ready: boolean;
    error: string | null;
    issues: VenueFieldIssue[];
  }) => void;
  showError?: boolean;
  /** Manage Session passes the last server-persisted venue snapshot so the
   *  confirmation card can surface "Unsaved venue change" honestly. Create
   *  Session leaves this null. */
  persistedBaseline?: VenueDraftSnapshot | null;
}) {
  const barakah = useApp((s) => s.barakah);
  const sportEmoji = getSportMeta(sportLabel ?? (undefined as any))?.emoji ?? null;

  const [geo, setGeo] = useState<{ lat: number; lng: number } | null>(null);
  const [mapReady, setMapReady] = useState(false);
  useEffect(() => {
    if (typeof navigator === "undefined" || !navigator.geolocation || geo) return;
    navigator.geolocation.getCurrentPosition(
      (p) => setGeo({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => {},
      { maximumAge: 5 * 60 * 1000, timeout: 4000 },
    );
  }, [geo]);

  // Map initialisation grace window. Becomes ready after a paint tick so the
  // skeleton overlay surfaces just long enough to feel intentional.
  useEffect(() => {
    if (mapReady) return;
    const t = setTimeout(() => setMapReady(true), 450);
    return () => clearTimeout(t);
  }, [mapReady]);

  const validation = useMemo(() => validateSessionVenueDetailed(value), [value]);
  const { message: error, issues } = validation;
  useEffect(() => {
    onValidityChange?.({ valid: validation.valid, ready: mapReady, error, issues });
  }, [validation.valid, error, issues, mapReady, onValidityChange]);
  const hasIssue = (k: VenueFieldIssue) => showError && issues.includes(k);

  if (!sportId) {
    return (
      <div className="rounded-2xl border border-dashed border-border bg-card/40 p-4 text-center text-[11px] text-mist">
        Pick a sport first to surface compatible venues.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <SportVenuePicker
        sportId={sportId}
        sportSlug={sportSlug}
        sportLabel={sportLabel}
        value={{
          venue_id: value.venue_id,
          venue_name: value.venue_name,
          venue_address: value.venue_address,
          venue_city: value.venue_city,
          venue_sport_slugs: value.venue_sport_slugs ?? [],
          lat: value.lat,
          lng: value.lng,
        }}
        onChange={(v) =>
          onChange({
            ...value,
            venue_id: v.venue_id,
            venue_name: v.venue_name,
            venue_address: v.venue_address,
            venue_city: v.venue_city ?? null,
            venue_sport_slugs: v.venue_sport_slugs ?? [],
            lat: v.lat,
            lng: v.lng,
          })
        }
      />

      <div
        className={`relative rounded-3xl ${hasIssue("coords") ? "ring-2 ring-destructive/60" : ""}`}
      >
        <VenueLiveMapCard
          venueName={value.venue_name}
          venueCity={value.venue_city}
          venueAddress={value.venue_address}
          lat={value.lat}
          lng={value.lng}
          sportId={sportId}
          sportLabel={sportLabel}
          sportEmoji={sportEmoji}
          userLat={geo?.lat ?? null}
          userLng={geo?.lng ?? null}
          barakahMode={barakah}
        />
        {!mapReady && (
          <div
            aria-busy="true"
            aria-label="Loading map"
            className="absolute inset-0 z-10 overflow-hidden rounded-3xl"
          >
            <Skeleton className="h-full w-full rounded-3xl bg-card/70" />
          </div>
        )}
        {hasIssue("coords") && (
          <p className="mt-1.5 text-[11px] text-destructive">
            Drop a pin or pick a nearby venue to set coordinates.
          </p>
        )}
      </div>

      {showError && error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-[12px] text-destructive"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {(value.venue_name || value.venue_address || value.lat != null) && (
        <VenueConfirmationCard
          draft={venueDraftFromSessionValue(value)}
          persisted={persistedBaseline}
        />
      )}

      {(value.venue_address || hasIssue("address")) && (
        <label className="block">
          <span className="mb-1 block text-[10px] font-bold uppercase tracking-[0.22em] text-mist">
            Address (edit if needed)
          </span>
          <input
            value={value.venue_address}
            onChange={(e) => onChange({ ...value, venue_address: e.target.value })}
            className={`premium-input ${hasIssue("address") ? "ring-2 ring-destructive/60" : ""}`}
            aria-invalid={hasIssue("address") || undefined}
            placeholder={hasIssue("address") ? "Add a short address players can find" : undefined}
          />
          {hasIssue("address") && (
            <p className="mt-1 text-[11px] text-destructive">Address is required.</p>
          )}
        </label>
      )}

      <div>
        <span
          className={`mb-1 block text-[10px] font-bold uppercase tracking-[0.22em] ${hasIssue("venue_type") ? "text-destructive" : "text-mist"}`}
        >
          Venue environment{" "}
          {hasIssue("venue_type") && <span className="ml-1 normal-case">— pick one</span>}
        </span>
        <div
          className={`grid grid-cols-2 gap-2 ${hasIssue("venue_type") ? "rounded-2xl ring-2 ring-destructive/60 p-1" : ""}`}
        >
          {(["indoor", "outdoor"] as const).map((opt) => {
            const active = value.venue_type === opt;
            return (
              <button
                key={opt}
                type="button"
                onClick={() => onChange({ ...value, venue_type: opt })}
                className={`min-h-[56px] rounded-2xl border px-3 py-2.5 text-left transition ${
                  active
                    ? "border-emerald-core/60 bg-emerald-core/10 text-pearl"
                    : "border-border bg-card/40 text-mist hover:text-pearl"
                }`}
              >
                <p className="text-[10px] font-bold uppercase tracking-[0.24em]">
                  {opt === "indoor" ? "Indoor" : "Outdoor"}
                </p>
                <p className="mt-0.5 text-xs leading-snug">
                  {opt === "indoor" ? "Covered court or hall" : "Open-air pitch or park"}
                </p>
              </button>
            );
          })}
        </div>
        <p className="mt-2 text-[11px] leading-snug text-mist/70">
          {value.venue_type === "indoor"
            ? "Protected from rain and weather interruptions."
            : "Players may receive weather safety updates near session time."}
        </p>
      </div>
    </div>
  );
}
