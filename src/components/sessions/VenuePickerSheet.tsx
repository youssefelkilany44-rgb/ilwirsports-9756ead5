import { useI18n } from "@/lib/i18n";
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { announce, auditFocusTrap, validateOverlayZ } from "@/lib/overlay-audit";
import { useRouter } from "@tanstack/react-router";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { motion, AnimatePresence } from "framer-motion";
import {
  CheckCircle2,
  Crown,
  ExternalLink,
  Flame,
  Globe,
  Heart,
  Loader2,
  Lock,
  MapPin,
  Pin,
  Plus,
  Search,
  Star,
  Trophy,
  Upload,
  Wand2,
  X,
} from "lucide-react";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";
import { Sheet, SheetContent, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { VisuallyHidden } from "@radix-ui/react-visually-hidden";
import { Shimmer } from "@/components/ui/Shimmer";
import { cn } from "@/lib/utils";
import { useMotionPreference } from "@/hooks/use-motion-preference";
import {
  searchVenuesFn,
  addHostVenueFn,
  searchWebVenuesFn,
  aiSuggestVenuesFn,
  geocodeQueryFn,
  listMyVenuesFn,
  listFavoriteVenuesFn,
  toggleFavoriteVenueFn,
  getVenueActivityCountsFn,
  type WebVenueResult,
  type AiVenueSuggestion,
} from "@/lib/venues.functions";
import {
  filterVenuesForSport,
  formatDistance,
  getRecentsForSport,
  loadRecentQueries,
  loadRecentVenues,
  pickProgressiveRadius,
  pushRecentQuery,
  pushRecentVenue,
  clearRecentQueries,
  rankVenues,
  // venueActivityScore removed — bucket logic now lives in venue-picker-buckets.ts
  classifyVenueBadge,
  type RecentVenue,
  type VenueRow,
} from "@/lib/venues-utils";
import { computeVenueBuckets } from "@/lib/venue-picker-buckets";
import { VenueBadgeChip } from "@/components/sessions/VenueBadgeChip";
import { BadgeCheck, Users, Activity } from "lucide-react";
import { sportIconForVenue } from "@/lib/sport-icons";
import { getSportMeta } from "@/lib/allowed-sports";
import { DropPinPanel, type DropPinConfirmed } from "@/components/sessions/DropPinPanel";
// VenueMapPicker intentionally NOT imported here — the picker never
// renders a map. Drop-pin is rendered as an in-sheet fullscreen overlay
// (DropPinPanel) so the user never leaves the venue picker / session
// creation workflow. The /sessions/new/pin route remains as a thin
// backward-compat wrapper around the same component.

import { supabase } from "@/integrations/supabase/client";
import { safeSubscribe, safeRemoveChannel } from "@/integrations/supabase/safe-channel";
import { toast } from "sonner";
import { track } from "@/lib/analytics";
import { buildGeocodeCascadeAttempts } from "@/lib/geocode-cascade";
import { Clock, Map as MapIcon } from "lucide-react";

/** Build a Google Maps link for a coordinate (and optional label). */
function buildMapsLink(lat: number, lng: number, name?: string | null) {
  const q = name ? `${name} @${lat},${lng}` : `${lat},${lng}`;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
}
/** Build an OpenStreetMap link for a coordinate. */
function buildOsmLink(lat: number, lng: number) {
  return `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=18/${lat}/${lng}`;
}

function errorMessage(error: unknown) {
  return (error as any)?.message ? String((error as any).message) : String(error ?? "unknown");
}

function errorStack(error: unknown) {
  return (error as any)?.stack ? String((error as any).stack).slice(0, 4000) : null;
}

function ensureDropPinDiagnosticsRecorder() {
  if (typeof window === "undefined") return;
  const w = window as any;
  if (w.__ilwirDropPinDiagnosticsInstalled) return;
  w.__ilwirDropPinDiagnosticsInstalled = true;
  w.__ilwirDropPinNetworkFailures = w.__ilwirDropPinNetworkFailures ?? [];
  const push = (entry: Record<string, unknown>) => {
    const arr = w.__ilwirDropPinNetworkFailures as Array<Record<string, unknown>>;
    arr.push({ ...entry, at: Date.now(), current_url: window.location.href });
    if (arr.length > 24) arr.splice(0, arr.length - 24);
  };
  const originalFetch = window.fetch.bind(window);
  window.fetch = async (...args) => {
    try {
      const response = await originalFetch(...args);
      if (!response.ok)
        push({
          type: "fetch",
          url: String(args[0]),
          status: response.status,
          status_text: response.statusText,
        });
      return response;
    } catch (error) {
      push({
        type: "fetch",
        url: String(args[0]),
        error_message: errorMessage(error),
        stack_trace: errorStack(error),
      });
      throw error;
    }
  };
  window.addEventListener(
    "error",
    (event) => {
      const target = event.target as HTMLElement | null;
      const url =
        target && (target as any).src
          ? String((target as any).src)
          : target && (target as any).href
            ? String((target as any).href)
            : null;
      if (url)
        push({
          type: "resource",
          url,
          tag: target?.tagName ?? null,
          error_message: event.message || "resource failed",
        });
    },
    true,
  );
}

function collectDropPinNetworkFailures() {
  if (typeof window === "undefined") return [];
  const stored = Array.isArray((window as any).__ilwirDropPinNetworkFailures)
    ? [...(window as any).__ilwirDropPinNetworkFailures]
    : [];
  const resourceFailures = (() => {
    try {
      return performance
        .getEntriesByType("resource")
        .map((entry) => entry as PerformanceResourceTiming & { responseStatus?: number })
        .filter((entry) => typeof entry.responseStatus === "number" && entry.responseStatus >= 400)
        .slice(-12)
        .map((entry) => ({
          type: entry.initiatorType || "resource",
          url: entry.name,
          status: entry.responseStatus,
          duration_ms: Math.round(entry.duration),
        }));
    } catch {
      return [];
    }
  })();
  return [...stored, ...resourceFailures].slice(-20);
}

/** Server already pre-computes distance — alias for readability. */
type WebVenueResultWithDistance = WebVenueResult;

export type SelectedVenue = {
  id: string | null; // null when manually entered without server insert
  name: string;
  address: string | null;
  city: string | null;
  lat: number;
  lng: number;
  sport_slugs: string[];
};

export function VenuePickerSheet({
  open,
  onOpenChange,
  sportId,
  sportSlug,
  sportLabel,
  geo,
  country,
  city,
  selectedId,
  onSelect,
  openDropPinRequest = 0,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  sportId: string | null;
  sportSlug: string | null;
  sportLabel: string | null;
  geo: { lat: number; lng: number } | null;
  country?: string | null;
  city?: string | null;
  selectedId: string | null;
  onSelect: (v: SelectedVenue) => void;
  /** Increment to open directly at the existing drop-pin map. */
  openDropPinRequest?: number;
}) {
  const { t: tx } = useI18n();
  const motionMode = useMotionPreference();
  const reduced = motionMode.reduced;
  const [q, setQ] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [recents, setRecents] = useState<RecentVenue[]>([]);
  const [recentQueries, setRecentQueries] = useState<string[]>([]);
  const [showManual, setShowManual] = useState(false);
  const [pinMode, setPinMode] = useState(false);
  type DiscoveryCategory = "all" | "featured" | "trending" | "popular" | "community" | "host";
  const CATEGORY_STORAGE_KEY = "ilwir:venue-picker:category";
  const [category, setCategoryRaw] = useState<DiscoveryCategory>(() => {
    if (typeof window === "undefined") return "all";
    const VALID = ["all", "featured", "trending", "popular", "community", "host"];
    // Deep link wins over localStorage so shared URLs always land on the right filter.
    try {
      const url = new URL(window.location.href);
      const fromUrl = url.searchParams.get("venue_cat");
      if (fromUrl && VALID.includes(fromUrl)) return fromUrl as DiscoveryCategory;
    } catch {}
    try {
      const saved = window.localStorage.getItem(CATEGORY_STORAGE_KEY);
      if (saved && VALID.includes(saved)) return saved as DiscoveryCategory;
    } catch {}
    return "all";
  });
  const restoreFiredRef = useRef(false);
  const setCategory = (next: DiscoveryCategory, source: "chip" | "empty_fallback" = "chip") => {
    setCategoryRaw((prev) => {
      if (prev !== next) {
        try {
          window.localStorage.setItem(CATEGORY_STORAGE_KEY, next);
        } catch {}
        track("venue_picker_category_change", {
          from: prev,
          to: next,
          source,
          sport_id: sportId ?? null,
        });
        if (source === "empty_fallback") {
          track("venue_picker_show_all_from_empty", { from: prev, sport_id: sportId ?? null });
        }
      }
      return next;
    });
  };
  const inputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();
  void router; // retained for other call sites; no longer used for drop-pin

  // Drop-pin is now an in-sheet fullscreen overlay. State lives here so the
  // entire picker (sport, query, country, GPS, prior selection) is preserved
  // automatically while the overlay is open.
  const [dropPinOpen, setDropPinOpen] = useState(false);
  const [dropPinPrefill, setDropPinPrefill] = useState("");
  const [dropPinAnnouncement, setDropPinAnnouncement] = useState("");
  const dropPinTriggerRef = useRef<HTMLElement | null>(null);
  const dropPinPanelRef = useRef<HTMLDivElement | null>(null);
  const dropPinScrollState = useRef<{ el: HTMLElement; top: number } | null>(null);
  const dropPinOpenedAtRef = useRef<number | null>(null);
  const seenDropPinRequest = useRef(openDropPinRequest);

  /** Walk up the DOM to find the nearest scrollable ancestor. */
  function findScrollParent(node: HTMLElement | null): HTMLElement | null {
    let el: HTMLElement | null = node?.parentElement ?? null;
    while (el) {
      const s = getComputedStyle(el);
      if (/(auto|scroll|overlay)/.test(s.overflowY) && el.scrollHeight > el.clientHeight) return el;
      el = el.parentElement;
    }
    return null;
  }

  /** Open the Drop-Pin inline panel. Preserves scroll position of the sheet. */
  function goToPinDrop(prefillName: string) {
    if (typeof document !== "undefined") {
      dropPinTriggerRef.current = (document.activeElement as HTMLElement) ?? null;
      const scrollEl = findScrollParent(dropPinTriggerRef.current);
      if (scrollEl) dropPinScrollState.current = { el: scrollEl, top: scrollEl.scrollTop };
    }
    setDropPinPrefill(prefillName);
    setDropPinOpen(true);
    setDropPinAnnouncement(tx("sessions.venuePicker.dropPin.announceOpen"));
    const openedAt = Date.now();
    dropPinOpenedAtRef.current = openedAt;
    track("venues.drop_pin_opened", {
      sport_id: sportId ?? null,
      has_prefill: !!prefillName,
      mode: "inline",
      opened_at: openedAt,
    });
    window.setTimeout(() => {
      try {
        dropPinPanelRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      } catch {}
    }, 320);
  }

  useEffect(() => {
    if (!open || openDropPinRequest <= seenDropPinRequest.current) return;
    seenDropPinRequest.current = openDropPinRequest;
    goToPinDrop("");
  }, [open, openDropPinRequest, goToPinDrop]);

  function closeDropPin(reason: "user" | "esc" | "confirmed" = "user") {
    setDropPinOpen(false);
    setDropPinAnnouncement(tx("sessions.venuePicker.dropPin.announceClosed"));
    const closedAt = Date.now();
    const openedAt = dropPinOpenedAtRef.current;
    const durationMs = openedAt ? closedAt - openedAt : null;
    dropPinOpenedAtRef.current = null;
    track("venues.drop_pin_closed", {
      sport_id: sportId ?? null,
      reason,
      closed_at: closedAt,
      duration_ms: durationMs,
    });
    window.setTimeout(() => {
      try {
        const saved = dropPinScrollState.current;
        if (saved) saved.el.scrollTo({ top: saved.top, behavior: "smooth" });
        dropPinTriggerRef.current?.focus();
      } catch {}
    }, 0);
  }

  // Esc closes the inline panel even when focus is outside the embedded overlay.
  useEffect(() => {
    if (!dropPinOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closeDropPin("esc");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dropPinOpen]);

  function handleDropPinConfirmed(v: DropPinConfirmed) {
    closeDropPin("confirmed");
    commit({
      id: v.id,
      name: v.name,
      address: v.address,
      city: v.city,
      lat: v.lat,
      lng: v.lng,
      sport_slugs: v.sport_slugs,
    });
  }

  const gpsHeaderFiredRef = useRef(false);
  useEffect(() => {
    if (open) {
      setRecents(loadRecentVenues());
      setRecentQueries(loadRecentQueries());
      if (!gpsHeaderFiredRef.current) {
        gpsHeaderFiredRef.current = true;
        track("venue_picker_gps_header_shown", {
          gps_state: geo ? "ready" : "missing",
          has_city: !!city,
          has_country: !!country,
          sport_id: sportId ?? null,
        });
      }
      if (!restoreFiredRef.current && category !== "all") {
        restoreFiredRef.current = true;
        let source: "deep_link" | "local_storage" = "local_storage";
        try {
          const url = new URL(window.location.href);
          if (url.searchParams.get("venue_cat") === category) source = "deep_link";
        } catch {}
        track("venue_picker_category_restored", {
          category,
          source,
          sport_id: sportId ?? null,
        });
      }
    } else {
      gpsHeaderFiredRef.current = false;
    }
  }, [open, category, sportId, geo, city, country]);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQ(q), 180);
    return () => clearTimeout(t);
  }, [q]);

  // Reset query when sport changes so list refreshes meaningfully.
  useEffect(() => {
    setQ("");
    setDebouncedQ("");
  }, [sportId]);

  useEffect(() => {
    if (open) {
      const t = setTimeout(() => inputRef.current?.focus(), 250);
      return () => clearTimeout(t);
    }
    setWebSaveError(null);
    setWebSaving(false);
    webSavingRef.current = false;
    setEditingWeb(null);
  }, [open]);

  const search = useServerFn(searchVenuesFn);
  const addHost = useServerFn(addHostVenueFn);
  const searchWeb = useServerFn(searchWebVenuesFn);
  const listMyVenues = useServerFn(listMyVenuesFn);
  const listFavoriteVenues = useServerFn(listFavoriteVenuesFn);
  const toggleFavorite = useServerFn(toggleFavoriteVenueFn);
  const [webSaving, setWebSaving] = useState(false);
  const webSavingRef = useRef(false);
  const [webSaveError, setWebSaveError] = useState<unknown | null>(null);
  const [editingWeb, setEditingWeb] = useState<WebVenueResultWithDistance | null>(null);
  const webSelectedAtRef = useRef<number | null>(null);
  const [favIds, setFavIds] = useState<Set<string>>(new Set());

  const { data: myVenuesData } = useQuery({
    queryKey: ["venues-mine"],
    queryFn: () => listMyVenues({ data: undefined as any }),
    enabled: open,
    staleTime: 60 * 1000,
  });
  const { data: favVenuesData, refetch: refetchFavs } = useQuery({
    queryKey: ["venues-favs"],
    queryFn: () => listFavoriteVenues({ data: undefined as any }),
    enabled: open,
    staleTime: 60 * 1000,
  });
  useEffect(() => {
    const ids = new Set<string>((favVenuesData?.venues ?? []).map((v) => v.id));
    setFavIds(ids);
  }, [favVenuesData]);

  async function handleToggleFavorite(v: VenueRow, e: React.MouseEvent) {
    e.stopPropagation();
    const isFav = favIds.has(v.id);
    // optimistic
    setFavIds((prev) => {
      const next = new Set(prev);
      if (isFav) next.delete(v.id);
      else next.add(v.id);
      return next;
    });
    try {
      await toggleFavorite({ data: { venueId: v.id, favorite: !isFav } });
      refetchFavs();
      track("venues.favorite_toggle", { venue_id: v.id, favorite: !isFav });
    } catch (err: any) {
      // rollback
      setFavIds((prev) => {
        const next = new Set(prev);
        if (isFav) next.add(v.id);
        else next.delete(v.id);
        return next;
      });
      toast.error(err?.message || tx("sessions.venuePicker.toast.favouriteFailed"));
    }
  }
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: [
      "venues",
      sportId,
      debouncedQ,
      geo?.lat ?? null,
      geo?.lng ?? null,
      country ?? null,
      city ?? null,
    ],
    queryFn: () =>
      search({
        data: {
          sportId: sportId ?? null,
          q: debouncedQ,
          lat: geo?.lat ?? null,
          lng: geo?.lng ?? null,
          country: country ?? null,
          city: city ?? null,
          limit: 40,
        },
      }),
    enabled: open,
    staleTime: 30 * 1000,
    retry: 0,
  });
  // Emit one error analytics event per (sport × query × category) transition
  // so dashboards can attribute Retry funnel drop-off cleanly.
  const lastErrorKeyRef = useRef<string | null>(null);
  useEffect(() => {
    if (!error) {
      lastErrorKeyRef.current = null;
      return;
    }
    const k = `${sportId ?? "_"}|${debouncedQ}|${category}`;
    if (lastErrorKeyRef.current === k) return;
    lastErrorKeyRef.current = k;
    track("venue_picker_bucket_error", {
      category,
      sport_id: sportId ?? null,
      message: (error as Error)?.message ?? "unknown",
    });
  }, [error, sportId, debouncedQ, category]);

  const rawVenues: VenueRow[] = data?.venues ?? [];

  // Hydrate real activity (sessions + bookings) for the venues we just fetched
  // so ranking + featured bucketing reflect actual usage, not a static
  // popularity_score. We re-issue when the venue id set or sport changes.
  const venueIdsKey = useMemo(
    () =>
      rawVenues
        .map((v) => v.id)
        .sort()
        .join(","),
    [rawVenues],
  );
  const getActivityCounts = useServerFn(getVenueActivityCountsFn);
  const { data: activityData } = useQuery({
    queryKey: ["venues-activity", venueIdsKey, sportId],
    queryFn: () =>
      getActivityCounts({
        data: { venueIds: rawVenues.map((v) => v.id), sportId: sportId ?? null },
      }),
    enabled: open && rawVenues.length > 0,
    staleTime: 60 * 1000,
  });
  const activityById = useMemo(() => {
    const m = new Map<
      string,
      {
        session_count: number;
        booking_count: number;
        attendance_count: number;
        favorite_count: number;
        recent_session_count: number;
        repeat_host_count: number;
      }
    >();
    for (const c of activityData?.counts ?? []) {
      m.set(c.venue_id, {
        session_count: c.session_count,
        booking_count: c.booking_count,
        attendance_count: c.attendance_count,
        favorite_count: c.favorite_count,
        recent_session_count: c.recent_session_count,
        repeat_host_count: c.repeat_host_count,
      });
    }
    return m;
  }, [activityData]);
  const venues: VenueRow[] = useMemo(
    () =>
      rawVenues.map((v) => {
        const a = activityById.get(v.id);
        return a ? { ...v, ...a } : v;
      }),
    [rawVenues, activityById],
  );

  // filter to return any venues at all, surface it for funnel analysis.
  const lastFallbackKey = useRef<string | null>(null);
  useEffect(() => {
    const meta = (data as any)?.meta;
    if (!meta?.regionFallback) return;
    const key = `${meta.requestedCountry ?? ""}::${meta.sportId ?? ""}::${debouncedQ}`;
    if (lastFallbackKey.current === key) return;
    lastFallbackKey.current = key;
    track("venues.region_fallback", {
      country: meta.requestedCountry,
      city: meta.requestedCity,
      sport_id: meta.sportId,
      query: debouncedQ || null,
      primary_count: meta.primaryCount,
      fallback_count: meta.fallbackCount,
    });
  }, [data, debouncedQ]);
  const recentsForSport = useMemo(
    () => getRecentsForSport(recents, sportSlug).slice(0, 5),
    [recents, sportSlug],
  );

  // Favorites + My Places (filtered by sport when known) — surface only when
  // the user is browsing, not actively typing a query.
  const idleMode = debouncedQ.trim().length === 0;
  const favoriteVenues = useMemo(
    () => rankVenues(filterVenuesForSport(favVenuesData?.venues ?? [], sportSlug), geo).slice(0, 6),
    [favVenuesData, sportSlug, geo],
  );
  const myVenues = useMemo(
    () =>
      rankVenues(filterVenuesForSport(myVenuesData?.venues ?? [], sportSlug), geo)
        .filter((v) => !favoriteVenues.find((f) => f.id === v.id))
        .slice(0, 6),
    [myVenuesData, sportSlug, geo, favoriteVenues],
  );
  const personalIds = useMemo(
    () => new Set([...favoriteVenues.map((v) => v.id), ...myVenues.map((v) => v.id)]),
    [favoriteVenues, myVenues],
  );

  // Curated buckets — Nearby (≤25km), Featured (popularity ≥80),
  // Host favourites (community-pinned, source='host'), Popular, then long tail.
  // All sport-aware + geo-aware via rankVenues.
  const rankedAll = useMemo(
    () => rankVenues(filterVenuesForSport(venues, sportSlug), geo),
    [venues, sportSlug, geo],
  );
  const excludedIds = useMemo(
    () => new Set([...recentsForSport.map((r) => r.id), ...personalIds]),
    [recentsForSport, personalIds],
  );
  const buckets = useMemo(
    () =>
      computeVenueBuckets(rankedAll, {
        excludedIds,
        geo: !!geo,
        limit: 4,
        ensureFilled: true,
      }),
    [rankedAll, excludedIds, geo],
  );

  const {
    nearby,
    trending,
    community: communityFavorites,
    featured,
    host: hostFavorites,
    popular,
  } = buckets;
  const usedIds = useMemo(() => {
    const s = new Set<string>();
    for (const v of nearby) s.add(v.id);
    for (const v of trending) s.add(v.id);
    for (const v of communityFavorites) s.add(v.id);
    for (const v of featured) s.add(v.id);
    for (const v of hostFavorites) s.add(v.id);
    for (const v of popular) s.add(v.id);
    return s;
  }, [nearby, trending, communityFavorites, featured, hostFavorites, popular]);
  const all = useMemo(
    () => rankedAll.filter((v) => !excludedIds.has(v.id) && !usedIds.has(v.id)),
    [rankedAll, excludedIds, usedIds],
  );

  // Web (Photon + Nominatim) — fires for any non-trivial query so we feel
  // Google-Maps-instant, not gated on local DB hits. When the user hasn't
  // typed yet, fall back to a sport-aware nearby query so the modal shows
  // immediate results (e.g. "Football field" near you) instead of an empty
  // "Start typing" state.
  const typedQuery = debouncedQ.trim();
  const sportHint = useMemo(() => {
    const meta = getSportMeta(sportLabel);
    const hint = meta?.venueHints?.[0] ?? "venue";
    return sportLabel ? `${sportLabel} ${hint}` : hint;
  }, [sportLabel]);
  const effectiveWebQuery = typedQuery.length >= 2 ? typedQuery : sportHint;
  const isNearbyMode = typedQuery.length < 2;
  const shouldSearchWeb = !!sportId && (typedQuery.length >= 2 || (isNearbyMode && !!geo));
  const { data: webData, isFetching: webLoading } = useQuery({
    queryKey: [
      "venues-web",
      effectiveWebQuery,
      geo?.lat ?? null,
      geo?.lng ?? null,
      country ?? null,
      city ?? null,
    ],
    queryFn: () =>
      searchWeb({
        data: {
          q: effectiveWebQuery,
          lat: geo?.lat ?? null,
          lng: geo?.lng ?? null,
          country: country ?? null,
          city: city ?? null,
          limit: 8,
        },
      }),
    enabled: open && shouldSearchWeb,
    staleTime: 60 * 1000,
  });

  const webResults: WebVenueResultWithDistance[] = useMemo(() => {
    const list = (webData?.results ?? []).filter(
      (w) =>
        !venues.some(
          (v) =>
            v.lat != null &&
            v.lng != null &&
            Math.abs(v.lat - w.lat) < 0.0005 &&
            Math.abs(v.lng - w.lng) < 0.0005,
        ),
    );
    return list;
  }, [webData, venues]);

  // AI fuzzy fallback: only when geocoders + DB returned nothing for a real query.
  const aiSuggest = useServerFn(aiSuggestVenuesFn);
  const geocode = useServerFn(geocodeQueryFn);
  const noResults = !isLoading && !webLoading && venues.length === 0 && webResults.length === 0;
  const shouldAskAi = noResults && debouncedQ.trim().length >= 3 && !!sportId;
  const { data: aiData, isFetching: aiLoading } = useQuery({
    queryKey: ["venues-ai", debouncedQ, sportLabel ?? null, country ?? null, city ?? null],
    queryFn: () =>
      aiSuggest({
        data: {
          q: debouncedQ,
          sportLabel: sportLabel ?? null,
          country: country ?? null,
          city: city ?? null,
        },
      }),
    enabled: open && shouldAskAi,
    staleTime: 5 * 60 * 1000,
  });
  const aiSuggestions: AiVenueSuggestion[] = aiData?.suggestions ?? [];
  const [resolvingAi, setResolvingAi] = useState<string | null>(null);
  const [pinPrefillName, setPinPrefillName] = useState<string>("");
  const [cascadeProgress, setCascadeProgress] = useState<{ step: number; total: number } | null>(
    null,
  );

  async function pickAiSuggestion(s: AiVenueSuggestion) {
    setResolvingAi(s.name);
    const attempts = buildGeocodeCascadeAttempts({
      name: s.name,
      hint: s.hint,
      city,
      country,
    });
    setCascadeProgress({ step: 0, total: attempts.length });
    track("venues.geocode_cascade_start", {
      suggestion: s.name,
      attempts: attempts.length,
      city: city ?? null,
      country: country ?? null,
    });

    try {
      let hit: any = null;
      let hitAt = -1;
      for (let i = 0; i < attempts.length; i++) {
        const q = attempts[i];
        setCascadeProgress({ step: i + 1, total: attempts.length });
        try {
          const res = await geocode({
            data: {
              q,
              lat: geo?.lat ?? null,
              lng: geo?.lng ?? null,
              country: country ?? null,
            },
          });
          track("venues.geocode_attempt", {
            suggestion: s.name,
            step: i + 1,
            total: attempts.length,
            query: q,
            ok: !!res.result,
          });
          if (res.result) {
            hit = res.result;
            hitAt = i + 1;
            break;
          }
        } catch (err: any) {
          track("venues.geocode_attempt_error", {
            suggestion: s.name,
            step: i + 1,
            total: attempts.length,
            query: q,
            message: err?.message ?? "unknown",
          });
        }
      }

      if (hit) {
        track("venues.geocode_cascade_hit", {
          suggestion: s.name,
          step: hitAt,
          total: attempts.length,
        });
        setEditingWeb({ ...hit, name: s.name });
      } else {
        track("venues.geocode_cascade_fallback_pin", {
          suggestion: s.name,
          attempts: attempts.length,
        });
        toast.message(tx("sessions.venuePicker.toast.autoLocateFailed"));
        setPinPrefillName(s.name);
        goToPinDrop(s.name);
      }
    } catch (e: any) {
      track("venues.geocode_cascade_error", {
        suggestion: s.name,
        message: e?.message ?? "unknown",
      });
      toast.error(e?.message || tx("sessions.venuePicker.toast.lookupFailed"));
    } finally {
      setResolvingAi(null);
      setCascadeProgress(null);
    }
  }

  async function useQueryAsCustom() {
    if (debouncedQ.trim().length < 3) return;
    setResolvingAi("__custom__");
    try {
      const res = await geocode({
        data: {
          q: debouncedQ,
          lat: geo?.lat ?? null,
          lng: geo?.lng ?? null,
          country: country ?? null,
        },
      });
      if (res.result) {
        setEditingWeb({ ...res.result, name: debouncedQ.trim() });
      } else {
        // No coordinates anywhere — drop user into the manual pin form
        // with the name prefilled, so we never hard-fail.
        setShowManual(true);
      }
    } catch {
      setShowManual(true);
    } finally {
      setResolvingAi(null);
    }
  }

  const queryClient = useQueryClient();

  // Realtime: when venues are added / edited (e.g. another athlete pins a new
  // spot, or favorites churn while the sheet is open), refresh the lists so
  // results stay in sync with the live network. Debounced to ride out bursts.
  useEffect(() => {
    if (!open) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const invalidate = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        queryClient.invalidateQueries({ queryKey: ["venues"] });
        queryClient.invalidateQueries({ queryKey: ["venues-mine"] });
        queryClient.invalidateQueries({ queryKey: ["venues-favs"] });
      }, 500);
    };
    const channel = supabase
      .channel("venue-picker-realtime")
      .on("postgres_changes", { event: "*", schema: "public", table: "venues" }, invalidate)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "user_favorite_venues" },
        invalidate,
      );
    safeSubscribe(channel);
    return () => {
      if (timer) clearTimeout(timer);
      safeRemoveChannel(channel);
    };
  }, [open, queryClient]);

  // A11y + dev-audit hook: announce open/close to screen readers, then
  // (in dev) verify the overlay landed in the documented z-band and that
  // Radix's FocusScope is trapping tab navigation inside SheetContent.
  useEffect(() => {
    if (open) {
      announce(tx("sessions.venuePicker.announce.opened"));
      const id = window.setTimeout(() => {
        validateOverlayZ();
        const content = document.querySelector<HTMLElement>(
          "[data-radix-dialog-content].z-\\[120\\]",
        );
        auditFocusTrap(content, "VenuePickerSheet");
      }, 80);
      return () => window.clearTimeout(id);
    }
    announce(tx("sessions.venuePicker.announce.closed"));
    return undefined;
  }, [open]);

  function commit(v: SelectedVenue) {
    onSelect(v);
    if (v.id) {
      const next = pushRecentVenue({
        id: v.id,
        name: v.name,
        city: v.city,
        address: v.address,
        lat: v.lat,
        lng: v.lng,
        sport_slugs: v.sport_slugs,
        saved_at: Date.now(),
      });
      setRecents(next);
      // Newly-created or just-picked venues should appear in "My places"
      // and search results the next time the sheet opens.
      queryClient.invalidateQueries({ queryKey: ["venues-mine"] });
      queryClient.invalidateQueries({ queryKey: ["venues"] });
    }
    if (debouncedQ.trim().length >= 2) {
      setRecentQueries(pushRecentQuery(debouncedQ));
    }
    setPinMode(false);
    onOpenChange(false);
  }

  function pickRow(v: VenueRow) {
    if (v.lat == null || v.lng == null) {
      toast.error(tx("sessions.venuePicker.toast.missingCoordinates"));
      return;
    }
    commit({
      id: v.id,
      name: v.name,
      address: v.address,
      city: v.city,
      lat: v.lat,
      lng: v.lng,
      sport_slugs: v.sport_slugs,
    });
  }

  // Step 1: tapping a web result opens the "edit before saving" panel.
  function startEditWeb(w: WebVenueResultWithDistance) {
    webSelectedAtRef.current = Date.now();
    setWebSaveError(null);
    setEditingWeb(w);
    track("venues.web_selected", {
      sport_id: sportId ?? null,
      place_id: w.place_id ?? null,
      name: w.name,
      distance_km: w.distance_km ?? null,
      rating: (w as any).rating ?? null,
      has_address: !!w.address,
    });
  }

  // Step 2: user confirms — save with edited fields + stored maps_link.
  async function confirmSaveWeb(edited: {
    name: string;
    address: string | null;
    city: string | null;
    state: string | null;
    lat: number;
    lng: number;
    maps_link: string;
  }) {
    if (webSavingRef.current) return;
    if (!sportId) {
      toast.error(tx("sessions.venuePicker.pickSportFirst"));
      return;
    }
    webSavingRef.current = true;
    setWebSaving(true);
    setWebSaveError(null);
    try {
      const res = await addHost({
        data: {
          name: edited.name,
          address: edited.address,
          city: edited.city,
          state: edited.state,
          lat: edited.lat,
          lng: edited.lng,
          maps_link: edited.maps_link || null,
          sportId,
        },
      });
      const v = res.venue as any;
      const selectedAt = webSelectedAtRef.current;
      track("venues.web_confirmed", {
        sport_id: sportId ?? null,
        venue_id: v.id,
        distance_km: (editingWeb as any)?.distance_km ?? null,
        rating: (editingWeb as any)?.rating ?? null,
        time_to_confirm_ms: selectedAt ? Date.now() - selectedAt : null,
      });
      track("venues.web_save_succeeded", {
        sport_id: sportId ?? null,
        venue_id: v.id,
      });
      webSelectedAtRef.current = null;
      setEditingWeb(null);
      commit({
        id: v.id,
        name: v.name,
        address: v.address,
        city: v.city,
        lat: v.lat,
        lng: v.lng,
        sport_slugs: sportSlug ? [sportSlug] : (v.sport_slugs ?? []),
      });
    } catch (e: unknown) {
      // Per UX contract: never toast save errors here. Surface them inline on
      // the confirmation card, anchored above the sticky Confirm bar, so the
      // user keeps the same context and can Retry without losing their edits.
      setWebSaveError(e);
      const reason = humanizeSaveError(e, tx).title;
      track("venues.web_save_failed", {
        sport_id: sportId ?? null,
        message: (e as any)?.message ?? "unknown",
        reason,
      });
    } finally {
      webSavingRef.current = false;
      setWebSaving(false);
    }
  }

  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent
          side="bottom"
          hideDefaultClose
          overlayClassName="z-[120]"
          className={cn(
            "z-[120] p-0 border-emerald-core/30 bg-gradient-onyx",
            "rounded-t-[28px] max-h-[calc(100dvh-env(safe-area-inset-top)-0.75rem)] overflow-hidden flex flex-col",
          )}
        >
          <VisuallyHidden>
            <SheetTitle>{tx("sessions.venuePicker.chooseVenue")}</SheetTitle>
            <SheetDescription>{tx("sessions.venuePicker.sheetDescription")}</SheetDescription>
          </VisuallyHidden>
          {/* Header — GPS-aware, premium */}
          <div
            className="relative px-5 pt-5 pb-3 border-b border-white/5"
            data-testid="venue-picker-gps-header"
            data-gps-state={geo ? "ready" : "missing"}
          >
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-2xl bg-emerald-core/15 grid place-items-center relative">
                <MapPin className="h-5 w-5 text-emerald-core" />
                {geo && (
                  <span
                    className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-emerald-core border-2 border-[hsl(var(--background))]"
                    aria-label={tx("sessions.venuePicker.locationAvailable")}
                  />
                )}
              </div>
              <div className="flex-1 min-w-0">
                <h2 className="text-base font-semibold text-foreground truncate">
                  {sportLabel
                    ? tx("sessions.venuePicker.pickSportVenue", { sport: sportLabel })
                    : tx("sessions.venuePicker.pickVenue")}
                </h2>
                <p className="text-[11px] text-muted-foreground truncate flex items-center gap-1">
                  {geo ? (
                    <>
                      <span className="text-emerald-glow">●</span>
                      <span className="truncate">
                        {[city, country].filter(Boolean).join(", ") ||
                          tx("sessions.venuePicker.usingLocation")}
                      </span>
                    </>
                  ) : (
                    <span className="truncate">{tx("sessions.venuePicker.enableLocation")}</span>
                  )}
                  {sportLabel && <span className="text-muted-foreground/60">· {sportLabel}</span>}
                </p>
              </div>
              <button
                onClick={() => onOpenChange(false)}
                className="h-9 w-9 grid place-items-center rounded-full hover:bg-white/5"
                aria-label={tx("sessions.venuePicker.close")}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Search is only meaningful on the All tab — recommendation feeds
              (Featured/Trending/Popular/Community/Host) are curated and must
              not be driven by user query state. */}
            {category === "all" && (
              <label className="mt-4 flex items-center gap-2 rounded-2xl border border-white/10 bg-black/40 px-3 h-11 focus-within:border-emerald-core/60 focus-within:shadow-[0_0_0_3px_rgba(16,185,129,0.18)] transition">
                <Search className="h-4 w-4 text-muted-foreground shrink-0" />
                <input
                  ref={inputRef}
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder={tx("sessions.venuePicker.searchPlaceholder")}
                  className="bg-transparent outline-none text-sm flex-1 text-foreground placeholder:text-muted-foreground"
                />
                {q && (
                  <button
                    onClick={() => setQ("")}
                    aria-label={tx("sessions.venuePicker.clear")}
                    className="text-muted-foreground"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </label>
            )}

            {/* Scope badge — shows which cascade level the results came from */}
            {(() => {
              const meta = (data as any)?.meta;
              if (!meta?.regionFallback) return null;
              const scope =
                meta.fallbackScope === "ecosystem"
                  ? tx("sessions.venuePicker.scopeEcosystem")
                  : tx("sessions.venuePicker.scopeGlobal");
              return (
                <div className="mt-2 flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-[11px] text-muted-foreground">
                  <Globe className="h-3 w-3 text-emerald-core" />
                  <span className="truncate">{scope}</span>
                </div>
              );
            })()}

            {/* Discovery category chips — global, work for every country */}
            {sportId && q.length === 0 && (
              <div
                role="group"
                aria-label={tx("sessions.venuePicker.filterByCategory")}
                className="mt-3 -mx-1 flex items-center gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              >
                {(
                  [
                    {
                      id: "all",
                      label: tx("sessions.venuePicker.cat.all"),
                      icon: <Globe className="h-3 w-3" />,
                    },
                    {
                      id: "featured",
                      label: tx("sessions.venuePicker.cat.featured"),
                      icon: <Star className="h-3 w-3 text-amber-300" />,
                    },
                    {
                      id: "trending",
                      label: tx("sessions.venuePicker.cat.trending"),
                      icon: <Flame className="h-3 w-3 text-orange-400" />,
                    },
                    {
                      id: "popular",
                      label: tx("sessions.venuePicker.cat.popular"),
                      icon: <Trophy className="h-3 w-3 text-amber-300" />,
                    },
                    {
                      id: "community",
                      label: tx("sessions.venuePicker.cat.community"),
                      icon: <Heart className="h-3 w-3 text-rose-400" />,
                    },
                    {
                      id: "host",
                      label: tx("sessions.venuePicker.cat.host"),
                      icon: <Crown className="h-3 w-3 text-amber-300" />,
                    },
                  ] as { id: DiscoveryCategory; label: string; icon: ReactNode }[]
                ).map((c) => {
                  const active = category === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      data-testid={`venue-picker-cat-${c.id}`}
                      title={
                        c.id === "trending" ? tx("sessions.venuePicker.trendingHint") : undefined
                      }
                      aria-label={tx(
                        c.id === "trending"
                          ? "sessions.venuePicker.filterAriaTrending"
                          : "sessions.venuePicker.filterAria",
                        { label: c.label },
                      )}
                      onClick={() => setCategory(c.id, "chip")}
                      className={cn(
                        "shrink-0 inline-flex items-center gap-1.5 text-[11px] px-2.5 py-1 rounded-full border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow/60",
                        active
                          ? "border-emerald-core/60 bg-emerald-core/[0.14] text-emerald-glow"
                          : "border-white/10 bg-white/[0.03] text-muted-foreground hover:text-foreground hover:bg-white/[0.06]",
                      )}
                      aria-pressed={active}
                    >
                      {c.icon}
                      {c.label}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Recent search queries — premium chip rail */}
            {sportId && q.length === 0 && recentQueries.length > 0 && (
              <div className="mt-3 -mx-1 flex items-center gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                <Clock className="h-3 w-3 text-muted-foreground shrink-0" aria-hidden="true" />
                {recentQueries.map((rq) => (
                  <button
                    key={rq}
                    onClick={() => {
                      setQ(rq);
                      setDebouncedQ(rq);
                    }}
                    className="shrink-0 text-[11px] px-2.5 py-1 rounded-full border border-emerald-core/25 bg-emerald-core/[0.06] text-emerald-glow hover:bg-emerald-core/[0.12] transition"
                  >
                    {rq}
                  </button>
                ))}
                <button
                  onClick={() => setRecentQueries(clearRecentQueries())}
                  className="shrink-0 text-[10px] uppercase tracking-wider text-muted-foreground hover:text-foreground px-2 py-1"
                  aria-label={tx("sessions.venuePicker.clearRecent")}
                >
                  {tx("sessions.venuePicker.clear")}
                </button>
              </div>
            )}
          </div>

          {/* List — replaced by a full takeover when confirming a web venue */}
          {editingWeb ? (
            <WebConfirmForm
              key={editingWeb.place_id}
              initial={editingWeb}
              saving={webSaving}
              saveError={webSaveError}
              onClearError={() => setWebSaveError(null)}
              similar={rankedAll
                .filter((v) => v.lat != null && v.lng != null)
                .slice(0, 4)
                .slice(0, 3)}
              onPickSimilar={(v) => {
                setWebSaveError(null);
                setEditingWeb(null);
                pickRow(v);
              }}
              onCancel={() => {
                setWebSaveError(null);
                setEditingWeb(null);
              }}
              onConfirm={confirmSaveWeb}
            />
          ) : (
            <div className="flex-1 overflow-y-auto px-3 pb-[calc(env(safe-area-inset-bottom)+1.5rem)]">
              {!sportId && (
                <EmptyState
                  icon={<DiamondIcon className="h-5 w-5" still />}
                  title={tx("sessions.venuePicker.pickSportFirst")}
                  hint={tx("sessions.venuePicker.pickSportHint")}
                />
              )}

              {sportId && isLoading && !error && <Skeletons />}

              {sportId && error && !isLoading && (
                <div data-testid="venue-picker-error" role="alert" aria-live="assertive">
                  <EmptyState
                    icon={<DiamondIcon className="h-5 w-5" still />}
                    title={tx("sessions.venuePicker.couldntLoad")}
                    hint={tx("sessions.venuePicker.loadErrorHint", {
                      what: category === "all" ? tx("sessions.venuePicker.whatVenues") : category,
                    })}
                    action={
                      <button
                        type="button"
                        data-testid="venue-picker-retry"
                        aria-label={tx("sessions.venuePicker.retryLoading")}
                        onClick={() => {
                          track("venue_picker_retry", {
                            category,
                            sport_id: sportId ?? null,
                            source: "error_state",
                          });
                          void refetch();
                        }}
                        className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-emerald-core/40 bg-emerald-core/[0.08] px-3 py-1.5 text-[12px] text-emerald-glow hover:bg-emerald-core/[0.16] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow/60"
                      >
                        Retry
                      </button>
                    }
                  />
                </div>
              )}

              {sportId && !isLoading && !error && (
                <>
                  {idleMode && favoriteVenues.length > 0 && (
                    <Section
                      title={tx("sessions.venuePicker.sec.favourites")}
                      accentIcon={<Star className="h-3 w-3 text-amber-300 fill-amber-300" />}
                    >
                      {favoriteVenues.map((v) => (
                        <VenueRowItem
                          key={v.id}
                          v={v}
                          selected={selectedId === v.id}
                          isFavorite={favIds.has(v.id)}
                          onToggleFavorite={(e) => handleToggleFavorite(v, e)}
                          onClick={() => pickRow(v)}
                        />
                      ))}
                    </Section>
                  )}

                  {idleMode && myVenues.length > 0 && (
                    <Section
                      title={tx("sessions.venuePicker.sec.myPlaces")}
                      accentIcon={<Pin className="h-3 w-3 text-emerald-glow" />}
                    >
                      {myVenues.map((v) => (
                        <VenueRowItem
                          key={v.id}
                          v={v}
                          selected={selectedId === v.id}
                          isFavorite={favIds.has(v.id)}
                          onToggleFavorite={(e) => handleToggleFavorite(v, e)}
                          onClick={() => pickRow(v)}
                        />
                      ))}
                    </Section>
                  )}

                  {recentsForSport.length > 0 && (
                    <Section title={tx("sessions.venuePicker.sec.recent")}>
                      {recentsForSport.map((r) => (
                        <RecentRow
                          key={r.id}
                          v={r}
                          selected={selectedId === r.id}
                          onClick={() =>
                            r.lat != null && r.lng != null
                              ? commit({
                                  id: r.id,
                                  name: r.name,
                                  city: r.city,
                                  address: r.address,
                                  lat: r.lat,
                                  lng: r.lng,
                                  sport_slugs: r.sport_slugs,
                                })
                              : toast.error(
                                  tx("sessions.venuePicker.toast.missingCoordinatesShort"),
                                )
                          }
                        />
                      ))}
                    </Section>
                  )}

                  {/* Curated trust signals shown BEFORE Nearby so users see
                  Featured + Popular venues first — premium discovery. */}
                  {featured.length > 0 && (category === "all" || category === "featured") && (
                    <Section
                      title={tx("sessions.venuePicker.sec.featuredTrusted")}
                      accentIcon={<Star className="h-3 w-3 text-amber-300" />}
                    >
                      {featured.map((v) => (
                        <VenueRowItem
                          key={v.id}
                          v={v}
                          selected={selectedId === v.id}
                          isFavorite={favIds.has(v.id)}
                          onToggleFavorite={(e) => handleToggleFavorite(v, e)}
                          onClick={() => pickRow(v)}
                        />
                      ))}
                    </Section>
                  )}

                  {popular.length > 0 &&
                    (category === "all" || category === "popular") &&
                    (() => {
                      const bucket = geo
                        ? pickProgressiveRadius(popular, 15, 1)
                        : { radiusKm: 15, expanded: false, rows: popular };
                      const shown = geo && bucket.rows.length > 0 ? bucket.rows : popular;
                      return (
                        <Section
                          title={
                            geo
                              ? tx("sessions.venuePicker.sec.popularNearby")
                              : tx("sessions.venuePicker.sec.popularVenues")
                          }
                          accent
                        >
                          {geo && (
                            <div className="mb-2 flex items-center gap-2 rounded-xl border border-emerald-core/20 bg-emerald-core/[0.06] px-3 py-1.5 text-[11px] text-emerald-core">
                              <MapPin className="h-3 w-3" />
                              {bucket.expanded
                                ? tx("sessions.venuePicker.expanding", { km: bucket.radiusKm })
                                : tx("sessions.venuePicker.withinKm", { km: bucket.radiusKm })}
                            </div>
                          )}
                          {shown.map((v) => (
                            <VenueRowItem
                              key={v.id}
                              v={v}
                              selected={selectedId === v.id}
                              isFavorite={favIds.has(v.id)}
                              onToggleFavorite={(e) => handleToggleFavorite(v, e)}
                              onClick={() => pickRow(v)}
                            />
                          ))}
                        </Section>
                      );
                    })()}

                  {idleMode && nearby.length > 0 && category === "all" && (
                    <Section
                      title={`Nearby${sportLabel ? ` ${sportLabel}` : ""}`}
                      accentIcon={<MapPin className="h-3 w-3 text-emerald-core" />}
                    >
                      {nearby.map((v) => (
                        <VenueRowItem
                          key={v.id}
                          v={v}
                          selected={selectedId === v.id}
                          isFavorite={favIds.has(v.id)}
                          onToggleFavorite={(e) => handleToggleFavorite(v, e)}
                          onClick={() => pickRow(v)}
                        />
                      ))}
                    </Section>
                  )}

                  {trending.length > 0 && (category === "all" || category === "trending") && (
                    <Section
                      title={tx("sessions.venuePicker.sec.trendingWeek")}
                      accentIcon={<Flame className="h-3 w-3 text-orange-400" />}
                    >
                      {trending.map((v) => (
                        <VenueRowItem
                          key={v.id}
                          v={v}
                          selected={selectedId === v.id}
                          isFavorite={favIds.has(v.id)}
                          onToggleFavorite={(e) => handleToggleFavorite(v, e)}
                          onClick={() => pickRow(v)}
                        />
                      ))}
                    </Section>
                  )}

                  {communityFavorites.length > 0 &&
                    (category === "all" || category === "community") && (
                      <Section
                        title={tx("sessions.venuePicker.sec.communityFavourites")}
                        accentIcon={<Heart className="h-3 w-3 text-rose-400" />}
                      >
                        {communityFavorites.map((v) => (
                          <VenueRowItem
                            key={v.id}
                            v={v}
                            selected={selectedId === v.id}
                            isFavorite={favIds.has(v.id)}
                            onToggleFavorite={(e) => handleToggleFavorite(v, e)}
                            onClick={() => pickRow(v)}
                          />
                        ))}
                      </Section>
                    )}

                  {hostFavorites.length > 0 && (category === "all" || category === "host") && (
                    <Section
                      title={tx("sessions.venuePicker.sec.hostFavourites")}
                      accentIcon={<Pin className="h-3 w-3 text-amber-300" />}
                    >
                      {hostFavorites.map((v) => (
                        <VenueRowItem
                          key={v.id}
                          v={v}
                          selected={selectedId === v.id}
                          isFavorite={favIds.has(v.id)}
                          onToggleFavorite={(e) => handleToggleFavorite(v, e)}
                          onClick={() => pickRow(v)}
                        />
                      ))}
                    </Section>
                  )}

                  {all.length > 0 && category === "all" && (
                    <Section title={tx("sessions.venuePicker.sec.allVenues")}>
                      {all.map((v) => (
                        <VenueRowItem
                          key={v.id}
                          v={v}
                          selected={selectedId === v.id}
                          isFavorite={favIds.has(v.id)}
                          onToggleFavorite={(e) => handleToggleFavorite(v, e)}
                          onClick={() => pickRow(v)}
                        />
                      ))}
                    </Section>
                  )}

                  {category !== "all" &&
                    (() => {
                      const map: Record<string, { rows: unknown[]; title: string; hint: string }> =
                        {
                          trending: {
                            rows: trending,
                            title: tx("sessions.venuePicker.noneTrending"),
                            hint: tx("sessions.venuePicker.hintTrending"),
                          },
                          featured: {
                            rows: featured,
                            title: tx("sessions.venuePicker.noneFeatured"),
                            hint: tx("sessions.venuePicker.hintFeatured"),
                          },
                          popular: {
                            rows: popular,
                            title: tx("sessions.venuePicker.nonePopular"),
                            hint: tx("sessions.venuePicker.hintPopular"),
                          },
                          community: {
                            rows: communityFavorites,
                            title: tx("sessions.venuePicker.noneCommunity"),
                            hint: tx("sessions.venuePicker.hintCommunity"),
                          },
                          host: {
                            rows: hostFavorites,
                            title: tx("sessions.venuePicker.noneHost"),
                            hint: tx("sessions.venuePicker.hintHost"),
                          },
                        };
                      const entry = map[category];
                      if (!entry || entry.rows.length > 0) return null;
                      return (
                        <div
                          data-testid={`venue-picker-empty-${category}`}
                          role="status"
                          aria-live="polite"
                        >
                          <EmptyState
                            icon={<DiamondIcon className="h-5 w-5" still />}
                            title={entry.title}
                            hint={entry.hint}
                            action={
                              <button
                                type="button"
                                data-testid="venue-picker-show-all"
                                aria-label={tx("sessions.venuePicker.showAll")}
                                onClick={() => setCategory("all", "empty_fallback")}
                                className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-emerald-core/40 bg-emerald-core/[0.08] px-3 py-1.5 text-[12px] text-emerald-glow hover:bg-emerald-core/[0.16] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow/60"
                              >
                                {tx("sessions.venuePicker.showAll")}
                              </button>
                            }
                          />
                        </div>
                      );
                    })()}

                  {category === "all" &&
                    recentsForSport.length === 0 &&
                    nearby.length === 0 &&
                    trending.length === 0 &&
                    communityFavorites.length === 0 &&
                    featured.length === 0 &&
                    popular.length === 0 &&
                    hostFavorites.length === 0 &&
                    all.length === 0 &&
                    !webLoading &&
                    webResults.length === 0 &&
                    !aiLoading &&
                    aiSuggestions.length === 0 && (
                      <EmptyState
                        icon={<MapPin className="h-5 w-5 text-emerald-core" />}
                        title={
                          debouncedQ.length >= 2
                            ? tx("sessions.venuePicker.nothingFound")
                            : geo
                              ? tx("sessions.venuePicker.lookingNearby")
                              : tx("sessions.venuePicker.typeToSearch")
                        }
                        hint={
                          debouncedQ.length >= 2
                            ? tx("sessions.venuePicker.hint.customFromSearch")
                            : geo
                              ? tx("sessions.venuePicker.hint.pullingNearby")
                              : tx("sessions.venuePicker.hint.typeWorldwide")
                        }
                      />
                    )}
                </>
              )}

              {/* Web results — Photon + Nominatim, Google-style */}
              {sportId && shouldSearchWeb && (
                <div className="mt-4">
                  <div className="px-3 pb-2 text-[11px] uppercase tracking-[0.14em] text-muted-foreground flex items-center gap-2">
                    <Globe className="h-3 w-3 text-sky-300" />
                    {isNearbyMode
                      ? tx("sessions.venuePicker.nearbyWithSport", {
                          sport: sportLabel ?? tx("sessions.venuePicker.venuesWord"),
                        })
                      : tx("sessions.venuePicker.fromWorld")}
                    {webLoading && <Loader2 className="h-3 w-3 animate-spin ml-1" />}
                  </div>

                  {webLoading && webResults.length === 0 ? (
                    <div className="space-y-1.5 px-1">
                      {Array.from({ length: 3 }).map((_, i) => (
                        <div
                          key={i}
                          className="h-[68px] rounded-2xl bg-white/[0.03] border border-white/5 animate-pulse"
                        />
                      ))}
                    </div>
                  ) : webResults.length > 0 ? (
                    <div className="space-y-1.5">
                      {webResults.map((w) => (
                        <WebResultRow
                          key={w.place_id}
                          w={w}
                          active={false}
                          onClick={() => startEditWeb(w)}
                        />
                      ))}
                    </div>
                  ) : null}

                  {/* WebConfirmForm rendered as full-takeover above the list — see top of SheetContent body. */}
                </div>
              )}

              {/* Search-only affordances (AI fuzzy, custom location, drop pin,
              manual entry) are exclusive to the All tab. Recommendation
              feeds must never collapse into manual-venue mode. */}
              {category === "all" && (
                <>
                  {/* AI fuzzy fallback — only when geocoders + DB returned nothing */}
                  {sportId && shouldAskAi && (aiLoading || aiSuggestions.length > 0) && (
                    <div className="mt-4">
                      <div className="px-3 pb-2 text-[11px] uppercase tracking-[0.14em] text-muted-foreground flex items-center gap-2">
                        <Wand2 className="h-3 w-3 text-amber-300" />
                        {tx("sessions.venuePicker.didYouMean")}
                        {aiLoading && <Loader2 className="h-3 w-3 animate-spin ml-1" />}
                      </div>
                      {aiLoading && aiSuggestions.length === 0 ? (
                        <div className="space-y-1.5 px-1">
                          {Array.from({ length: 3 }).map((_, i) => (
                            <div
                              key={i}
                              className="h-[54px] rounded-2xl bg-white/[0.03] border border-white/5 animate-pulse"
                            />
                          ))}
                        </div>
                      ) : (
                        <div className="space-y-1.5">
                          {aiSuggestions.map((s) => (
                            <button
                              key={s.name}
                              onClick={() => pickAiSuggestion(s)}
                              disabled={resolvingAi !== null}
                              className={cn(
                                "w-full text-left flex items-center gap-3 rounded-2xl px-3 py-3 transition",
                                "bg-amber-300/[0.04] hover:bg-amber-300/[0.08] border border-amber-300/15",
                                "disabled:opacity-60",
                              )}
                            >
                              <div className="h-10 w-10 rounded-xl grid place-items-center shrink-0 bg-amber-300/10 text-amber-300">
                                {resolvingAi === s.name ? (
                                  <Loader2 className="h-5 w-5 animate-spin" />
                                ) : (
                                  <DiamondIcon className="h-5 w-5" still />
                                )}
                              </div>
                              <div className="flex-1 min-w-0">
                                <div className="text-sm font-medium text-foreground truncate">
                                  {s.name}
                                </div>
                                <div className="text-[12px] text-muted-foreground truncate">
                                  {resolvingAi === s.name && cascadeProgress
                                    ? `Locating… try ${cascadeProgress.step} of ${cascadeProgress.total}`
                                    : s.hint || tx("sessions.venuePicker.tapToLocate")}
                                </div>
                              </div>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Always-on "Use as custom location" — guarantees no dead ends */}
                  {sportId && debouncedQ.trim().length >= 3 && !editingWeb && (
                    <div className="mt-3 mx-2">
                      <button
                        onClick={useQueryAsCustom}
                        disabled={resolvingAi !== null}
                        className={cn(
                          "w-full rounded-2xl border border-emerald-core/40 bg-emerald-core/5 px-4 py-3 text-sm text-emerald-core",
                          "hover:bg-emerald-core/10 transition flex items-center justify-center gap-2 disabled:opacity-60",
                        )}
                      >
                        {resolvingAi === "__custom__" ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Pin className="h-4 w-4" />
                        )}
                        Use “{debouncedQ.trim().slice(0, 32)}” as a custom location
                      </button>
                    </div>
                  )}

                  {/* Drop pin — primary CTA. Opens a fullscreen overlay on top of
              the picker so the user never leaves Session Creation. */}
                  <div className="mt-4 mx-2 space-y-2">
                    <div
                      data-testid="venue-picker-drop-pin-live"
                      role="status"
                      aria-live="polite"
                      className="sr-only"
                    >
                      {dropPinAnnouncement}
                    </div>

                    <button
                      type="button"
                      data-testid="venue-picker-drop-pin"
                      aria-label={
                        dropPinOpen
                          ? tx("sessions.venuePicker.dropPin.hide")
                          : tx("sessions.venuePicker.dropPin.openInline")
                      }
                      aria-expanded={dropPinOpen}
                      aria-controls="venue-picker-drop-pin-panel"
                      onClick={() =>
                        dropPinOpen
                          ? closeDropPin()
                          : goToPinDrop(pinPrefillName || debouncedQ.trim())
                      }
                      className="w-full rounded-2xl border border-emerald-core/40 bg-gradient-to-r from-emerald-core/15 via-emerald-core/10 to-amber-300/10 px-4 py-3 text-sm text-foreground hover:from-emerald-core/20 hover:to-amber-300/15 transition flex items-center justify-center gap-2 shadow-[0_0_24px_-12px_rgba(16,185,129,0.6)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow"
                    >
                      <MapIcon className="h-4 w-4 text-emerald-glow" aria-hidden="true" />
                      {dropPinOpen
                        ? tx("sessions.venuePicker.dropPin.hideMap")
                        : tx("sessions.venuePicker.dropPin.dropPinOnMap")}
                    </button>

                    <div
                      id="venue-picker-drop-pin-panel"
                      ref={dropPinPanelRef}
                      role="region"
                      aria-label={tx("sessions.venuePicker.dropPin.mapAria")}
                      aria-hidden={!dropPinOpen}
                      className={`grid transition-[grid-template-rows,opacity,margin] duration-300 ease-out motion-reduce:transition-none ${
                        dropPinOpen
                          ? "grid-rows-[1fr] opacity-100 mt-2"
                          : "grid-rows-[0fr] opacity-0 mt-0"
                      }`}
                    >
                      <div className="overflow-hidden">
                        <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-2 w-full max-w-full sm:max-w-[640px] mx-auto">
                          {dropPinOpen && (
                            <DropPinPanel
                              embedded
                              sportId={sportId}
                              sportSlug={sportSlug}
                              initialName={dropPinPrefill}
                              onClose={closeDropPin}
                              onConfirm={handleDropPinConfirmed}
                            />
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Secondary actions tucked under a disclosure — keeps the
                picker focused on suggestions rather than admin forms. */}
                    <details
                      className="group rounded-2xl border border-white/5 bg-white/[0.02]"
                      data-testid="venue-picker-more-options"
                    >
                      <summary
                        className="list-none cursor-pointer px-4 py-2.5 text-[11px] text-muted-foreground flex items-center justify-between hover:text-foreground transition"
                        data-testid="venue-picker-more-options-summary"
                        aria-label={tx("sessions.venuePicker.moreOptionsAria")}
                      >
                        <span className="flex items-center gap-1.5">
                          <Plus className="h-3 w-3" aria-hidden="true" />
                          {tx("sessions.venuePicker.moreOptions")}
                        </span>
                        <span className="text-[10px] opacity-60 group-open:hidden">
                          {tx("sessions.venuePicker.manualCustom")}
                        </span>
                      </summary>
                      <div className="px-2 pb-2 space-y-2 border-t border-white/5">
                        {!showManual && (
                          <button
                            onClick={() => setShowManual(true)}
                            className="mt-2 w-full rounded-xl border border-dashed border-white/10 bg-white/[0.02] px-4 py-2.5 text-xs text-muted-foreground hover:bg-white/[0.05] transition flex items-center justify-center gap-2"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            {tx("sessions.venuePicker.addManuallyHint")}
                          </button>
                        )}
                        {showManual && (
                          <ManualForm
                            sportId={sportId}
                            sportSlug={sportSlug}
                            onCancel={() => setShowManual(false)}
                            onCreated={(row) => {
                              setShowManual(false);
                              if (row.lat != null && row.lng != null) {
                                commit({
                                  id: row.id,
                                  name: row.name,
                                  address: row.address,
                                  city: row.city,
                                  lat: row.lat,
                                  lng: row.lng,
                                  sport_slugs: row.sport_slugs,
                                });
                              }
                            }}
                            addHost={addHost}
                          />
                        )}
                      </div>
                    </details>
                  </div>
                </>
              )}
            </div>
          )}
        </SheetContent>
      </Sheet>
    </>
  );
}

/* ───── Subcomponents ───── */

function Section({
  title,
  children,
  accent,
  accentIcon,
}: {
  title: string;
  children: React.ReactNode;
  accent?: boolean;
  accentIcon?: React.ReactNode;
}) {
  return (
    <div className="mt-4">
      <div className="px-3 pb-2 text-[11px] uppercase tracking-[0.14em] text-muted-foreground flex items-center gap-2">
        {accentIcon ?? (accent && <Flame className="h-3 w-3 text-amber-300" />)}
        {title}
      </div>
      <div className="space-y-1.5">{children}</div>
    </div>
  );
}

function VenueRowItem({
  v,
  selected,
  isFavorite,
  onToggleFavorite,
  onClick,
}: {
  v: VenueRow;
  selected?: boolean;
  isFavorite?: boolean;
  onToggleFavorite?: (e: React.MouseEvent) => void;
  onClick: () => void;
}) {
  const { t: tx } = useI18n();
  const dist = formatDistance(v.distance_km ?? null);
  const displayName = v.nickname || v.name;
  const sub = v.nickname ? v.name : null;
  const loc =
    [v.area_label, v.city, v.state, v.country].filter(Boolean).join(" · ") || v.address || "—";
  const glyph = sportIconForVenue(v.sport_slugs);
  return (
    <motion.button
      whileTap={{ scale: 0.98 }}
      onClick={onClick}
      className={cn(
        "w-full text-left flex items-center gap-3 rounded-2xl px-3 py-3 transition relative",
        "bg-white/[0.02] hover:bg-white/[0.05] border border-white/5",
        selected && "border-emerald-core/60 bg-emerald-core/10 glow-emerald-sm",
      )}
    >
      <div
        className={cn(
          "h-10 w-10 rounded-xl grid place-items-center shrink-0 text-base",
          v.indoor ? "bg-amber-300/10 text-amber-300" : "bg-emerald-core/10 text-emerald-core",
        )}
        aria-hidden="true"
      >
        <span>{glyph}</span>
      </div>
      <div className="flex-1 min-w-0">
        <div className="text-sm font-medium text-foreground truncate flex items-center gap-2">
          {displayName}
          {v.is_private && (
            <Lock className="h-3 w-3 text-amber-300 shrink-0" aria-label="Private" />
          )}
          {selected && <CheckCircle2 className="h-4 w-4 text-emerald-core shrink-0" />}
        </div>
        {sub && <div className="text-[11px] text-muted-foreground/80 truncate">{sub}</div>}
        <div className="text-[12px] text-muted-foreground truncate">{loc}</div>
        <div className="mt-1 flex flex-wrap items-center gap-1">
          {(() => {
            const kind = classifyVenueBadge(v);
            return kind ? <VenueBadgeChip kind={kind} venueId={v.id} /> : null;
          })()}
          {v.verified && (
            <span
              className="inline-flex items-center gap-1 rounded-full bg-sky-500/15 text-sky-300 ring-1 ring-sky-400/30 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-[0.14em]"
              title={tx("sessions.venuePicker.verifiedVenue")}
            >
              <BadgeCheck className="h-2.5 w-2.5" />
              Verified
            </span>
          )}
          {v.precision && v.precision !== "exact" && (
            <span className="text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded-md bg-white/5 text-muted-foreground">
              {v.precision === "approximate" ? "Approx." : "Area"}
            </span>
          )}
          {v.sport_slugs.slice(0, 2).map((s) => (
            <span
              key={s}
              className="text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded-md bg-white/5 text-muted-foreground"
            >
              {s.replace("-", " ")}
            </span>
          ))}
        </div>
        {(() => {
          const sessions = v.session_count ?? 0;
          const players = v.favorite_count ?? 0;
          const week = v.recent_session_count ?? 0;
          if (sessions + players + week === 0) return null;
          return (
            <div className="mt-1 flex items-center gap-3 text-[10.5px] text-muted-foreground">
              {sessions > 0 && (
                <span className="inline-flex items-center gap-1">
                  <Activity className="h-3 w-3 text-emerald-core" />
                  {sessions} {sessions === 1 ? "session" : "sessions"}
                </span>
              )}
              {players > 0 && (
                <span className="inline-flex items-center gap-1">
                  <Users className="h-3 w-3 text-rose-300" />
                  {players}
                </span>
              )}
              {week > 0 && (
                <span className="inline-flex items-center gap-1">
                  <Flame className="h-3 w-3 text-orange-300" />
                  {week} session{week === 1 ? "" : "s"} this week
                </span>
              )}
            </div>
          );
        })()}
      </div>
      <div className="flex flex-col items-end gap-1 shrink-0">
        {dist && (
          <div className="text-[11px] text-emerald-core font-medium leading-tight">
            {dist}
            <span className="block text-[10px] text-muted-foreground font-normal">
              straight-line
            </span>
          </div>
        )}
        {onToggleFavorite && (
          <span
            role="button"
            tabIndex={0}
            onClick={onToggleFavorite}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onToggleFavorite(e as unknown as React.MouseEvent);
              }
            }}
            aria-label={
              isFavorite
                ? tx("sessions.venuePicker.removeFavourite")
                : tx("sessions.venuePicker.addFavourite")
            }
            className={cn(
              "h-7 w-7 grid place-items-center rounded-full cursor-pointer transition",
              isFavorite
                ? "bg-amber-300/15 text-amber-300"
                : "bg-white/[0.04] text-muted-foreground hover:text-amber-300 hover:bg-amber-300/10",
            )}
          >
            <Heart className={cn("h-3.5 w-3.5", isFavorite && "fill-amber-300")} />
          </span>
        )}
      </div>
    </motion.button>
  );
}

function RecentRow({
  v,
  selected,
  onClick,
}: {
  v: RecentVenue;
  selected?: boolean;
  onClick: () => void;
}) {
  return (
    <motion.button
      whileTap={{ scale: 0.98 }}
      onClick={onClick}
      className={cn(
        "w-full text-left flex items-center gap-3 rounded-2xl px-3 py-3 transition",
        "bg-white/[0.02] hover:bg-white/[0.05] border border-white/5",
        selected && "border-emerald-core/60 bg-emerald-core/10 glow-emerald-sm",
      )}
    >
      <div className="h-10 w-10 rounded-xl grid place-items-center shrink-0 bg-emerald-core/10 text-emerald-core">
        <MapPin className="h-5 w-5" />
      </div>
      <div className="flex-1 min-w-0">
        <div className="text-sm font-medium text-foreground truncate">{v.name}</div>
        <div className="text-[12px] text-muted-foreground truncate">
          {v.city || v.address || "Recent"}
        </div>
      </div>
      <span className="text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded-md bg-white/5 text-muted-foreground">
        Recent
      </span>
    </motion.button>
  );
}

function Skeletons() {
  const { t: tx } = useI18n();
  return (
    <div
      className="mt-4 space-y-1.5 px-1"
      data-testid="venue-picker-skeletons"
      aria-busy="true"
      aria-label={tx("sessions.venuePicker.loadingVenues")}
    >
      {Array.from({ length: 6 }).map((_, i) => (
        <div
          key={i}
          className="h-[68px] rounded-2xl bg-white/[0.03] border border-white/5 animate-pulse"
        />
      ))}
    </div>
  );
}

function EmptyState({
  icon,
  title,
  hint,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  hint: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="mt-10 mx-3 rounded-2xl border border-dashed border-white/10 px-5 py-8 text-center">
      <div className="mx-auto h-10 w-10 rounded-2xl bg-white/5 grid place-items-center">{icon}</div>
      <div className="mt-3 text-sm font-medium text-foreground">{title}</div>
      <div className="mt-1 text-xs text-muted-foreground max-w-[28ch] mx-auto">{hint}</div>
      {action ? <div>{action}</div> : null}
    </div>
  );
}

function ManualForm({
  sportId,
  sportSlug,
  onCancel,
  onCreated,
  addHost,
}: {
  sportId: string | null;
  sportSlug: string | null;
  onCancel: () => void;
  onCreated: (row: VenueRow) => void;
  addHost: ReturnType<typeof useServerFn<typeof addHostVenueFn>>;
}) {
  const { t: tx } = useI18n();
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [maps, setMaps] = useState("");
  const [city, setCity] = useState("");
  const [lat, setLat] = useState<string>("");
  const [lng, setLng] = useState<string>("");
  const [saving, setSaving] = useState(false);

  // Auto-extract lat/lng from a Google Maps URL when user pastes one.
  useEffect(() => {
    if (!maps) return;
    const m =
      maps.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/) || maps.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/);
    if (m) {
      setLat(m[1]);
      setLng(m[2]);
    }
  }, [maps]);

  async function save() {
    if (!sportId) return toast.error(tx("sessions.venuePicker.pickSportFirst"));
    if (name.trim().length < 2) return toast.error(tx("sessions.venuePicker.toast.nameTooShort"));
    const latN = Number(lat);
    const lngN = Number(lng);
    if (!Number.isFinite(latN) || !Number.isFinite(lngN))
      return toast.error(tx("sessions.venuePicker.toast.pasteMapsOrCoords"));
    setSaving(true);
    try {
      const res = await addHost({
        data: {
          name: name.trim(),
          address: address || null,
          city: city || null,
          lat: latN,
          lng: lngN,
          maps_link: maps || null,
          sportId,
        },
      });
      toast.success(tx("sessions.venuePicker.toast.saved"));
      const row: VenueRow = {
        ...(res.venue as any),
        sport_slugs: sportSlug ? [sportSlug] : ((res.venue as any).sport_slugs ?? []),
      };
      onCreated(row);
    } catch (e: any) {
      toast.error(e?.message || tx("sessions.venuePicker.toast.saveFailed"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        className="rounded-2xl border border-emerald-core/30 bg-emerald-core/5 p-3 space-y-2"
      >
        <div className="text-xs text-emerald-core uppercase tracking-wider">
          {tx("sessions.venuePicker.addManually")}
        </div>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={tx("sessions.venuePicker.venueName")}
          className="premium-input w-full"
        />
        <input
          value={city}
          onChange={(e) => setCity(e.target.value)}
          placeholder={tx("sessions.venuePicker.cityPlaceholder")}
          className="premium-input w-full"
        />
        <input
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          placeholder={tx("sessions.venuePicker.addressLabel")}
          className="premium-input w-full"
        />
        <input
          value={maps}
          onChange={(e) => setMaps(e.target.value)}
          placeholder={tx("sessions.venuePicker.mapsLinkPlaceholder")}
          className="premium-input w-full"
        />
        <div className="grid grid-cols-2 gap-2">
          <input
            value={lat}
            onChange={(e) => setLat(e.target.value)}
            placeholder="Latitude"
            inputMode="decimal"
            className="premium-input"
          />
          <input
            value={lng}
            onChange={(e) => setLng(e.target.value)}
            placeholder="Longitude"
            inputMode="decimal"
            className="premium-input"
          />
        </div>
        <div className="flex gap-2 pt-1">
          <button
            onClick={onCancel}
            className="flex-1 h-10 rounded-xl border border-white/10 text-sm hover:bg-white/5"
          >
            Cancel
          </button>
          <button
            disabled={saving}
            onClick={save}
            className="flex-[2] h-10 rounded-xl bg-emerald-core/90 hover:bg-emerald-core text-sm font-medium text-black flex items-center justify-center gap-2 disabled:opacity-60"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            {tx("sessions.venuePicker.saveVenue")}
          </button>
        </div>
      </motion.div>
    </AnimatePresence>
  );
}

function WebResultRow({
  w,
  active,
  onClick,
}: {
  w: WebVenueResultWithDistance;
  active?: boolean;
  onClick: () => void;
}) {
  const { t: tx } = useI18n();
  const dist = formatDistance(w.distance_km ?? null);
  const mapsUrl = buildMapsLink(w.lat, w.lng, w.name);
  return (
    <motion.div
      whileTap={{ scale: 0.99 }}
      className={cn(
        "w-full flex items-center gap-3 rounded-2xl px-3 py-3 transition",
        "bg-sky-300/[0.04] hover:bg-sky-300/[0.08] border border-sky-300/15",
        active && "border-sky-300/60 shadow-[0_0_0_3px_rgba(125,211,252,0.18)]",
      )}
    >
      <button
        onClick={onClick}
        className="flex-1 min-w-0 flex items-center gap-3 text-left"
        aria-label={`Use ${w.name}`}
      >
        <div className="h-10 w-10 rounded-xl grid place-items-center shrink-0 bg-sky-300/10 text-sky-300">
          <Globe className="h-5 w-5" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="text-sm font-medium text-foreground truncate">{w.name}</div>
          <div className="text-[12px] text-muted-foreground truncate">
            {[w.city, w.state, w.country].filter(Boolean).join(" · ") || w.address || "—"}
          </div>
          <div className="mt-1 flex flex-wrap gap-1">
            <span className="text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded-md bg-sky-300/10 text-sky-300">
              Web
            </span>
            {w.category && (
              <span className="text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded-md bg-white/5 text-muted-foreground">
                {w.category.replace(/_/g, " ")}
              </span>
            )}
          </div>
        </div>
      </button>
      <div className="flex flex-col items-end gap-1 shrink-0">
        {dist && (
          <div className="text-[11px] text-sky-300 font-medium leading-tight text-right">
            {dist}
            <span className="block text-[10px] text-muted-foreground font-normal">
              straight-line
            </span>
          </div>
        )}
        <a
          href={mapsUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          className="text-[11px] inline-flex items-center gap-1 text-sky-300 hover:text-sky-200 px-1.5 py-0.5 rounded-md bg-sky-300/10"
          aria-label={tx("sessions.venuePicker.openInMaps")}
        >
          {tx("sessions.venuePicker.openLink")} <ExternalLink className="h-3 w-3" />
        </a>
      </div>
    </motion.div>
  );
}

/**
 * Map a save error into a human-friendly title + hint. Avoids leaking raw
 * server / network jargon ("Failed to fetch", "unique_violation") onto the
 * premium confirmation surface.
 */
function humanizeSaveError(
  e: unknown,
  tx: (key: string) => string,
): { title: string; hint: string } {
  const msg = ((e as any)?.message ?? "").toString().toLowerCase();
  if (msg.includes("network") || msg.includes("fetch") || msg.includes("offline"))
    return {
      title: tx("sessions.venuePicker.errConnectionLost"),
      hint: tx("sessions.venuePicker.errConnectionLostHint"),
    };
  if (msg.includes("duplicate") || msg.includes("unique") || msg.includes("already"))
    return {
      title: tx("sessions.venuePicker.errAlreadySaved"),
      hint: tx("sessions.venuePicker.errAlreadySavedHint"),
    };
  if (msg.includes("coord") || msg.includes("lat") || msg.includes("lng"))
    return {
      title: tx("sessions.venuePicker.errLocationOff"),
      hint: tx("sessions.venuePicker.errLocationOffHint"),
    };
  if (msg.includes("sport"))
    return {
      title: tx("sessions.venuePicker.pickSportFirst"),
      hint: tx("sessions.venuePicker.errPickSportHint"),
    };
  return {
    title: tx("sessions.venuePicker.errSaveFailed"),
    hint: tx("sessions.venuePicker.errSaveFailedHint"),
  };
}

function pickVenueImage(value: unknown): string | null {
  const v = (value ?? {}) as {
    photo_url?: unknown;
    logo_url?: unknown;
    image_url?: unknown;
    facility_images?: unknown;
  };
  const direct = [v.photo_url, v.logo_url, v.image_url].find(
    (value): value is string => typeof value === "string" && value.trim().length > 0,
  );
  if (direct) return direct;
  const facility = Array.isArray(v.facility_images)
    ? v.facility_images.find(
        (value): value is string => typeof value === "string" && value.trim().length > 0,
      )
    : null;
  return facility ?? null;
}

function VenueThumb({
  src,
  alt,
  className,
  fallbackIconClassName = "h-4 w-4",
  testId,
}: {
  src?: string | null;
  alt: string;
  className?: string;
  fallbackIconClassName?: string;
  testId?: string;
}) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const showImage = !!src && !failed;
  return (
    <span
      data-testid={testId}
      className={cn(
        "relative grid shrink-0 place-items-center overflow-hidden bg-white/[0.05]",
        className,
      )}
      aria-busy={showImage && !loaded}
    >
      {showImage ? (
        <>
          {!loaded ? <Shimmer tint={16} /> : null}
          <img
            src={src}
            alt={alt}
            loading="lazy"
            decoding="async"
            onLoad={() => setLoaded(true)}
            onError={() => setFailed(true)}
            className={cn(
              "absolute inset-0 h-full w-full object-cover transition-opacity",
              loaded ? "opacity-100" : "opacity-0",
            )}
          />
        </>
      ) : (
        <MapPin className={cn("text-emerald-core", fallbackIconClassName)} aria-hidden="true" />
      )}
    </span>
  );
}

function WebConfirmForm({
  initial,
  saving,
  saveError,
  onClearError,
  similar,
  onPickSimilar,
  onCancel,
  onConfirm,
}: {
  initial: WebVenueResultWithDistance;
  saving: boolean;
  saveError?: unknown | null;
  onClearError?: () => void;
  similar?: VenueRow[];
  onPickSimilar?: (v: VenueRow) => void;
  onCancel: () => void;
  onConfirm: (edited: {
    name: string;
    address: string | null;
    city: string | null;
    state: string | null;
    lat: number;
    lng: number;
    maps_link: string;
  }) => void | Promise<void>;
}) {
  const { t: tx } = useI18n();
  const [name, setName] = useState(initial.name);
  const [address, setAddress] = useState(initial.address ?? "");
  const [city, setCity] = useState(initial.city ?? "");
  const [mapsLink, setMapsLink] = useState(buildMapsLink(initial.lat, initial.lng, initial.name));
  const osmLink = buildOsmLink(initial.lat, initial.lng);

  const editDetailsRef = useRef<HTMLDetailsElement | null>(null);

  function submit() {
    if (saving) return;
    if (name.trim().length < 2) {
      toast.error(tx("sessions.venuePicker.toast.nameTooShort"));
      return;
    }
    // Clear any prior inline error so Retry feels fresh.
    onClearError?.();
    onConfirm({
      name: name.trim(),
      address: address.trim() || null,
      city: city.trim() || null,
      state: initial.state,
      lat: initial.lat,
      lng: initial.lng,
      maps_link: mapsLink.trim(),
    });
  }

  // Best-effort thumbnail source order. WebVenueResult doesn't yet carry a
  // photo URL, but the slot + fallback path keep the layout premium and ready
  // for future enrichment (Foursquare, Mapillary, host-uploaded logos).
  const imageUrl = pickVenueImage(initial);

  const dist = formatDistance(initial.distance_km ?? null);
  const distanceLine = dist ? `${dist} straight-line` : null;
  const headingId = useId();
  const ctaRef = useRef<HTMLButtonElement | null>(null);
  const isLoading = !initial?.name;

  // A11y: move keyboard focus to the Confirm CTA the moment selection mounts,
  // so keyboard / screen-reader users reach it without scrolling.
  useEffect(() => {
    if (isLoading) return;
    // Dismiss any stale "could not save" toast from a previous attempt so it
    // never appears alongside a freshly selected, unsaved venue.
    toast.dismiss();
    const t = window.setTimeout(() => ctaRef.current?.focus(), 50);
    return () => window.clearTimeout(t);
  }, [isLoading]);

  const locationLine =
    [address || initial.address, city || initial.city].filter(Boolean).join(", ") ||
    tx("sessions.venuePicker.locationUnavailable");

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      className="flex-1 min-h-0 flex flex-col"
      data-testid="venue-picker-confirm-takeover"
      role="region"
      aria-labelledby={headingId}
      aria-busy={isLoading}
    >
      {/* Header bar */}
      <div className="px-4 pt-3 pb-2 flex items-center justify-between border-b border-white/5">
        <span className="inline-flex items-center gap-1 text-[10px] uppercase tracking-[0.18em] text-emerald-glow font-semibold">
          <CheckCircle2 className="h-3 w-3" /> Selected Venue
        </span>
        <button
          onClick={onCancel}
          disabled={saving}
          className="h-10 w-10 grid place-items-center rounded-full bg-white/5 text-muted-foreground hover:text-foreground hover:bg-white/10 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow/70"
          aria-label={tx("sessions.venuePicker.backToResults")}
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Scrollable body */}
      <div className="flex-1 overflow-y-auto px-4 py-4 pb-[calc(env(safe-area-inset-bottom)+7rem)] space-y-4">
        {isLoading ? (
          <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4 flex items-start gap-3">
            <div className="h-16 w-16 rounded-2xl bg-white/10 shrink-0" />
            <div className="flex-1 min-w-0 space-y-2">
              <div className="h-4 w-3/4 rounded bg-white/10" />
              <div className="h-3 w-1/2 rounded bg-white/10" />
              <div className="h-3 w-2/5 rounded bg-white/10" />
              <span className="sr-only">{tx("sessions.venuePicker.loadingDetails")}</span>
            </div>
          </div>
        ) : (
          <>
            {/* Premium selected venue card */}
            <div
              className="rounded-3xl border border-emerald-core/40 bg-gradient-to-br from-emerald-core/[0.10] via-emerald-core/[0.04] to-transparent p-4"
              data-testid="venue-picker-confirm-hero"
            >
              <div className="flex items-start gap-3">
                <div
                  className="relative h-16 w-16 rounded-2xl shrink-0 overflow-hidden bg-gradient-to-br from-emerald-core/30 to-emerald-core/5 grid place-items-center"
                  data-testid="venue-picker-confirm-thumb"
                >
                  <VenueThumb
                    src={imageUrl}
                    alt={tx("sessions.venuePicker.venueImageAlt", { name: name || initial.name })}
                    className="h-full w-full rounded-2xl"
                    fallbackIconClassName="h-7 w-7"
                    testId="venue-picker-confirm-thumb-media"
                  />
                  <span
                    aria-hidden
                    className="absolute -bottom-0.5 -right-0.5 h-5 w-5 rounded-full bg-emerald-core grid place-items-center border-2 border-[hsl(var(--background))]"
                  >
                    <CheckCircle2 className="h-3 w-3 text-black" />
                  </span>
                </div>
                <div className="flex-1 min-w-0">
                  <h2
                    id={headingId}
                    className="text-base font-semibold text-foreground leading-tight truncate"
                  >
                    {name || initial.name}
                  </h2>
                  <p className="mt-1 text-[12px] text-muted-foreground truncate">{locationLine}</p>
                  {distanceLine && (
                    <p className="mt-1.5 text-[12px] text-emerald-glow">{distanceLine}</p>
                  )}
                </div>
              </div>

              {/* Social proof / trust chips. We derive purely from fields
                  already on the result; chips with no signal are skipped
                  rather than rendered as zeros. The two-chip fallback below
                  guarantees the slot is never empty. */}
              <div
                className="mt-3 flex flex-wrap gap-1.5"
                data-testid="venue-picker-confirm-social"
              >
                {(initial as any).verified ? (
                  <span className="inline-flex items-center gap-1 text-[10px] uppercase tracking-wider px-2 py-1 rounded-full bg-emerald-core/15 text-emerald-glow">
                    <BadgeCheck className="h-2.5 w-2.5" /> Verified Venue
                  </span>
                ) : null}
                {Number((initial as any).favorite_count ?? 0) >= 5 ? (
                  <span className="inline-flex items-center gap-1 text-[10px] uppercase tracking-wider px-2 py-1 rounded-full bg-rose-400/10 text-rose-300">
                    <Heart className="h-2.5 w-2.5" /> Community Favourite
                  </span>
                ) : null}
                {Number((initial as any).recent_session_count ?? 0) >= 3 ? (
                  <span className="inline-flex items-center gap-1 text-[10px] uppercase tracking-wider px-2 py-1 rounded-full bg-orange-400/10 text-orange-300">
                    <Flame className="h-2.5 w-2.5" /> Trending This Week
                  </span>
                ) : null}
                {Number((initial as any).session_count ?? 0) > 0 ? (
                  <span className="inline-flex items-center gap-1 text-[10px] uppercase tracking-wider px-2 py-1 rounded-full bg-white/[0.06] text-foreground">
                    <Activity className="h-2.5 w-2.5 text-emerald-core" />{" "}
                    {Number((initial as any).session_count)} hosted
                  </span>
                ) : null}
                {Number((initial as any).attendance_count ?? 0) > 0 ? (
                  <span className="inline-flex items-center gap-1 text-[10px] uppercase tracking-wider px-2 py-1 rounded-full bg-white/[0.06] text-foreground">
                    <Users className="h-2.5 w-2.5 text-emerald-core" />{" "}
                    {Number((initial as any).attendance_count)} attendance records
                  </span>
                ) : null}
                {/* Fallback when no real signals exist yet — keep the slot
                    populated so the card never looks empty. */}
                {!(initial as any).verified &&
                Number((initial as any).favorite_count ?? 0) < 5 &&
                Number((initial as any).recent_session_count ?? 0) < 3 &&
                Number((initial as any).session_count ?? 0) <= 0 &&
                Number((initial as any).attendance_count ?? 0) <= 0 ? (
                  <>
                    <span className="inline-flex items-center gap-1 text-[10px] uppercase tracking-wider px-2 py-1 rounded-full bg-amber-300/10 text-amber-300">
                      <DiamondIcon className="h-2.5 w-2.5" still /> New on ILWIR
                    </span>
                    <span className="inline-flex items-center gap-1 text-[10px] uppercase tracking-wider px-2 py-1 rounded-full bg-sky-300/10 text-sky-300">
                      <Globe className="h-2.5 w-2.5" /> Public listing
                    </span>
                  </>
                ) : null}
              </div>

              <div className="mt-3 flex items-center gap-2">
                <a
                  href={mapsLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 h-11 rounded-xl border border-white/10 bg-white/[0.03] hover:bg-white/[0.06] text-[12px] font-medium inline-flex items-center justify-center gap-1.5 text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow/70"
                >
                  <ExternalLink className="h-3.5 w-3.5" /> Open in Google Maps
                </a>
                <button
                  onClick={onCancel}
                  disabled={saving}
                  className="h-11 px-4 rounded-xl border border-white/10 hover:bg-white/5 text-[12px] font-medium text-foreground disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow/70"
                  aria-label={tx("sessions.venuePicker.changeVenue")}
                >
                  Change
                </button>
              </div>
            </div>

            {/* Nearby similar venues — quick-switch tiles, plus a no-dead-end
                limited state when the recommendation engine has little nearby. */}
            {similar && similar.length >= 2 && onPickSimilar ? (
              <section
                data-testid="venue-picker-similar-nearby"
                aria-label={tx("sessions.venuePicker.similarVenuesAria")}
                className="space-y-2"
              >
                <header className="flex items-baseline justify-between px-1">
                  <h3 className="text-[12px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                    {tx("sessions.venuePicker.similarNearby")}
                  </h3>
                  <span className="text-[10px] text-muted-foreground">
                    {tx("sessions.venuePicker.tapToSwitch")}
                  </span>
                </header>
                <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  {similar.slice(0, 3).map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      data-testid="venue-picker-similar-tile"
                      onClick={() => onPickSimilar(v)}
                      disabled={saving}
                      aria-label={tx("sessions.venuePicker.switchTo", { name: v.name })}
                      className="shrink-0 w-[180px] text-left rounded-2xl border border-white/10 bg-white/[0.03] hover:bg-white/[0.06] active:scale-[0.99] p-2.5 transition disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow/70"
                    >
                      <div className="flex items-center gap-2">
                        <VenueThumb
                          src={pickVenueImage(v as unknown as Record<string, unknown>)}
                          alt={tx("sessions.venuePicker.venueImageAlt", { name: v.name })}
                          className="h-10 w-10 rounded-xl"
                          testId="venue-picker-similar-thumb"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="text-[12px] font-medium text-foreground truncate">
                            {v.name}
                          </div>
                          <div className="text-[10px] text-muted-foreground truncate">
                            {v.city ?? v.address ?? "Nearby"}
                          </div>
                        </div>
                      </div>
                      <div className="mt-2 flex items-center justify-between text-[10px]">
                        <span className="text-emerald-glow font-medium">
                          {formatDistance((v as any).distance_km ?? null) ?? "—"}
                        </span>
                        {v.verified ? (
                          <span className="inline-flex items-center gap-0.5 text-emerald-glow">
                            <BadgeCheck className="h-2.5 w-2.5" /> Verified
                          </span>
                        ) : Number((v as any).recent_session_count ?? 0) >= 3 ? (
                          <span className="inline-flex items-center gap-0.5 text-orange-300">
                            <Flame className="h-2.5 w-2.5" /> Trending
                          </span>
                        ) : null}
                      </div>
                    </button>
                  ))}
                </div>
              </section>
            ) : (
              <section
                data-testid="venue-picker-similar-empty"
                aria-label={
                  similar && similar.length === 1
                    ? tx("sessions.venuePicker.similarLimited")
                    : tx("sessions.venuePicker.similarNone")
                }
                className="rounded-2xl border border-dashed border-white/10 bg-white/[0.02] px-3 py-3 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-[12px] font-medium text-foreground">
                    {similar && similar.length === 1
                      ? tx("sessions.venuePicker.altLimited")
                      : tx("sessions.venuePicker.altNone")}
                  </div>
                  <div className="text-[11px] text-muted-foreground truncate">
                    {similar && similar.length === 1
                      ? tx("sessions.venuePicker.altOneHint")
                      : tx("sessions.venuePicker.altConfirmHint")}
                  </div>
                </div>
                {similar && similar.length === 1 && onPickSimilar ? (
                  <button
                    type="button"
                    onClick={() => onPickSimilar(similar[0])}
                    data-testid="venue-picker-similar-limited-switch"
                    disabled={saving}
                    className="shrink-0 h-10 max-w-[120px] truncate px-3 rounded-lg border border-emerald-core/30 bg-emerald-core/[0.08] text-[11px] font-medium text-emerald-glow disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow/70"
                  >
                    {tx("sessions.venuePicker.switchLabel")}
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={onCancel}
                  data-testid="venue-picker-similar-empty-search"
                  disabled={saving}
                  className="shrink-0 h-10 px-3 rounded-lg border border-white/10 bg-white/[0.04] hover:bg-white/[0.08] text-[11px] font-medium text-foreground disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow/70"
                >
                  {tx("sessions.venuePicker.keepSearching")}
                </button>
              </section>
            )}

            <details
              ref={editDetailsRef}
              data-testid="venue-picker-confirm-edit-details"
              className="group rounded-2xl border border-white/10 bg-white/[0.02] open:bg-white/[0.03]"
            >
              <summary className="list-none cursor-pointer px-4 py-3 flex items-center justify-between text-[13px] text-foreground">
                <span className="font-medium">{tx("sessions.venuePicker.fixVenueName")}</span>
                <span className="text-[11px] text-muted-foreground">
                  {tx("sessions.venuePicker.optional")}
                </span>
              </summary>
              <div className="px-4 pb-4 space-y-2">
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={tx("sessions.venuePicker.venueName")}
                  className="premium-input w-full"
                  aria-label={tx("sessions.venuePicker.venueName")}
                />
                <input
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Address"
                  className="premium-input w-full"
                  aria-label={tx("sessions.venuePicker.addressLabel")}
                />
                <input
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder={tx("sessions.venuePicker.cityLabel")}
                  className="premium-input w-full"
                  aria-label={tx("sessions.venuePicker.cityLabel")}
                />
              </div>
            </details>

            <details className="group rounded-2xl border border-white/5 bg-transparent">
              <summary className="list-none cursor-pointer px-4 py-2.5 flex items-center justify-between text-[11px] uppercase tracking-wider text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow/70">
                <span>{tx("sessions.venuePicker.advancedDetails")}</span>
                <span className="text-[10px] normal-case tracking-normal">
                  {tx("sessions.venuePicker.optional")}
                </span>
              </summary>
              <div className="px-4 pb-4 space-y-2">
                <input
                  value={mapsLink}
                  onChange={(e) => setMapsLink(e.target.value)}
                  placeholder={tx("sessions.venuePicker.mapsLink")}
                  className="premium-input w-full text-[12px]"
                  aria-label={tx("sessions.venuePicker.mapsLink")}
                />
                <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                  <span>
                    {tx("sessions.venuePicker.coordinatesLabel")} {initial.lat.toFixed(5)},{" "}
                    {initial.lng.toFixed(5)}
                  </span>
                  <a
                    href={osmLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-emerald-core hover:text-emerald-300"
                  >
                    {tx("sessions.venuePicker.viewOnOsm")} <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              </div>
            </details>
          </>
        )}
      </div>

      {/* Inline save error — shown only after a Confirm attempt fails. We
          intentionally do NOT toast: keeping the message anchored above the
          sticky bar preserves context (edits, hero, social proof) and lets
          the user Retry without losing their work. */}
      {saveError ? (
        <div
          data-testid="venue-picker-confirm-error"
          role="alert"
          aria-live="assertive"
          className="mx-4 mb-2 rounded-2xl border border-rose-400/40 bg-rose-400/[0.08] px-3 py-2.5 text-[12px]"
        >
          <div className="flex items-start gap-2">
            <div className="h-7 w-7 rounded-full bg-rose-400/15 grid place-items-center shrink-0">
              <X className="h-3.5 w-3.5 text-rose-300" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="font-semibold text-rose-200">
                {humanizeSaveError(saveError, tx).title}
              </div>
              <div className="text-[11px] text-rose-200/80 mt-0.5">
                {humanizeSaveError(saveError, tx).hint}
              </div>
              <div className="mt-2 flex items-center gap-2">
                <button
                  type="button"
                  data-testid="venue-picker-confirm-retry"
                  onClick={() => {
                    track("venues.web_save_retry_clicked", {
                      reason: humanizeSaveError(saveError, tx).title,
                    });
                    onClearError?.();
                    submit();
                  }}
                  disabled={saving}
                  aria-busy={saving}
                  aria-disabled={saving}
                  aria-label={
                    saving
                      ? tx("sessions.venuePicker.retryingSave")
                      : tx("sessions.venuePicker.retrySave")
                  }
                  className="h-7 px-3 rounded-lg bg-rose-300 text-rose-950 text-[11px] font-semibold disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-200"
                >
                  {saving
                    ? tx("sessions.venuePicker.retryingEllipsis")
                    : tx("sessions.venuePicker.retryLabel")}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClearError?.();
                    const el = editDetailsRef.current;
                    if (el) el.open = true;
                  }}
                  className="h-7 px-2 rounded-lg text-[11px] font-medium text-rose-200/90 hover:text-rose-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-300/60"
                >
                  {tx("sessions.venuePicker.editDetails")}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {/* Sticky confirmation bar */}
      <div
        className="sticky bottom-0 z-10 px-4 pt-3 pb-[calc(env(safe-area-inset-bottom,0px)+1rem)] bg-gradient-onyx border-t border-white/10"
        role="group"
        aria-label={tx("sessions.venuePicker.confirmActions")}
      >
        <div className="mb-2 flex items-center justify-between text-[11px]">
          <span className="text-muted-foreground truncate pr-2">
            Selected: <span className="text-foreground font-medium">{name || initial.name}</span>
          </span>
          <button
            type="button"
            onClick={onCancel}
            disabled={saving}
            aria-label={tx("sessions.venuePicker.changeSelected")}
            className="text-emerald-glow hover:text-emerald-core disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-core/60 rounded"
          >
            Change
          </button>
        </div>
        <button
          ref={ctaRef}
          type="button"
          onClick={submit}
          disabled={saving || isLoading}
          aria-busy={saving}
          aria-disabled={saving || isLoading}
          data-testid="venue-picker-confirm-cta"
          aria-label={
            saving
              ? tx("sessions.venuePicker.savingVenue")
              : tx("sessions.venuePicker.confirmVenueWithName", { name: name || initial.name })
          }
          className="w-full h-12 rounded-2xl bg-gradient-emerald text-sm font-semibold text-black flex items-center justify-center gap-2 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow/70"
        >
          {saving ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          ) : (
            <CheckCircle2 className="h-4 w-4" aria-hidden />
          )}
          {saving
            ? tx("sessions.venuePicker.savingVenueEllipsis")
            : tx("sessions.venuePicker.confirmVenue")}
        </button>
      </div>
    </motion.div>
  );
}

/* PinDropPanel + embedded VenueMapPicker were removed in the premium
 * redesign. Drop-pin now lives at the fullscreen /sessions/new/pin route,
 * so the sheet never mounts a map. Do NOT re-introduce an inline map
 * here — it violates the "no embedded map until user opts in" contract
 * (covered by e2e/venue-picker-no-embedded-map.spec.ts). */
