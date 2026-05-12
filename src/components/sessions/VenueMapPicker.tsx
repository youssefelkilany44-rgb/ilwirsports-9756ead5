import { useEffect, useMemo, useRef, useState } from "react";
import type * as LeafletNS from "leaflet";
import { AnimatePresence, motion } from "framer-motion";
import { Compass, Loader2, MapPin, Navigation, Search, SearchX } from "lucide-react";
import { track } from "@/lib/analytics";
import { attachResizeListeners, createInvalidator, installModalLock } from "@/lib/leaflet-resize";

type Suggestion = {
  id: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  distanceKm: number | null;
};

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
  const inputRef = useRef<HTMLInputElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const [userLoc, setUserLoc] = useState<{ lat: number; lng: number } | null>(null);

  // Map init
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
        track("venue_map_pin_drop", { lat, lng });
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

  // Keep the picker map sized correctly when a parent sheet animates open,
  // a tab switches, or the device rotates.
  useEffect(() => {
    if (typeof window === "undefined" || !ref.current) return;
    const invalidate = () => {
      try { mapRef.current?.invalidateSize(false); } catch { /* not ready */ }
    };
    const ro = typeof ResizeObserver !== "undefined"
      ? new ResizeObserver(() => invalidate())
      : null;
    ro?.observe(ref.current);
    const onVis = () => { if (!document.hidden) invalidate(); };
    window.addEventListener("resize", invalidate);
    window.addEventListener("orientationchange", invalidate);
    document.addEventListener("visibilitychange", onVis);
    const kick = window.setTimeout(invalidate, 0);
    return () => {
      window.clearTimeout(kick);
      ro?.disconnect();
      window.removeEventListener("resize", invalidate);
      window.removeEventListener("orientationchange", invalidate);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  // Try to capture user location once for distance hints (silently fails)
  useEffect(() => {
    if (typeof navigator === "undefined" || !navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (p) => setUserLoc({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => {},
      { maximumAge: 60_000, timeout: 5_000 },
    );
  }, []);

  // Debounce the query
  useEffect(() => {
    const t = setTimeout(() => setDebounced(query.trim()), 180);
    return () => clearTimeout(t);
  }, [query]);

  // Fetch suggestions whenever the debounced query changes (≥1 char)
  useEffect(() => {
    if (debounced.length === 0) {
      setSuggestions([]);
      setLoading(false);
      return;
    }
    const ctrl = new AbortController();
    setLoading(true);
    const startedAt = performance.now();
    const center = mapRef.current?.getCenter();
    const viewbox = center
      ? `${center.lng - 1},${center.lat + 1},${center.lng + 1},${center.lat - 1}`
      : "";
    const url =
      `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=6` +
      `&q=${encodeURIComponent(debounced)}` +
      (viewbox ? `&viewbox=${viewbox}&bounded=0` : "");

    fetch(url, { signal: ctrl.signal, headers: { "Accept-Language": "en" } })
      .then((r) => r.json())
      .then((data: Array<Record<string, unknown>>) => {
        const origin = userLoc ?? (center ? { lat: center.lat, lng: center.lng } : null);
        const mapped: Suggestion[] = (data ?? []).map((d, i) => {
          const lat = parseFloat(String(d.lat));
          const lng = parseFloat(String(d.lon));
          const display = String(d.display_name ?? "");
          const [first, ...rest] = display.split(", ");
          return {
            id: String(d.place_id ?? `${lat},${lng},${i}`),
            name: first || display,
            address: rest.join(", ") || display,
            lat,
            lng,
            distanceKm: origin ? haversineKm(origin.lat, origin.lng, lat, lng) : null,
          };
        });
        setSuggestions(mapped);
        setHighlight(0);
        track("venue_search_query", {
          query: debounced,
          query_length: debounced.length,
          results_count: mapped.length,
          duration_ms: Math.round(performance.now() - startedAt),
          has_user_location: !!userLoc,
        });
      })
      .catch((e) => {
        if (e?.name !== "AbortError") {
          setSuggestions([]);
          track("venue_search_error", {
            query: debounced,
            message: String(e?.message ?? e),
          });
        }
      })
      .finally(() => setLoading(false));

    return () => ctrl.abort();
  }, [debounced, userLoc]);

  // Close dropdown on outside click
  useEffect(() => {
    function onDoc(e: MouseEvent) {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  function placeMarker(lat: number, lng: number) {
    const map = mapRef.current;
    const L = LRef.current;
    if (!map || !L) return;
    if (markerRef.current) markerRef.current.setLatLng([lat, lng]);
    else markerRef.current = L.marker([lat, lng]).addTo(map);
    map.panTo([lat, lng]);
  }

  function pick(s: Suggestion, method: "click" | "keyboard" = "click") {
    placeMarker(s.lat, s.lng);
    mapRef.current?.setView([s.lat, s.lng], 15);
    onChange({ lat: s.lat, lng: s.lng, address: `${s.name}, ${s.address}` });
    track("venue_suggestion_click", {
      query: debounced,
      method,
      index: suggestions.findIndex((x) => x.id === s.id),
      results_count: suggestions.length,
      distance_km: s.distanceKm,
      place_id: s.id,
    });
    setQuery(s.name);
    setOpen(false);
    inputRef.current?.blur();
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (!open || suggestions.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlight((h) => (h + 1) % suggestions.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlight((h) => (h - 1 + suggestions.length) % suggestions.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      const s = suggestions[highlight];
      if (s) pick(s, "keyboard");
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  }

  const hasQuery = query.trim().length > 0;
  const showEmpty = !loading && hasQuery && suggestions.length === 0 && debounced.length > 0;

  useEffect(() => {
    if (showEmpty) track("venue_empty_state_shown", { query: debounced });
  }, [showEmpty, debounced]);

  const showDropdown = useMemo(
    () => open && hasQuery && (loading || suggestions.length > 0 || showEmpty),
    [open, hasQuery, loading, suggestions.length, showEmpty],
  );

  const listboxId = "venue-suggestions-listbox";
  const activeOptionId =
    showDropdown && suggestions[highlight] ? `venue-opt-${suggestions[highlight].id}` : undefined;

  function useMyLocation() {
    if (typeof navigator === "undefined" || !navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition((p) => {
      const lat = p.coords.latitude;
      const lng = p.coords.longitude;
      placeMarker(lat, lng);
      mapRef.current?.setView([lat, lng], 15);
      setUserLoc({ lat, lng });
      reverseGeocode(lat, lng).then((addr) => onChange({ lat, lng, address: addr }));
    });
  }

  return (
    <div className="space-y-3">
      <div ref={wrapRef} className="relative z-[600]">
        <div
          className={
            "flex items-center gap-2 rounded-full border border-border bg-card px-4 py-2.5 transition " +
            (open ? "border-emerald-core/60 shadow-emerald-soft" : "")
          }
        >
          <Search className="h-4 w-4 shrink-0 text-mist" aria-hidden="true" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
            onKeyDown={onKeyDown}
            placeholder="Search venue or address…"
            autoComplete="off"
            role="combobox"
            aria-expanded={showDropdown}
            aria-controls={listboxId}
            aria-autocomplete="list"
            aria-activedescendant={activeOptionId}
            aria-label="Search venue or address"
            className="w-full bg-transparent text-sm text-pearl placeholder:text-mist focus:outline-none"
          />
          {loading ? (
            <Loader2
              className="h-4 w-4 shrink-0 animate-spin text-emerald-glow"
              aria-hidden="true"
            />
          ) : null}
        </div>

        <div aria-live="polite" className="sr-only">
          {loading
            ? "Searching venues"
            : showEmpty
              ? "No venues found"
              : suggestions.length > 0
                ? `${suggestions.length} venue suggestion${suggestions.length === 1 ? "" : "s"} available`
                : ""}
        </div>

        <AnimatePresence>
          {showDropdown && (
            <motion.div
              initial={{ opacity: 0, y: -6, scale: 0.985 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -4, scale: 0.99 }}
              transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
              className="absolute inset-x-0 top-[calc(100%+6px)] z-[600] overflow-hidden rounded-2xl border border-emerald-core/20 bg-card/95 shadow-emerald-soft backdrop-blur-xl"
            >
              {loading && suggestions.length === 0 ? (
                <div className="flex items-center gap-2 px-4 py-3 text-[12px] text-mist">
                  <Loader2
                    className="h-3.5 w-3.5 animate-spin text-emerald-glow"
                    aria-hidden="true"
                  />
                  Searching nearby venues…
                </div>
              ) : showEmpty ? (
                <div className="px-4 py-5 text-center">
                  <div className="mx-auto mb-2 grid h-10 w-10 place-items-center rounded-2xl border border-emerald-core/20 bg-emerald-core/10 text-emerald-glow">
                    <SearchX className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <p className="text-[13px] font-semibold text-pearl">No venues found</p>
                  <p className="mt-1 text-[11px] text-mist">
                    Try a different name, broaden your search, or drop a pin manually.
                  </p>
                  <div className="mt-3 flex flex-wrap justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        track("venue_empty_state_action", {
                          action: "use_my_location",
                          query: debounced,
                        });
                        useMyLocation();
                      }}
                      className="inline-flex items-center gap-1.5 rounded-full border border-emerald-core/30 bg-emerald-core/10 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-emerald-glow"
                    >
                      <Compass className="h-3 w-3" aria-hidden="true" />
                      Use my location
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        track("venue_empty_state_action", {
                          action: "clear_search",
                          query: debounced,
                        });
                        setQuery("");
                        inputRef.current?.focus();
                      }}
                      className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-mist"
                    >
                      Clear search
                    </button>
                  </div>
                </div>
              ) : (
                <ul
                  id={listboxId}
                  role="listbox"
                  aria-label="Venue suggestions"
                  className="max-h-72 divide-y divide-border/60 overflow-y-auto overscroll-contain"
                >
                  {suggestions.map((s, i) => {
                    const active = i === highlight;
                    return (
                      <motion.li
                        key={s.id}
                        id={`venue-opt-${s.id}`}
                        role="option"
                        aria-selected={active}
                        initial={{ opacity: 0, x: -4 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ delay: i * 0.025, duration: 0.18 }}
                      >
                        <button
                          type="button"
                          onMouseEnter={() => setHighlight(i)}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => pick(s)}
                          aria-label={`${s.name}, ${s.address}${s.distanceKm != null ? `, ${formatDistance(s.distanceKm)} away` : ""}`}
                          className={
                            "group flex w-full items-center gap-3 px-4 py-3 text-left transition " +
                            (active
                              ? "bg-gradient-to-r from-emerald-core/15 via-emerald-core/5 to-transparent"
                              : "hover:bg-white/[0.03]")
                          }
                        >
                          <span
                            aria-hidden="true"
                            className={
                              "grid h-9 w-9 shrink-0 place-items-center rounded-xl border transition " +
                              (active
                                ? "border-emerald-core/60 bg-gradient-emerald text-primary-foreground shadow-emerald-soft"
                                : "border-border bg-background/60 text-mist")
                            }
                          >
                            <MapPin className="h-4 w-4" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-[13px] font-semibold text-pearl">
                              {s.name}
                            </p>
                            <p className="truncate text-[11px] text-mist">{s.address}</p>
                          </div>
                          {s.distanceKm != null && (
                            <span
                              aria-hidden="true"
                              className="ml-2 inline-flex shrink-0 items-center gap-1 rounded-full border border-emerald-core/30 bg-emerald-core/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.14em] text-emerald-glow"
                            >
                              <Navigation className="h-3 w-3" />
                              {formatDistance(s.distanceKm)}
                            </span>
                          )}
                        </button>
                      </motion.li>
                    );
                  })}
                </ul>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div
        ref={ref}
        className="relative z-0 h-72 w-full overflow-hidden rounded-3xl border border-border"
      />
      <p className="text-[11px] text-mist">Tap on the map to drop a pin.</p>
    </div>
  );
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

function formatDistance(km: number): string {
  if (km < 1) return `${Math.round(km * 1000)} m`;
  if (km < 10) return `${km.toFixed(1)} km`;
  return `${Math.round(km)} km`;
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
