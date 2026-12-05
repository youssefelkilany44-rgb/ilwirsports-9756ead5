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
import { DeferredMapMount } from "@/components/sessions/DeferredMapMount";
import { VenueConfirmationCard } from "@/components/sessions/VenueConfirmationCard";
import { useI18n } from "@/lib/i18n";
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
    message = "venue.hint.both";
  } else if (issues.includes("coords")) {
    message = "venue.hint.coords";
  } else if (issues.includes("address")) {
    message = "venue.hint.address";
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
  const { t } = useI18n();
  const barakah = useApp((s) => s.barakah);
  const sportEmoji = getSportMeta(sportLabel ?? (undefined as any))?.emoji ?? null;

  const [mapStatus, setMapStatus] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [geoStatus, setGeoStatus] = useState<"idle" | "loading" | "denied" | "unsupported">(
    "idle",
  );
  const [openDropPinRequest, setOpenDropPinRequest] = useState(0);
  const hasCoords = value.lat != null && value.lng != null;
  const venueUiReady = !hasCoords || mapStatus === "ready" || mapStatus === "error";
  const requestDropPin = () => setOpenDropPinRequest((request) => request + 1);

  const validation = useMemo(() => validateSessionVenueDetailed(value), [value]);
  const { message: error, issues } = validation;
  useEffect(() => {
    onValidityChange?.({ valid: validation.valid, ready: venueUiReady, error, issues });
  }, [validation.valid, error, issues, venueUiReady, onValidityChange]);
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
        openDropPinRequest={openDropPinRequest}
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
        <DeferredMapMount
          placeholder={
            <div
              className="h-56 rounded-3xl border border-border bg-card/60"
              aria-hidden
            />
          }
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
            userLat={null}
            userLng={null}
            barakahMode={barakah}
            onMapStatusChange={setMapStatus}
            onOpenDropPin={requestDropPin}
            onPinMove={(la, ln) => {
              // Dragging the pin no longer matches a searched venue id. Keep
              // the name the host typed, but make the coordinates authoritative.
              onChange({
                ...value,
                lat: la,
                lng: ln,
                venue_id: null,
                venue_address:
                  value.venue_address || `${la.toFixed(5)}, ${ln.toFixed(5)}`,
              });
            }}
          />
        </DeferredMapMount>
        {value.lat != null && value.lng != null && (
          <p className="mt-2 text-[11px] text-mist/80">
            Drag the pin on the map to fine-tune the exact meeting point.
          </p>
        )}
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (typeof navigator === "undefined" || !navigator.geolocation) {
                setGeoStatus("unsupported");
                return;
              }
              setGeoStatus("loading");
              navigator.geolocation.getCurrentPosition(
                (pos) => {
                  const la = pos?.coords?.latitude;
                  const ln = pos?.coords?.longitude;
                  if (typeof la !== "number" || typeof ln !== "number") {
                    setGeoStatus("denied");
                    return;
                  }
                  setGeoStatus("idle");
                  onChange({
                    ...value,
                    lat: la,
                    lng: ln,
                    venue_name: value.venue_name || t("sessions.create.venue.currentLocation"),
                    venue_address:
                      value.venue_address ||
                      `${la.toFixed(5)}, ${ln.toFixed(5)}`,
                  });
                },
                () => setGeoStatus("denied"),
                { enableHighAccuracy: false, maximumAge: 5 * 60 * 1000, timeout: 8000 },
              );
            }}
            disabled={geoStatus === "loading"}
            aria-busy={geoStatus === "loading"}
            className="min-h-11 rounded-full border border-border px-4 text-[11px] font-bold uppercase tracking-[0.18em] text-mist disabled:opacity-50"
          >
            {geoStatus === "loading" ? t("sessions.create.venue.locating") : t("sessions.create.venue.useMyLocation")}
          </button>
          {geoStatus === "denied" && (
            <span role="status" className="text-[11px] text-mist">
              {t("sessions.create.venue.geoDenied")}
            </span>
          )}
          {geoStatus === "unsupported" && (
            <span role="status" className="text-[11px] text-mist">
              {t("sessions.create.venue.unsupported")}
            </span>
          )}
        </div>
        {hasIssue("coords") && (
          <p className="mt-1.5 text-[11px] text-destructive">
            {t("sessions.create.venue.coordsRequired")}
          </p>
        )}
      </div>

      {showError && error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-[12px] text-destructive"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error && error.startsWith("venue.") ? t(`sessions.create.${error}`) : error}</span>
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
            {t("sessions.create.venue.addressLabel")}
          </span>
          <input
            value={value.venue_address}
            onChange={(e) => onChange({ ...value, venue_address: e.target.value })}
            className={`premium-input ${hasIssue("address") ? "ring-2 ring-destructive/60" : ""}`}
            aria-invalid={hasIssue("address") || undefined}
            placeholder={hasIssue("address") ? t("sessions.create.venue.addressPlaceholder") : undefined}
          />
          {hasIssue("address") && (
            <p className="mt-1 text-[11px] text-destructive">{t("sessions.create.venue.addressRequired")}</p>
          )}
        </label>
      )}

      <div>
        <span
          className={`mb-1 block text-[10px] font-bold uppercase tracking-[0.22em] ${hasIssue("venue_type") ? "text-destructive" : "text-mist"}`}
        >
          {t("sessions.create.venue.environment")}{" "}
          {hasIssue("venue_type") && <span className="ml-1 normal-case">{t("sessions.create.venue.pickOne")}</span>}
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
                  {opt === "indoor" ? t("sessions.create.venue.indoor") : t("sessions.create.venue.outdoor")}
                </p>
                <p className="mt-0.5 text-xs leading-snug">
                  {opt === "indoor" ? t("sessions.create.venue.indoorHint") : t("sessions.create.venue.outdoorHint")}
                </p>
              </button>
            );
          })}
        </div>
        <p className="mt-2 text-[11px] leading-snug text-mist">
          {value.venue_type === "indoor"
            ? t("sessions.create.venue.indoorNote")
            : t("sessions.create.venue.outdoorNote")}
        </p>
      </div>
    </div>
  );
}
