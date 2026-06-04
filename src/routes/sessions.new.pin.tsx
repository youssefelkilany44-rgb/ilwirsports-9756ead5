import { useEffect, useRef, useState } from "react";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, CheckCircle2, Loader2, MapPin, Navigation, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { VenueMapPicker } from "@/components/sessions/VenueMapPicker";
import { addHostVenueFn } from "@/lib/venues.functions";
import { useGeoStore } from "@/lib/geo";
import { haversine } from "@/lib/geo";
import { formatDistance, formatDriveTime } from "@/lib/venues-utils";
import { track } from "@/lib/analytics";

/**
 * Dedicated fullscreen Drop-Pin flow.
 *
 * Opened from VenuePickerSheet via `goToPinDrop()`. The picker writes a
 * handoff object to `sessionStorage.ilwir.pinReturnTo`; on Confirm we
 * create the venue, stash the result under `ilwir.pendingPinVenue`, and
 * navigate back. `SportVenuePicker` re-applies it on mount.
 *
 * Why a separate route (not an in-sheet overlay):
 * - Real browser/mobile back works naturally
 * - No nested modal-in-modal stacking
 * - Full viewport = real maps-app feel
 */
export const Route = createFileRoute("/sessions/new/pin")({
  component: DropPinPage,
});

type Handoff = {
  path: string;
  sportId: string | null;
  sportSlug: string | null;
  name: string;
};

const MAP_FAILURE_TOAST_ID = "venue-pin-map-failure";
const MAP_RETRY_TOAST_ID = "venue-pin-map-retry";

type MapReinitCycle = {
  retryKey: number;
  startedAt: number;
  triggeredBy: "initial" | "retry";
  hadFailure: boolean;
  ended: boolean;
  failureReported: boolean;
};

function readHandoff(): Handoff | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem("ilwir.pinReturnTo");
    return raw ? (JSON.parse(raw) as Handoff) : null;
  } catch {
    return null;
  }
}

function DropPinPage() {
  const router = useRouter();
  const addHost = useServerFn(addHostVenueFn);
  const userLat = useGeoStore((s) => s.lat);
  const userLng = useGeoStore((s) => s.lng);

  const [handoff, setHandoff] = useState<Handoff | null>(null);
  const [name, setName] = useState("");
  const [pin, setPin] = useState<{
    lat: number | null;
    lng: number | null;
    address: string | null;
  }>({ lat: null, lng: null, address: null });
  const [saving, setSaving] = useState(false);
  const [mapRetryKey, setMapRetryKey] = useState(0);
  const [mapFailed, setMapFailed] = useState(false);
  const [mapReady, setMapReady] = useState(false);
  const [mapFailureMessage, setMapFailureMessage] = useState<string | null>(null);
  const retryButtonRef = useRef<HTMLButtonElement | null>(null);
  const reinitCycleRef = useRef<MapReinitCycle | null>(null);

  useEffect(() => {
    const h = readHandoff();
    setHandoff(h);
    setName(h?.name ?? "");
    track("venues.pin_route_opened", { sport_id: h?.sportId ?? null });
  }, []);

  function finishReinitCycle(success: boolean, error?: unknown) {
    const cycle = reinitCycleRef.current;
    if (!cycle || cycle.ended) return;
    cycle.ended = true;
    const endedAt = Date.now();
    track("venues.pin_route_leaflet_reinit_finished", {
      route: "/sessions/new/pin",
      retry_key: cycle.retryKey,
      triggered_by: cycle.triggeredBy,
      started_at: cycle.startedAt,
      ended_at: endedAt,
      duration_ms: endedAt - cycle.startedAt,
      success,
      mounted_after_retry: cycle.triggeredBy === "retry" && success,
      had_failure: cycle.hadFailure,
      current_url: window.location.href,
      error_message: error instanceof Error ? error.message : error ? String(error) : null,
      stack_trace: error instanceof Error ? error.stack ?? null : null,
    });
  }

  function markMapFailure(error: unknown, phase: "timeout" | "init_error") {
    const cycle = reinitCycleRef.current;
    if (cycle?.failureReported) return;
    if (cycle) cycle.hadFailure = true;
    if (cycle) cycle.failureReported = true;
    finishReinitCycle(false, error);
    const message = "The map did not finish loading. Retry to open it again.";
    setMapFailed(true);
    setMapReady(false);
    setMapFailureMessage(message);
    toast.error(message, {
      id: MAP_FAILURE_TOAST_ID,
      duration: Infinity,
      action: { label: "Retry map", onClick: retryMap },
    });
    track("venues.pin_route_map_failed", {
      route: "/sessions/new/pin",
      retry_key: mapRetryKey,
      phase,
      duration_ms: cycle ? Date.now() - cycle.startedAt : null,
      current_url: window.location.href,
      error_message: error instanceof Error ? error.message : String(error),
      stack_trace: error instanceof Error ? error.stack ?? null : null,
    });
  }

  useEffect(() => {
    const startedAt = Date.now();
    const triggeredBy = mapRetryKey > 0 ? "retry" : "initial";
    reinitCycleRef.current = {
      retryKey: mapRetryKey,
      startedAt,
      triggeredBy,
      hadFailure: mapFailed,
      ended: false,
      failureReported: false,
    };
    setMapReady(false);
    setMapFailed(false);
    setMapFailureMessage(null);
    track("venues.pin_route_leaflet_reinit_started", {
      route: "/sessions/new/pin",
      retry_key: mapRetryKey,
      triggered_by: triggeredBy,
      started_at: startedAt,
      previous_failure: mapFailed,
      current_url: window.location.href,
    });
    const timer = window.setTimeout(() => {
      if (!document.querySelector(".leaflet-container")) {
        markMapFailure(new Error("Leaflet container did not mount before watchdog timeout"), "timeout");
      }
    }, 3500);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapRetryKey]);

  useEffect(() => {
    if (!mapFailed) return;
    const id = window.setTimeout(() => retryButtonRef.current?.focus(), 0);
    return () => window.clearTimeout(id);
  }, [mapFailed]);

  function retryMap() {
    toast.dismiss(MAP_FAILURE_TOAST_ID);
    setMapFailed(false);
    setMapReady(false);
    setMapFailureMessage(null);
    toast.message("Retrying map…", { id: MAP_RETRY_TOAST_ID, duration: 1200 });
    setMapRetryKey((k) => k + 1);
  }

  const distanceKm =
    userLat != null && userLng != null && pin.lat != null && pin.lng != null
      ? haversine(userLat, userLng, pin.lat, pin.lng)
      : null;

  function goBack() {
    if (handoff?.path) {
      router.navigate({ to: handoff.path as any });
    } else {
      router.history.back();
    }
  }

  async function confirm() {
    if (!handoff?.sportId) {
      toast.error("Sport context lost — re-open from the venue picker");
      return;
    }
    if (name.trim().length < 2) {
      toast.error("Venue name is too short");
      return;
    }
    if (pin.lat == null || pin.lng == null) {
      toast.error("Drop a pin on the map first");
      return;
    }
    setSaving(true);
    try {
      const res = await addHost({
        data: {
          name: name.trim(),
          address: pin.address ?? null,
          city: null,
          lat: pin.lat,
          lng: pin.lng,
          maps_link: `https://www.google.com/maps/search/?api=1&query=${pin.lat},${pin.lng}`,
          sportId: handoff.sportId,
        },
      });
      const venue = res.venue as any;
      try {
        sessionStorage.setItem(
          "ilwir.pendingPinVenue",
          JSON.stringify({
            id: venue.id,
            name: venue.name,
            address: venue.address ?? null,
            city: venue.city ?? null,
            lat: pin.lat,
            lng: pin.lng,
            sport_slugs: handoff.sportSlug ? [handoff.sportSlug] : venue.sport_slugs ?? [],
          }),
        );
        sessionStorage.removeItem("ilwir.pinReturnTo");
      } catch {}
      track("venues.pin_route_confirmed", {
        sport_id: handoff.sportId,
        has_address: !!pin.address,
        distance_km: distanceKm,
      });
      toast.success("Venue saved");
      goBack();
    } catch (e: any) {
      toast.error(e?.message || "Could not save venue");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[hsl(var(--background))]">
      {/* Top bar */}
      <header className="relative px-4 pt-[max(env(safe-area-inset-top),12px)] pb-3 bg-gradient-to-b from-black/70 to-transparent">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={goBack}
            className="h-10 w-10 grid place-items-center rounded-full bg-black/50 backdrop-blur-md border border-white/10 hover:bg-black/70"
            aria-label="Back to venue picker"
            data-testid="venue-pin-back"
          >
            <ArrowLeft className="h-5 w-5" aria-hidden="true" />
          </button>
          <div className="flex-1 min-w-0">
            <h1 className="text-sm font-semibold text-foreground flex items-center gap-1.5">
              <MapPin className="h-4 w-4 text-emerald-core" />
              Drop a pin
            </h1>
            <p className="text-[11px] text-muted-foreground truncate">
              {pin.address ?? "Tap the map to mark your venue"}
            </p>
          </div>
          {distanceKm != null && (
            <div className="text-right">
              <div className="text-[11px] text-emerald-glow flex items-center gap-1">
                <Navigation className="h-3 w-3" />
                {formatDistance(distanceKm)}
              </div>
              <div className="text-[10px] text-muted-foreground">
                {formatDriveTime(distanceKm)}
              </div>
            </div>
          )}
        </div>
      </header>

      {/* Map */}
      <div className="flex-1 min-h-0 relative">
        {!mapReady && !mapFailed && (
          <div className="absolute inset-0 z-[5] grid place-items-center bg-background/80" data-testid="venue-pin-map-loading">
            <div className="flex items-center gap-2 rounded-full border border-border bg-card px-4 py-2 text-xs text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin text-emerald-core" aria-hidden="true" />
              Loading map…
            </div>
          </div>
        )}
        <VenueMapPicker
          key={mapRetryKey}
          retryKey={mapRetryKey}
          className="relative h-full w-full overflow-hidden"
          mapClassName="absolute inset-0 z-0 h-full w-full"
          hintClassName="sr-only"
          value={{ lat: pin.lat, lng: pin.lng, address: pin.address }}
          onChange={(v) =>
            setPin({ lat: v.lat, lng: v.lng, address: v.address ?? null })
          }
          onReady={() => {
            finishReinitCycle(true);
            toast.dismiss(MAP_FAILURE_TOAST_ID);
            toast.dismiss(MAP_RETRY_TOAST_ID);
            setMapReady(true);
            setMapFailed(false);
            setMapFailureMessage(null);
          }}
          onInitError={(error) => {
            markMapFailure(error, "init_error");
          }}
        />
        {mapFailed && (
          <div
            className="absolute inset-0 z-[10] grid place-items-center bg-background/90 px-6"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="venue-pin-map-fallback-title"
            aria-describedby="venue-pin-map-fallback-desc"
            data-testid="venue-pin-map-fallback"
          >
            <div className="max-w-sm rounded-2xl border border-border bg-card p-5 text-center shadow-emerald-soft">
              <MapPin className="mx-auto h-8 w-8 text-emerald-core" aria-hidden="true" />
              <p id="venue-pin-map-fallback-title" className="mt-3 text-sm font-semibold text-foreground">Map did not load</p>
              <p id="venue-pin-map-fallback-desc" className="mt-1 text-xs text-muted-foreground" aria-live="assertive">
                {mapFailureMessage ?? "Retry the fullscreen map. Your session draft is still safe."}
              </p>
              <button
                ref={retryButtonRef}
                type="button"
                onClick={retryMap}
                className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-full bg-emerald-core px-4 py-2 text-xs font-semibold text-black outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                data-testid="venue-pin-map-retry"
                aria-label="Retry loading fullscreen map"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Retry map
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Bottom sticky CTA */}
      <div className="px-4 pt-3 pb-[max(env(safe-area-inset-bottom),16px)] bg-gradient-to-t from-black/80 via-black/60 to-transparent space-y-3 border-t border-white/5">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Venue name (e.g. The corner court)"
          className="w-full h-11 rounded-xl bg-white/[0.04] border border-white/10 px-4 text-sm text-foreground placeholder:text-muted-foreground outline-none focus:border-emerald-core/60"
        />
        <button
          type="button"
          disabled={
            saving ||
            pin.lat == null ||
            pin.lng == null ||
            name.trim().length < 2
          }
          onClick={confirm}
          data-testid="venue-pin-confirm"
          aria-label={pin.lat == null ? "Tap the map to drop a pin" : "Confirm venue"}
          aria-busy={saving || undefined}
          className="w-full h-12 rounded-xl bg-emerald-core text-black text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed hover:bg-emerald-core/90 transition"
        >
          {saving ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
          )}
          {pin.lat == null ? "Tap the map to drop a pin" : "Confirm venue"}
        </button>
      </div>
    </div>
  );
}
