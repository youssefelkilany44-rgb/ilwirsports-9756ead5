import { createFileRoute, Link, useNavigate, redirect } from "@tanstack/react-router";
import { buildHubHead, SESSIONS_FAQ } from "@/lib/seo-hub-head";
import { HubFaq } from "@/components/seo/HubFaq";
import { authBoot } from "@/lib/auth-boot";
import { FeatureGate } from "@/components/feature/FeatureGate";
import { useSportsCatalog } from "@/hooks/use-sports-catalog";
import { formatSessionRange } from "@/lib/format-datetime";
import { useEffect, useDeferredValue, useMemo, useRef, useState } from "react";
import { useAuth } from "@/lib/auth";
import { useQuery, useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import {
  loadPersistedSessionsState,
  savePersistedSessionsState,
  DEFAULT_PERSISTED,
} from "@/lib/sessions-filter-persistence";
import { PremiumSessionSkeleton } from "@/components/sessions/PremiumSessionSkeleton";
import { EmptyState } from "@/components/ui/empty-state";
import { CalendarOff, Filter as FilterIcon } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { useWindowVirtualizer } from "@tanstack/react-virtual";
import { motion, LayoutGroup, AnimatePresence } from "framer-motion";
import { useDebounce } from "@/hooks/use-debounce";
import { useAskPillAboveFab } from "@/hooks/use-ask-pill-above-fab";
import { Search, MapPinned, Loader2, X as XIcon } from "lucide-react";
import { Segmented } from "@/components/ui/ilwir/Segmented";
import { cn } from "@/lib/utils";
import { APP_ORIGIN } from "@/lib/routes";
import { copyTextWithFallback } from "@/lib/clipboard";
import { buildReviewWhatsAppMessage } from "@/lib/session-review/copy";

import { listNearbySessions, listSessionCities } from "@/lib/sessions.functions";
import { sessionsCityLabel, SESSIONS_DATE_OPTIONS } from "@/lib/sessions-city-labels";
import { listMySessionsGrouped } from "@/lib/sessions-mine.functions";
import { useGeoStore } from "@/lib/geo";
import { useDiscoveryOrigin, useDiscoveryMode } from "@/lib/discovery-origin";
import { useDistanceStore } from "@/lib/distance";
import { supabase } from "@/integrations/supabase/client";
import { safeSubscribe, safeRemoveChannel } from "@/integrations/supabase/safe-channel";
import { currentUserId } from "@/lib/current-user";
import { useUserId } from "@/hooks/use-user-id";
import { isActorChangedError, readForSessionActor } from "@/lib/session-query-actor";
import { deriveMineList, deriveNearbyList, shouldOfferRadiusRecovery } from "@/lib/sessions-list-derive";
import { nextSessionSeriesBoundary, singleVisibleSeriesOccurrence } from "@/lib/session-series-visibility";
import {
  captureScrollAnchorId,
  findScrollAnchorIndex,
  readScrollAnchor,
  writeScrollAnchor,
} from "@/lib/sessions-scroll-anchor";
import { useScrollFps } from "@/lib/perf";
import { useIsAuthLapsed } from "@/lib/auth-lapse";
import { AuthLapseEmpty } from "@/components/AuthLapseEmpty";

/** 021 FR-008 — the radii the recovery control may step through. */
const RADIUS_STEPS = [10, 25, 50, 100, 250, 500] as const;

/** The next wider radius, or the widest one. Pure, so both the parent and the
 *  empty-state control agree on what "Widen" means. */
export function nextRadius(current: number): number {
  return RADIUS_STEPS.find((step) => step > current) ?? RADIUS_STEPS[RADIUS_STEPS.length - 1];
}
import { PremiumSessionCard } from "@/components/cards/PremiumSessionCard";
import { SessionChatShortcut } from "@/components/sessions/SessionChatShortcut";
import { useSessionsUnread } from "@/lib/session-unread";
import {
  SessionsFilterSheet,
  DEFAULT_FILTERS,
  activeFilterCount,
  type SessionsFilterValues,
} from "@/components/sessions/SessionsFilterSheet";
import { SessionsCreateFab } from "@/components/sessions/SessionsCreateFab";
import { HostSessionCta, HostSessionPill } from "@/components/sessions/HostSessionCta";
import { HostingBadge } from "@/components/sessions/HostingBadge";
import { PersonalMotivation } from "@/components/PersonalMotivation";
import { SessionBadgeLegend } from "@/components/sessions/SessionBadgeLegend";
import { GoldenWeekTeaser } from "@/components/sessions/GoldenWeekTeaser";
import { useVenueBadgeFallbackHint } from "@/lib/venue-badge-hint";
import { ReportingErrorBoundary } from "@/components/ReportingErrorBoundary";
import { navLog } from "@/lib/nav-log";
import { MembershipInlineBanner } from "@/components/membership/MembershipEntry";
import { installManageSessionHydrationProbe } from "@/lib/debug/manage-session-log";
import { useI18n } from "@/lib/i18n";
import { sportDisplayName } from "@/lib/i18n/domains/sports";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";

installManageSessionHydrationProbe("route:_tabs.sessions");

// Coalesces unfiltered `sessions` UPDATE events (lock/status) into one patch.
const SESSIONS_LIST_UPDATE_DEBOUNCE_MS = 3_000;

export const Route = createFileRoute("/_tabs/sessions")({
  validateSearch: (
    s: Record<string, unknown>,
  ): {
    highlight?: string;
    tab?: string;
    sub?: string;
    filter?: string;
    sport?: string;
    skill?: string;
    gender?: string;
    tag?: string;
    fee?: string;
    when?: string;
    city?: string;
    q?: string;
    visibility?: string;
  } => {
    const pick = (k: string) => (typeof s[k] === "string" ? (s[k] as string) : undefined);
    return {
      highlight: pick("highlight"),
      tab: pick("tab"),
      sub: pick("sub"),
      filter: pick("filter"),
      sport: pick("sport"),
      skill: pick("skill"),
      gender: pick("gender"),
      tag: pick("tag"),
      fee: pick("fee"),
      when: pick("when"),
      city: pick("city"),
      q: pick("q"),
      visibility: pick("visibility"),
    };
  },
  beforeLoad: async ({ search, location }) => {
    // S-U03: Route loader auth decision.
    // Public nearby sessions discovery is fully readable anonymously.
    // Direct navigation to "My Sessions" tab requires authentication.
    if (search.tab === "mine") {
      // The session lives in localStorage: on the server every visitor looks
      // signed out, so a signed-in player's direct load of ?tab=mine bounced to
      // /login (live 2026-10-12). Decide in the browser; SessionsPage
      // re-checks after hydration for the case beforeLoad did not run.
      if (typeof window === "undefined") return;
      const { user } = authBoot.getState();
      if (!user && !authBoot.hasOptimisticUser()) {
        await authBoot.ready();
        if (!authBoot.getState().user) {
          throw redirect({
            to: "/login",
            search: { redirect: location.href } as never,
          });
        }
      }
    }
  },
  // Spec 016 FR-016-30/31: full hub head + Breadcrumb + FAQPage (AEO).
  head: () =>
    buildHubHead({
      path: "/sessions",
      name: "Sessions",
      title: "Sports sessions near you — ILWIR",
      description:
        "Discover nearby sports sessions, join open matches, and host your own games with verified players across football, futsal, padel and more.",
      ogDescription:
        "Find and join nearby sports sessions or host your own — football, futsal, padel and more, with verified players.",
      faq: SESSIONS_FAQ,
    }),
  component: () => (
    <FeatureGate feature="sessions">
      <ReportingErrorBoundary
        source="sessions-tab"
        fallback={({ error, reset }) => <SessionsErrorFallback error={error} reset={reset} />}
      >
        <SessionsPage />
        <SessionsHubFaq />
      </ReportingErrorBoundary>
    </FeatureGate>
  ),
});

function SessionsHubFaq() {
  const { t } = useI18n();
  const items = [
    { question: t("sessions.faq.q1"), answer: t("sessions.faq.a1") },
    { question: t("sessions.faq.q2"), answer: t("sessions.faq.a2") },
    { question: t("sessions.faq.q3"), answer: t("sessions.faq.a3") },
  ];
  return <HubFaq items={items} heading={t("sessions.faq.heading")} />;
}

function SessionsErrorFallback({ error, reset }: { error: Error; reset: () => void }) {
  const { t } = useI18n();
  return (
    <section
      role="alert"
      aria-live="assertive"
      className="mx-auto flex max-w-screen-sm flex-col items-center gap-4 px-6 py-16 text-center"
    >
      <h2 className="text-lg font-semibold text-pearl">{t("sessions.errorTitle")}</h2>
      <p className="max-w-xs text-sm text-mist">{t("sessions.errorBody")}</p>
      <pre className="max-w-full overflow-hidden text-[10px] text-mist">{error.message}</pre>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={reset}
          className="rounded-full bg-pearl px-4 py-2 text-xs font-semibold uppercase tracking-[0.2em] text-onyx"
        >
          {t("sessions.action.tryAgain")}
        </button>
        <Link
          to="/"
          className="rounded-full border border-pearl/30 px-4 py-2 text-xs font-semibold uppercase tracking-[0.2em] text-pearl"
        >
          {t("sessions.goHome")}
        </Link>
      </div>
    </section>
  );
}

const MINE_SUBS = [
  { value: "active" as const, label: "sessions.sub.active" },
  { value: "hosting" as const, label: "sessions.sub.hosting" },
  { value: "history" as const, label: "sessions.sub.history" },
];
type PrimaryTab = "mine" | "nearby";
type MineSub = "active" | "hosting" | "history";
type NearbySub = "nearby" | "trending";

/**
 * Discovery is "loading" until auth has resolved, not "empty". The nearby
 * query is disabled while `viewerId === undefined` (always the case during
 * SSR), and a disabled query reports isLoading=false, so the server HTML said
 * "No sessions in your area yet" to every visitor and crawler, and the client
 * (auth already resolved) rendered skeletons instead: React #418 (2026-10-12).
 */
export function isDiscoveryLoading(queryLoading: boolean, viewerId: string | null | undefined): boolean {
  return queryLoading || viewerId === undefined;
}

function SessionsPage() {
  const viewerId = useUserId();
  const { t, locale } = useI18n();
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/sessions" });
  const { highlight, sport: sportSlug, skill: skillFromUrl, gender: genderFromUrl, tag } = search;

  // Shared floating-action layout policy: the compact sessions FAB occupies
  // the standard action zone, so lift the global Ask pill above it.
  useAskPillAboveFab();

  // Unified mode model: nearby | trending | mine
  const primaryTab: PrimaryTab = search.tab === "mine" ? "mine" : "nearby";
  const isMineTab = primaryTab === "mine";
  // Hydration path of the ?tab=mine guard (beforeLoad skips it on the server).
  const { authConfirmed: mineAuthConfirmed, user: mineAuthUser } = useAuth();
  useEffect(() => {
    if (isMineTab && mineAuthConfirmed && !mineAuthUser) {
      void navigate({ to: "/login", search: { redirect: window.location.pathname + window.location.search } as never });
    }
  }, [isMineTab, mineAuthConfirmed, mineAuthUser, navigate]);
  const subTab: MineSub | NearbySub = isMineTab
    ? ((["active", "hosting", "history"] as const).find((v) => v === search.sub) ?? "active")
    : (search.sub === "trending" ? "trending" : "nearby");

  // T020 (PD D11-F1b) — the tab's VISIBLE state is `primaryTab` / `subTab`
  // above. The pill's aria-selected, its layoutId and the mode tabs all read
  // those directly, so a click still paints on the next frame exactly as it
  // always did.
  //
  // Everything EXPENSIVE reads the deferred copy instead: re-filtering and
  // re-sorting every page, rebuilding the map pins, and the AnimatePresence
  // key that remounts the list. Those used to run inside the click's own
  // render, so the paint waited for all of it — that is the 1 s INP.
  //
  // This is deliberately NOT a debounce. A debounce would delay the visible
  // switch, which is the failure the task names as Wrong. Nothing about what
  // the player SEES changes; only when the heavy work runs.
  //
  // A single primitive string, not an object: useDeferredValue compares with
  // Object.is, so a fresh object literal every render would never settle.
  const listMode = `${primaryTab}:${subTab}`;
  const deferredListMode = useDeferredValue(listMode);
  const deferredIsMineTab = deferredListMode.startsWith("mine:");
  const deferredSubTab = deferredListMode.slice(
    deferredListMode.indexOf(":") + 1,
  ) as MineSub | NearbySub;

  const handleSelectMode = (mode: "nearby" | "trending" | "mine") => {
    if (mode === "mine") {
      void navigate({
        search: (prev: any) => ({ ...prev, tab: "mine", sub: prev.tab === "mine" && ["active", "hosting", "history"].includes(prev.sub) ? prev.sub : "active" }),
        replace: true,
        resetScroll: false,
      });
    } else if (mode === "trending") {
      void navigate({
        search: (prev: any) => ({ ...prev, tab: undefined, sub: "trending" }),
        replace: true,
        resetScroll: false,
      });
    } else {
      void navigate({
        search: (prev: any) => ({ ...prev, tab: undefined, sub: undefined }),
        replace: true,
        resetScroll: false,
      });
    }
  };

  const setSubTab = (t: string) => {
    void navigate({
      search: (prev: any) => ({ ...prev, sub: t }),
      replace: true,
      resetScroll: false,
    });
  };

  // SSR and the first client render must agree. Reading localStorage in
  // this render causes React #418 when a returning player saved non-default
  // filters. Restore after hydration without sacrificing URL precedence.
  const initial = useMemo(() => {
    const persisted = DEFAULT_PERSISTED;
    return {
      fee: ((["any", "free", "paid"] as const).find((v) => v === search.fee) ?? persisted.fee) as
        | "any"
        | "free"
        | "paid",
      when: ((["any", "today", "tomorrow", "week"] as const).find((v) => v === search.when) ??
        persisted.when) as "any" | "today" | "tomorrow" | "week",
      city: typeof search.city === "string" ? search.city : persisted.city,
      query: typeof search.q === "string" ? search.q : persisted.query,
      filters: {
        ...persisted.filters,
        ...(search.skill && ["beginner", "intermediate", "advanced", "pro"].includes(search.skill)
          ? { skill: search.skill as any }
          : {}),
        ...(search.gender && ["male", "female", "any"].includes(search.gender)
          ? { gender: search.gender as any }
          : {}),
        ...(search.visibility && ["public", "club", "any"].includes(search.visibility)
          ? { visibility: search.visibility as any }
          : {}),
      },
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const geo = useGeoStore();
  const origin = useDiscoveryOrigin();
  const setDiscoveryMode = useDiscoveryMode((s) => s.setMode);
  const [sportId, setSportId] = useState<string | null>(null);
  const [fee, setFee] = useState<"any" | "free" | "paid">(initial.fee);
  const [when, setWhen] = useState<"any" | "today" | "tomorrow" | "week">(initial.when);
  const [city, setCity] = useState<string>(initial.city);
  const [filters, setFilters] = useState<SessionsFilterValues>(initial.filters);
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [query, setQuery] = useState(initial.query);
  const [filtersHydrated, setFiltersHydrated] = useState(false);
  useEffect(() => {
    const persisted = loadPersistedSessionsState();
    setFee(((["any", "free", "paid"] as const).find((v) => v === search.fee) ??
      persisted.fee) as "any" | "free" | "paid");
    setWhen(((["any", "today", "tomorrow", "week"] as const).find((v) => v === search.when) ??
      persisted.when) as "any" | "today" | "tomorrow" | "week");
    setCity(typeof search.city === "string" ? search.city : persisted.city);
    setQuery(typeof search.q === "string" ? search.q : persisted.query);
    setFilters({
      ...persisted.filters,
      ...(search.skill && ["beginner", "intermediate", "advanced", "pro"].includes(search.skill)
        ? { skill: search.skill as SessionsFilterValues["skill"] }
        : {}),
      ...(search.gender && ["male", "female", "any"].includes(search.gender)
        ? { gender: search.gender as SessionsFilterValues["gender"] }
        : {}),
      ...(search.visibility && ["public", "club", "any"].includes(search.visibility)
        ? { visibility: search.visibility as SessionsFilterValues["visibility"] }
        : {}),
    });
    setFiltersHydrated(true);
    // URL already belongs to the current mount. Restore exactly once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const debouncedQuery = useDebounce(query, 300);
  // Hydration guard: the "hosting" sort below reads `Date.now()` to float
  // live sessions to the top. That value differs between SSR and the first
  // client render, which flips the sort order and produces React error #418
  // (hydration mismatch). Render the SSR-stable order first (start_at only)
  // and re-sort once mounted. The hydrated visual result is identical to the
  // previous client behaviour.
  const [mounted, setMounted] = useState(false);
  const [seriesVisibilityNow, setSeriesVisibilityNow] = useState<number | null>(null);
  useEffect(() => { setMounted(true); setSeriesVisibilityNow(Date.now()); }, []);
  const distancePrefs = useDistanceStore();
  const highlightRef = useRef<HTMLDivElement | null>(null);
  const didMountFilterSyncRef = useRef(false);

  // Persist filter state across navigation + refresh:
  //  - localStorage holds the full advanced filter object
  //  - URL holds the shareable subset so a copied link reproduces the view
  //
  // Hardening: this effect MUST NEVER replace-navigate on initial mount or
  // while the user is in the middle of leaving /sessions. A stray replace
  // back to /sessions during tab-switch caused the post-login "frozen tabs"
  // bug. We bail out unless (a) we've mounted at least once AND (b) the
  // browser location is still /sessions at the exact moment we navigate AND
  // (c) the search has actually changed.
  useEffect(() => {
    if (!filtersHydrated) return;
    savePersistedSessionsState({ filters, fee, when, city, query, showMap: false });
    if (typeof window === "undefined") return;
    if (!didMountFilterSyncRef.current) {
      didMountFilterSyncRef.current = true;
      navLog("sessions", "filter-sync mount (no nav)");
      return;
    }
    if (window.location.pathname !== "/sessions") {
      navLog("sessions", "filter-sync skipped (left /sessions)", {
        path: window.location.pathname,
      });
      return;
    }
    const next: Record<string, string | undefined> = {
      ...search,
      fee: fee === "any" ? undefined : fee,
      when: when === "any" ? undefined : when,
      city: city || undefined,
      q: query ? query : undefined,
      skill: filters.skill === "any" ? undefined : filters.skill,
      gender: filters.gender === "any" ? undefined : filters.gender,
      visibility: filters.visibility === "any" ? undefined : filters.visibility,
    };
    Object.keys(next).forEach((k) => next[k] === undefined && delete next[k]);
    const current = new URLSearchParams(window.location.search);
    const currentComparable: Record<string, string> = {};
    current.forEach((value, key) => {
      currentComparable[key] = value;
    });
    if (JSON.stringify(currentComparable) === JSON.stringify(next)) return;
    // Re-check synchronously right before navigating — guards against the
    // race where another navigation has already pushed us off /sessions.
    if (window.location.pathname !== "/sessions") return;
    navLog("sessions", "filter-sync replace-navigate", next);
    void navigate({ search: next as any, replace: true, resetScroll: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filtersHydrated, filters, fee, when, city, query]);

  // Mirror the sheet's distance display picks into the global distance store
  // so cards format their distance the same way.
  useEffect(() => {
    if (distancePrefs.unit !== filters.distanceUnit) distancePrefs.setUnit(filters.distanceUnit);
    if (distancePrefs.precision !== filters.distancePrecision)
      distancePrefs.setPrecision(filters.distancePrecision);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters.distanceUnit, filters.distancePrecision]);

  // Only what the route itself reads. The list derivation takes `filters`
  // wholesale, so a new field on the filter sheet reaches it without this
  // line having to change.
  const { gender, radiusKm, sortMode } = filters;
  // 021 FR-008 — "Show all distances" removes ONLY the distance filter. Every
  // other filter stays exactly as the visitor set it.
  const [ignoreRadius, setIgnoreRadius] = useState(false);
  // R192's automatic widen is for an untouched default view only. Once the
  // visitor applies the filter sheet, their chosen radius must win: auto-
  // widening a 5 km request back to every distance silently undid the filter.
  const radiusChosenRef = useRef(false);
  const effectiveIgnoreRadius = ignoreRadius || origin.source === "unknown";
  const setGender = (v: SessionsFilterValues["gender"]) => setFilters((p) => ({ ...p, gender: v }));
  const handleFilterChange = (next: SessionsFilterValues) => {
    radiusChosenRef.current = true;
    setFilters(next);
  };
  const activeAdvanced = activeFilterCount(filters);
  const qc = useQueryClient();

  useEffect(() => {
    // A cached coordinate must be refreshed, not permanently treated as GPS.
    // Avoid re-request loops: the store records lastRequestedAt immediately.
    if (geo.status === "idle" || (geo.fromCache && geo.lastRequestedAt == null)) geo.request();
  }, [geo]);

  const { data: sports } = useSportsCatalog({ allowedOnly: true });

  // Apply incoming "Start matching" filters from a tapped card.
  useEffect(() => {
    if (sportSlug && sports?.length) {
      const found = sports.find((s) => s.slug === sportSlug || s.name === sportSlug);
      if (found) setSportId(found.id);
    }
  }, [sportSlug, sports]);
  useEffect(() => {
    if (skillFromUrl && ["beginner", "intermediate", "advanced", "pro"].includes(skillFromUrl)) {
      setFilters((p) => ({ ...p, skill: skillFromUrl as any }));
    }
  }, [skillFromUrl]);
  useEffect(() => {
    if (genderFromUrl && ["male", "female"].includes(genderFromUrl)) {
      setGender(genderFromUrl as any);
    }
  }, [genderFromUrl]);
  useEffect(() => {
    if (tag && !query) setQuery(tag);
  }, [tag]); // eslint-disable-line react-hooks/exhaustive-deps

  const fetchNearby = useServerFn(listNearbySessions);
  const fetchSessionCities = useServerFn(listSessionCities);
  const { data: sessionCitiesData } = useQuery({
    queryKey: ["session-cities"],
    queryFn: () => fetchSessionCities({ data: {} }),
    staleTime: 5 * 60 * 1000,
  });
  const cityOptions = ((sessionCitiesData as any)?.cities ?? []) as Array<{
    city: string;
    count: number;
  }>;
  const lapsed = useIsAuthLapsed();
  const {
    data,
    isLoading,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isError: nearbyIsError,
    error: nearbyError,
    refetch: refetchNearby,
  } = useInfiniteQuery({
    queryKey: [
      "nearby-sessions",
      viewerId,
      { sportId, fee, when, city, query: debouncedQuery, radiusKm, ignoreRadius: effectiveIgnoreRadius, lat: origin.lat, lng: origin.lng },
    ],
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }) => {
      const { isAuthError } = await import("@/lib/query-client");
      const { markAuthLapse, isAuthLapsed } = await import("@/lib/auth-lapse");
      if (isAuthLapsed()) return { items: [], nextCursor: null };
      try {
        return ((await readForSessionActor(viewerId ?? null, () => fetchNearby({
          data: {
            lat: origin.lat,
            lng: origin.lng,
            radius_km: radiusKm,
            ignore_radius: effectiveIgnoreRadius,
            sport_id: sportId,
            fee,
            when,
            city: city || null,
            query: debouncedQuery || null,
            limit: 30,
            cursor: pageParam,
          },
        }))) as any) ?? { items: [], nextCursor: null };
      } catch (err) {
        if (isAuthError(err)) {
          if (authBoot.getState().user) {
            markAuthLapse();
          }
          return { items: [], nextCursor: null };
        }
        // D5-F3: a read that was in flight when the signed-in account changed
        // is a discarded fetch, not a server fault. authBoot notifies
        // synchronously while React still observes the previous viewerId's
        // query key, so reporting it here showed the player a "server error"
        // with a Retry button that cleared itself a moment later. The key
        // carries viewerId, so the new account's own fetch is already running.
        if (isActorChangedError(err)) return { items: [], nextCursor: null };
        // Structured logging for /sessions network failures so we can
        // diagnose console-load issues (endpoint, filters, cursor, payload).
        try {
          console.error("[sessions] nearby fetch failed", {
            endpoint: "listNearbySessions",
            route: "/sessions",
            filters: {
              sportId,
              fee,
              when,
              city: city || null,
              query: debouncedQuery || null,
              radiusKm,
              lat: origin.lat,
              lng: origin.lng,
            },
            cursor: pageParam,
            error:
              err instanceof Error
                ? { name: err.name, message: err.message, stack: err.stack }
                : { value: String(err) },
            at: new Date().toISOString(),
          });
        } catch {
          /* logging must never throw */
        }
        throw err;
      }
    },
    getNextPageParam: (last: any) => last?.nextCursor ?? undefined,
    enabled: viewerId !== undefined,
    placeholderData: (prev, previousQuery) => {
      const prevKey = previousQuery?.queryKey as any[] | undefined;
      if (!prevKey || prevKey[1] !== viewerId) return undefined;
      const prevFilters = (prevKey[2] ?? {}) as Record<string, any>;
      // Issue #644 — never render stale rows from a different filter set while
      // the new query is in flight, and never keep the old radius rows while
      // "Show all distances" or a wider radius is being fetched: that stale
      // empty board is what made the tap look like it did nothing. A
      // same-filter, same-radius refetch still keeps its previous rows.
      if (prevFilters.radiusKm !== radiusKm) return undefined;
      if (prevFilters.ignoreRadius !== effectiveIgnoreRadius) return undefined;
      if (prevFilters.sportId !== sportId) return undefined;
      if (prevFilters.fee !== fee) return undefined;
      if (prevFilters.when !== when) return undefined;
      if (prevFilters.city !== city) return undefined;
      if (prevFilters.query !== debouncedQuery) return undefined;
      return prev;
    },
    staleTime: 30_000,
  });

  const discoveryLoading = isDiscoveryLoading(isLoading, viewerId);

  // Grouped "my sessions" query — drives My Sessions tab.
  const fetchGrouped = useServerFn(listMySessionsGrouped);
  const { data: grouped, isLoading: groupedLoading, isError: groupedIsError, refetch: refetchGrouped } = useQuery({
    queryKey: ["my-sessions-grouped", viewerId],
    queryFn: async () => {
      const { isAuthError } = await import("@/lib/query-client");
      const { markAuthLapse, isAuthLapsed } = await import("@/lib/auth-lapse");
      if (isAuthLapsed()) return null;
      try {
        return ((await readForSessionActor(viewerId ?? null, () => fetchGrouped({ data: {} }))) as any) ?? null;
      } catch (err) {
        if (isAuthError(err)) {
          markAuthLapse();
          return null;
        }
        // D5-F3 — see the nearby query above: a discarded read, not a fault.
        if (isActorChangedError(err)) return null;
        throw err;
      }
    },
    enabled: isMineTab && !!viewerId,
    staleTime: 30_000,
  });

  // Realtime: narrow with a server-side `host_id=eq.${uid}` filter so the
  // channel only receives rows where the current user is (or becomes) the
  // host. This drops payload volume vs. listening to every `sessions`
  // change. The rare host-transfer-AWAY case is reconciled by the query's
  // staleTime + window-focus refetch, so we don't need a broad listener.
  useEffect(() => {
    if (typeof window === "undefined" || !isMineTab) return;
    let cancelled = false;
    let channel: any = null;
    (async () => {
      const uid = await currentUserId();
      if (!uid || cancelled) return;
      channel = supabase.channel(`sessions-mine-host-${uid}`).on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "sessions",
          filter: `host_id=eq.${uid}`,
        },
        () => {
          qc.invalidateQueries({ queryKey: ["my-sessions-grouped"] });
        },
      );
      safeSubscribe(channel);
    })();
    return () => {
      cancelled = true;
      if (channel) safeRemoveChannel(channel);
    };
  }, [isMineTab, qc, viewerId]);
  // T020 — every session row the nearby query has paged in, flattened once.
  // Memoised because `useVenueBadgeFallbackHint` keys an effect on this
  // array: an inline `.flatMap()` produced a NEW identity on every render,
  // so that effect re-ran on every single render of a 1 680-line route.
  const nearbyItems = useMemo(
    () => (data?.pages ?? []).flatMap((p: any) => p?.items ?? []),
    [data],
  );
  useVenueBadgeFallbackHint(nearbyItems);
  // Reveal the next occurrence once the current game ends, without creating
  // more session records. Recheck after tab suspension and at an exact end.
  useEffect(() => {
    if (!mounted) return;
    const now = Date.now();
    const buckets = Object.values(grouped ?? {}).flatMap((v: any) => Array.isArray(v) ? v : []);
    const boundary = nextSessionSeriesBoundary([...nearbyItems, ...buckets], now);
    const delay = boundary === null ? 3_600_000 : Math.min(3_600_000, Math.max(100, boundary - now + 100));
    const timer = setTimeout(() => {
      setSeriesVisibilityNow(Date.now());
      void refetchNearby();
      if (isMineTab) void refetchGrouped();
    }, delay);
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        setSeriesVisibilityNow(Date.now());
        void refetchNearby();
        if (isMineTab) void refetchGrouped();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => { clearTimeout(timer); document.removeEventListener("visibilitychange", onVisible); };
  }, [mounted, nearbyItems, grouped, refetchNearby, refetchGrouped, isMineTab, seriesVisibilityNow]);
  const list = useMemo<any[]>(
    () =>
      deriveNearbyList(nearbyItems, filters, {
        sortMode,
        subTab: deferredSubTab,
        isMineTab: deferredIsMineTab,
        ignoreRadius: effectiveIgnoreRadius,
      }, seriesVisibilityNow),
    [nearbyItems, filters, sortMode, deferredSubTab, deferredIsMineTab, seriesVisibilityNow, effectiveIgnoreRadius],
  );

  const mineList = useMemo<any[]>(() => {
    if (!deferredIsMineTab) return [];
    // `now` is injected so the derivation stays pure. `mounted` is still the
    // SSR-stable switch: null means "no live-first partition yet", which is
    // what keeps the server render and the first client render identical.
    return deriveMineList(grouped, {
      subTab: deferredSubTab,
      now: mounted ? seriesVisibilityNow : null,
    });
  }, [deferredIsMineTab, grouped, deferredSubTab, mounted, seriesVisibilityNow]);

  const displayList = deferredIsMineTab ? mineList : list;
  // R192: an empty board inside the radius is not "no sessions" when the server says
  // sessions exist further out. The page already knew that count and offered the button;
  // it should not have needed the tap. Widen to every distance once, so a visitor whose
  // detected region is wrong still lands on real sessions instead of an empty board.
  const radiusBeyond = deferredIsMineTab
    ? null
    : ((data?.pages?.[0] as any)?.radiusRecovery?.beyondCount ?? null);
  // Issue #644 — the server's site-wide probe (only sent when the first page
  // is empty): false means there is nothing to widen to, so no widen button.
  const hasAnyUpcoming = deferredIsMineTab
    ? null
    : (((data?.pages?.[0] as any)?.hasAnyUpcoming ?? null) as boolean | null);
  useEffect(() => {
    if (deferredIsMineTab || ignoreRadius) return;
    if (radiusChosenRef.current) return;
    if (radiusKm == null || radiusKm !== DEFAULT_FILTERS.radiusKm) return;
    if (displayList.length > 0) return;
    if (typeof radiusBeyond !== "number" || radiusBeyond <= 0) return;
    setIgnoreRadius(true);
  }, [deferredIsMineTab, ignoreRadius, radiusKm, displayList.length, radiusBeyond]);
  const listIdsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    listIdsRef.current = new Set(list.map((s: any) => s.id));
  }, [list]);

  // Occupancy: the list query already returns batched joined_count per row,
  // so list cards do NOT open a per-card realtime channel (liveCapacity={false})
  // — a 30-card page used to hold 30 postgres_changes channels. Cards keep the
  // list count, re-read on focus / manual refresh, and the detail page keeps
  // its own realtime subscription. No list-level unfiltered session_participants
  // channel either (it fanned every join in the app out to every client).

  // List-level realtime: reflect host lock/unlock (joins_locked) and
  // status changes on every listed card — no manual refresh needed. Updates
  // for listed ids are coalesced into one cache patch per window.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const pendingUpdates = new Map<string, { joins_locked: unknown; status: unknown }>();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const flush = () => {
      timer = undefined;
      if (!pendingUpdates.size) return;
      const updates = new Map(pendingUpdates);
      pendingUpdates.clear();
      const apply = (it: any) => {
        const next = it?.id ? updates.get(it.id) : undefined;
        return next ? { ...it, ...next } : it;
      };
      qc.setQueriesData<any>({ queryKey: ["nearby-sessions", viewerId] }, (prev: any) => {
        if (!prev?.pages) return prev;
        return {
          ...prev,
          pages: prev.pages.map((p: any) => ({ ...p, items: (p.items ?? []).map(apply) })),
        };
      });
      qc.setQueriesData<any>({ queryKey: ["my-sessions-grouped", viewerId] }, (prev: any) => {
        if (!prev || typeof prev !== "object") return prev;
        const out: any = {};
        for (const k of Object.keys(prev)) {
          const arr = prev[k];
          out[k] = Array.isArray(arr) ? arr.map(apply) : arr;
        }
        return out;
      });
    };
    const ch = supabase
      .channel("sessions-list-updates")
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "sessions" },
        (payload: any) => {
          const fresh = payload?.new;
          if (!fresh?.id || !listIdsRef.current.has(fresh.id)) return;
          pendingUpdates.set(fresh.id, { joins_locked: fresh.joins_locked, status: fresh.status });
          timer ??= setTimeout(flush, SESSIONS_LIST_UPDATE_DEBOUNCE_MS);
        },
      );
    safeSubscribe(ch);
    return () => {
      if (timer) clearTimeout(timer);
      safeRemoveChannel(ch);
    };
  }, [qc, viewerId]);

  // Sentinel-based infinite scroll.
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!sentinelRef.current || !hasNextPage) return;
    const el = sentinelRef.current;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !isFetchingNextPage) fetchNextPage();
      },
      { rootMargin: "400px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage, list.length]);

  useEffect(() => {
    if (!highlight || !list.length) return;
    const t = setTimeout(() => {
      highlightRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 80);
    return () => clearTimeout(t);
  }, [highlight, list.length]);

  // T020 — memoised. This rebuilt two `Set`s on every render and produced a
  // fresh object, so the sub-tab badges re-rendered on every keystroke in
  // the search box and nothing downstream could memoise on it.
  const mineCounts = useMemo(() => {
    if (!isMineTab || !grouped) return null;
    return {
      active: new Set(
        singleVisibleSeriesOccurrence(
          [...(grouped.active ?? []), ...(grouped.upcoming ?? []), ...(grouped.hosting ?? []), ...(grouped.invited ?? [])],
          seriesVisibilityNow,
        ).filter((s: any) => s?.id).map((s: any) => s.id),
      ).size,
      hosting: singleVisibleSeriesOccurrence(grouped.hosting ?? [], seriesVisibilityNow).length,
      history: new Set(
        [...(grouped.completed ?? []), ...(grouped.archived ?? [])]
          .filter((s: any) => s?.id)
          .map((s: any) => s.id),
      ).size,
    };
  }, [isMineTab, grouped]);

  return (
    <div className="pb-[var(--bottom-nav-h)]">
      <section className="px-5 pt-5">
        {/* 023: the Host pill lives in the title row. The search row has no room
            for it at 375px without squeezing the search input. */}
        <div className="flex items-center justify-between gap-3">
          <h1 className="font-display text-3xl font-bold text-pearl">{t("sessions.title")}</h1>
          <HostSessionPill />
        </div>
        <p className="mt-1 text-sm text-mist">{t("sessions.tagline")}</p>

        {/* Premium glass search + filter + map buttons */}
        <div className="mt-3 flex items-center gap-2">
          <div className="group relative flex flex-1 items-center gap-2.5 rounded-full bg-[var(--surface-glass)] px-4 py-2.5 backdrop-blur-md hairline-soft transition-shadow duration-300 focus-within:shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--emerald-glow)_55%,transparent),0_0_28px_-6px_color-mix(in_oklab,var(--emerald-glow)_45%,transparent)]">
            <Search
              className="h-4 w-4 text-mist transition-colors group-focus-within:text-emerald-glow"
              aria-hidden="true"
            />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("sessions.search")}
              className="h-11 w-full bg-transparent text-sm text-pearl placeholder:text-mist focus:outline-none"
              aria-label={t("sessions.search")}
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label={t("sessions.clearSearch")}
                className="rounded-full p-1 text-mist hover:text-pearl"
              >
                <XIcon className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => setFilterSheetOpen(true)}
            aria-label={t("sessions.filter.title")}
            className={cn(
              "relative grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[var(--surface-glass)] text-pearl/85 backdrop-blur-md hairline-soft transition active:scale-[0.94] hover:text-emerald-glow",
              activeAdvanced > 0 && "text-emerald-glow border border-emerald-glow/50",
            )}
          >
            <FilterIcon className="h-4 w-4" />
            {activeAdvanced > 0 && (
              <span className="absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-emerald-glow text-[9px] font-bold text-onyx">
                {activeAdvanced}
              </span>
            )}
          </button>
          <Link
            to="/sessions/map"
            search={
              {
                mode: isMineTab ? "hosting" : "discover",
                sport: sportId ?? undefined,
                when: when === "today" || when === "tomorrow" || when === "week" ? when : undefined,
                radius: radiusKm,
              } as any
            }
            aria-label={
              isMineTab ? t("sessions.discoveryMapHosting") : t("sessions.discoveryMap")
            }
            className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[var(--surface-glass)] text-pearl/85 backdrop-blur-md hairline-soft transition active:scale-[0.94] hover:text-emerald-glow hover:shadow-[0_0_22px_-6px_color-mix(in_oklab,var(--emerald-glow)_55%,transparent)]"
          >
            <MapPinned className="h-4 w-4" />
          </Link>
        </div>

        {/* S-U05: keep session modes and sports filters in distinct horizons. */}
        <LayoutGroup id="sessions-unified-filters">
          <div
            data-testid="sessions-mode-tabs"
            className="mt-3 flex w-full items-center gap-1.5 rounded-2xl border border-border/40 bg-card/60 p-1"
            role="tablist"
            aria-label={t("sessions.title")}
          >
            <button
              role="tab"
              aria-selected={!isMineTab && subTab === "nearby"}
              onClick={() => handleSelectMode("nearby")}
              type="button"
              className={cn(
                "relative flex min-h-[44px] flex-1 items-center justify-center overflow-hidden rounded-xl px-1 text-[10px] font-semibold uppercase tracking-[0.08em] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow sm:text-[11px]",
                !isMineTab && subTab === "nearby"
                  ? "text-onyx"
                  : "text-mist hover:text-pearl",
              )}
            >
              {!isMineTab && subTab === "nearby" && (
                <motion.span
                  layoutId="mode-pill-active"
                  transition={{ type: "spring", stiffness: 380, damping: 32 }}
                  className="absolute inset-0 z-0 rounded-xl bg-gradient-to-r from-[var(--tab-accent)] to-[var(--tab-accent-glow)] glow-emerald-sm"
                  aria-hidden
                />
              )}
              <span className="relative z-10 text-center leading-tight">{t("sessions.tab.nearby")}</span>
            </button>

            <button
              role="tab"
              aria-selected={!isMineTab && subTab === "trending"}
              onClick={() => handleSelectMode("trending")}
              type="button"
              className={cn(
                "relative flex min-h-[44px] flex-1 items-center justify-center overflow-hidden rounded-xl px-1 text-[10px] font-semibold uppercase tracking-[0.08em] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow sm:text-[11px]",
                !isMineTab && subTab === "trending"
                  ? "text-onyx"
                  : "text-mist hover:text-pearl",
              )}
            >
              {!isMineTab && subTab === "trending" && (
                <motion.span
                  layoutId="mode-pill-active"
                  transition={{ type: "spring", stiffness: 380, damping: 32 }}
                  className="absolute inset-0 z-0 rounded-xl bg-gradient-to-r from-[var(--tab-accent)] to-[var(--tab-accent-glow)] glow-emerald-sm"
                  aria-hidden
                />
              )}
              <span className="relative z-10 text-center leading-tight">{t("sessions.sub.trending")}</span>
            </button>

            <button
              role="tab"
              aria-selected={isMineTab}
              onClick={() => handleSelectMode("mine")}
              type="button"
              className={cn(
                "relative flex min-h-[44px] flex-1 items-center justify-center overflow-hidden rounded-xl px-1 text-[10px] font-semibold uppercase tracking-[0.08em] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow sm:text-[11px]",
                isMineTab
                  ? "text-onyx"
                  : "text-mist hover:text-pearl",
              )}
            >
              {isMineTab && (
                <motion.span
                  layoutId="mode-pill-active"
                  transition={{ type: "spring", stiffness: 380, damping: 32 }}
                  className="absolute inset-0 z-0 rounded-xl bg-gradient-to-r from-[var(--tab-accent)] to-[var(--tab-accent-glow)] glow-emerald-sm"
                  aria-hidden
                />
              )}
              <span className="relative z-10 text-center leading-tight">
                {t("sessions.tab.mine")}
                {typeof mineCounts?.active === "number" && mineCounts.active > 0 && (
                  <span className={cn("ml-1.5", isMineTab ? "text-onyx/70" : "text-mist")}>
                    {mineCounts.active}
                  </span>
                )}
              </span>
            </button>
          </div>

          <div className="relative">
            <div
              data-testid="sessions-sport-rail"
              className="mt-2.5 flex items-center gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden scroll-px-2 [scroll-snap-type:x_mandatory]"
              aria-label={t("sessions.filterBySport")}
            >
              <SportChip
                active={!sportId}
                onClick={() => setSportId(null)}
                label={t("sessions.sportAll")}
              />
              {sports?.map((s: any) => (
                <SportChip
                  key={s.id}
                  active={sportId === s.id}
                  onClick={() => setSportId(s.id)}
                  label={sportDisplayName(t, s.name)}
                />
              ))}
            </div>
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-background via-background/80 to-transparent"
            />
          </div>

          {!isMineTab && (
            <div className="relative">
              <div
                data-testid="sessions-date-rail"
                className="mt-2 flex items-center gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden scroll-px-2 [scroll-snap-type:x_mandatory]"
                aria-label={sessionsCityLabel(locale, "byDate")}
              >
                {SESSIONS_DATE_OPTIONS.map((w) => (
                  <SportChip
                    key={w}
                    active={when === w}
                    onClick={() => setWhen(w)}
                    label={sessionsCityLabel(
                      locale,
                      w === "any"
                        ? "dateAny"
                        : w === "today"
                          ? "dateToday"
                          : w === "tomorrow"
                            ? "dateTomorrow"
                            : "dateWeek",
                    )}
                    layoutId="date-active"
                  />
                ))}
              </div>
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-background via-background/80 to-transparent"
              />
            </div>
          )}

          {!isMineTab && (cityOptions.length > 0 || !!city) && (
            <div className="relative">
              <div
                data-testid="sessions-city-rail"
                className="mt-2 flex items-center gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden scroll-px-2 [scroll-snap-type:x_mandatory]"
                aria-label={sessionsCityLabel(locale, "byCity")}
              >
                <SportChip
                  active={!city}
                  onClick={() => setCity("")}
                  label={sessionsCityLabel(locale, "allCities")}
                  layoutId="city-active"
                />
                {cityOptions.map((c) => (
                  <SportChip
                    key={c.city}
                    active={city === c.city}
                    onClick={() => setCity(c.city)}
                    label={c.city}
                    layoutId="city-active"
                  />
                ))}
              </div>
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-background via-background/80 to-transparent"
              />
            </div>
          )}
        </LayoutGroup>

        {/* Secondary mini pills ONLY when My Sessions is selected */}
        {isMineTab && (
          <LayoutGroup id="sessions-sub">
            <div className="mt-2 flex gap-2" role="tablist" aria-label={t("sessions.subTabAria")}>
              {MINE_SUBS.map((o) => {
                const active = subTab === o.value;
                const count = isMineTab && mineCounts ? (mineCounts as any)[o.value] : undefined;
                return (
                  <button
                    key={o.value}
                    role="tab"
                    aria-selected={active}
                    onClick={() => setSubTab(o.value)}
                    type="button"
                    className={cn(
                      "relative shrink-0 min-h-[44px] inline-flex items-center justify-center overflow-hidden rounded-full px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow",
                      active ? "text-onyx" : "text-mist hover:text-pearl bg-card/40 border border-border/30",
                    )}
                  >
                    {active && (
                      <motion.span
                        layoutId="sub-pill"
                        transition={{ type: "spring", stiffness: 380, damping: 32 }}
                        className="absolute inset-0 -z-10 rounded-full bg-gradient-to-r from-[var(--tab-accent)] to-[var(--tab-accent-glow)] glow-emerald-sm"
                        aria-hidden
                      />
                    )}
                    <span className="relative">
                      {t(o.label)}
                      {typeof count === "number" && count > 0 && (
                        <span className={cn("ml-1.5", active ? "text-onyx/70" : "text-mist")}>
                          {count}
                        </span>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          </LayoutGroup>
        )}
      </section>

      {/* FR-079u — the map/list must state the origin it resolves distances
          from. Uses the reverse-geocoded area when available; signed-out or
          no-fix visitors get the honest default. */}
      {!isMineTab && (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-mist" data-testid="sessions-discovery-origin">
          <p className="min-w-0 leading-relaxed">
            {origin.source === "gps"
              ? t("sessions.origin.gps", { label: origin.label })
              : origin.source === "region"
                // R192: "selected" is a claim about the visitor. Reserve it for a region
                // they actually picked; an IP- or timezone-derived area says so.
                ? origin.regionSource === "user"
                  ? t("sessions.origin.region", { label: origin.label })
                  : t("sessions.origin.detected", { label: origin.label })
                : t("sessions.origin.none")}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {origin.source !== "gps" && (
              <button
                type="button"
                className="min-h-11 rounded-full border border-emerald-core/40 px-3 font-semibold text-emerald-glow"
                onClick={() => { setDiscoveryMode("device"); geo.request(); }}
              >
                {t("sessions.useGps")}
              </button>
            )}
            {hasAnyUpcoming !== false && (
              <button
                type="button"
                aria-pressed={effectiveIgnoreRadius}
                disabled={origin.source === "unknown"}
                onClick={() => setIgnoreRadius((v) => !v)}
                className="min-h-11 rounded-full border border-border px-3 font-semibold text-pearl disabled:cursor-default disabled:opacity-70"
              >
                {origin.source === "unknown" ? t("sessions.filter.allAreas") : ignoreRadius ? t("sessions.filter.nearbyOnly") : t("sessions.filter.allSessions")}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Screen-reader announcement of result counts and loading state */}
      <p className="sr-only" role="status" aria-live="polite">
        {discoveryLoading
          ? t("sessions.results.loading")
          : displayList.length === 0
            ? t("sessions.results.none")
            : isFetchingNextPage
              ? t("sessions.results.countLoading", {
                  count: displayList.length,
                  plural:
                    displayList.length === 1
                      ? t("sessions.results.session")
                      : t("sessions.results.sessions"),
                })
              : t("sessions.results.count", {
                  count: displayList.length,
                  plural:
                    displayList.length === 1
                      ? t("sessions.results.session")
                      : t("sessions.results.sessions"),
                })}
      </p>

      {/* FR-I02: only surface the Golden Week teaser when there ARE sessions.
          When the list is empty, the SessionsList below renders the single
          empty-state block — rendering the teaser's own "none live" copy
          alongside it produced two empty states. */}
      {!isMineTab && !discoveryLoading && displayList.length > 0 && (
        <GoldenWeekTeaser sessions={displayList} />
      )}

      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={deferredListMode}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
        >
          {deferredIsMineTab && deferredSubTab === "history" && (grouped as any)?.historyUnavailable && (
            <div role="alert" className="mx-5 my-3 rounded-xl border border-amber-400/40 bg-amber-400/10 px-4 py-3 text-sm text-amber-100">
              {t("sessions.historyUnavailable")}
              <button type="button" className="ms-2 min-h-11 font-semibold underline" onClick={() => void refetchGrouped()}>{t("sessions.retryHistory")}</button>
            </div>
          )}
          {deferredIsMineTab && deferredSubTab === "history" && (grouped as any)?.historyTruncated && (
            <HistoryTruncatedBanner days={(grouped as any).historyDays ?? 30} />
          )}
          {/*
            022 W5 — every prop below reads the SAME deferred tab as `displayList`.
            Mixing the visible tab (`isMineTab`) into these props produced a one-frame
            mismatch: the new list rendered with the old tab's loading, empty and
            pagination state. The visible pill still reads the raw `subTab` above.
          */}
          {deferredIsMineTab && groupedIsError ? (
            <section role="alert" data-testid="my-sessions-load-error" className="mx-5 my-5 rounded-2xl border border-amber-400/40 bg-card p-5 text-sm text-pearl">
              <p className="font-semibold">Couldn’t load My Sessions.</p>
              <p className="mt-2 text-mist">Your sessions haven’t been deleted. Check your connection and try again.</p>
              <button type="button" className="mt-3 min-h-11 rounded-full border border-emerald-core/50 px-4 text-emerald-glow" onClick={() => void refetchGrouped()}>{t("sessions.tryAgain")}</button>
            </section>
          ) : <SessionsList
            list={displayList}
            rawCount={
              deferredIsMineTab
                ? displayList.length
                : (data?.pages ?? []).reduce((n: number, p: any) => n + (p?.items?.length ?? 0), 0)
            }
            genderFilter={deferredIsMineTab ? "any" : gender}
            onClearGender={() => setGender("any")}
            onResetFilters={() => {
              setFilters(DEFAULT_FILTERS);
              setIgnoreRadius(false);
            }}
            radiusKm={deferredIsMineTab ? undefined : radiusKm}
            radiusRecovery={
              deferredIsMineTab ? null : ((data?.pages?.[0] as any)?.radiusRecovery ?? null)
            }
            hasAnyUpcoming={hasAnyUpcoming}
            ignoreRadius={effectiveIgnoreRadius}
            onWidenRadius={
              deferredIsMineTab
                ? undefined
                : () => {
                    radiusChosenRef.current = true;
                    setFilters((f) => ({ ...f, radiusKm: nextRadius(f.radiusKm) }));
                  }
            }
            // Only rendered when radiusKm is set, which the mine tab never is.
            onShowAllDistances={() => setIgnoreRadius(true)}
            activeAdvanced={deferredIsMineTab ? 0 : activeAdvanced}
            isLoading={isDiscoveryLoading(deferredIsMineTab ? groupedLoading : isLoading, viewerId)}
            highlight={highlight ?? null}
            highlightRef={highlightRef}
            sentinelRef={sentinelRef}
            isFetchingNextPage={deferredIsMineTab ? false : isFetchingNextPage}
            hasNextPage={deferredIsMineTab ? false : !!hasNextPage}
            serverFailed={
              !deferredIsMineTab &&
              ((data?.pages ?? []).some((p: any) => p?.fallback === true) || nearbyIsError)
            }
            serverError={
              !deferredIsMineTab && nearbyIsError
                ? nearbyError instanceof Error
                  ? nearbyError.message
                  : String(nearbyError ?? "")
                : null
            }
            onRetry={
              !deferredIsMineTab
                ? () => {
                    void refetchNearby();
                  }
                : undefined
            }
            emptyTab={deferredIsMineTab ? deferredSubTab : undefined}
          />}
        </motion.div>
      </AnimatePresence>

      {/* Footer information banners moved below the list so Card 1 renders in the first viewport */}
      <section className="px-5 mt-4 space-y-4">
        <SessionBadgeLegend />
        <MembershipInlineBanner
          eyebrow={t("sessions.membership.eyebrow")}
          title={t("sessions.membership.title")}
          subtitle={t("sessions.membership.subtitle")}
        />
      </section>

      <div id="sessions-filter-sheet">
        <SessionsFilterSheet
          open={filterSheetOpen}
          onOpenChange={setFilterSheetOpen}
          values={filters}
          onChange={handleFilterChange}
        />
      </div>

      <SessionsCreateFab hidden={filterSheetOpen} />
    </div>
  );
}

function SportChip({
  active,
  onClick,
  label,
  layoutId = "sport-active",
}: {
  active?: boolean;
  onClick?: () => void;
  label: string;
  layoutId?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={!!active}
      className={cn(
        "relative min-h-[44px] shrink-0 snap-center overflow-hidden rounded-full px-4 py-2 text-[12px] font-semibold tracking-wide transition-colors active:scale-[0.96]",
        active ? "text-onyx" : "text-mist hover:text-pearl",
      )}
    >
      {active && (
        <motion.span
          layoutId={layoutId}
          transition={{ type: "spring", stiffness: 380, damping: 32 }}
          className="absolute inset-0 -z-10 rounded-full bg-gradient-to-r from-[var(--tab-accent)] to-[var(--tab-accent-glow)] glow-emerald-sm"
          aria-hidden
        />
      )}
      {!active && (
        <span
          aria-hidden
          className="absolute inset-0 -z-10 rounded-full bg-[var(--surface-glass)] hairline-soft"
        />
      )}
      <span className="relative">{label}</span>
    </button>
  );
}

function PillRow({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        "flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
        className,
      )}
    >
      {children}
    </div>
  );
}

function Divider() {
  return <span className="mx-1 w-px self-stretch bg-border" />;
}

function Pill({
  children,
  active,
  onClick,
  groupId,
  tone = "emerald",
}: {
  children: React.ReactNode;
  active?: boolean;
  onClick?: () => void;
  groupId?: string;
  tone?: "emerald" | "gold";
}) {
  const isGold = tone === "gold";
  return (
    <button
      onClick={onClick}
      aria-pressed={!!active}
      className={cn(
        "relative shrink-0 overflow-hidden rounded-full border px-3.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] transition-[color,border-color] duration-[var(--dur-base)] ease-[var(--ease-spring)] active:scale-[0.96]",
        active
          ? isGold
            ? "border-[color:color-mix(in_oklab,var(--gold)_60%,transparent)] text-gold"
            : "border-[var(--border-active-emerald)] text-emerald-glow"
          : "border-border bg-card text-mist hover:text-pearl hover:border-[var(--hairline-strong)]",
      )}
    >
      {active && (
        <motion.span
          layoutId={groupId ? `pill-active-${groupId}` : undefined}
          transition={{ type: "spring", stiffness: 380, damping: 32 }}
          className={cn(
            "absolute inset-0 -z-0 rounded-full",
            isGold
              ? "bg-gold/15 shadow-[0_0_18px_-4px_color-mix(in_oklab,var(--gold)_55%,transparent)]"
              : "bg-emerald-core/15 glow-emerald-sm",
          )}
          aria-hidden
        />
      )}
      <span className="relative z-10">{children}</span>
    </button>
  );
}

function SessionRow({
  s,
  highlighted,
  innerRef,
  chatEligible,
  unread,
}: {
  s: any;
  highlighted?: boolean;
  innerRef?: React.Ref<HTMLDivElement>;
  chatEligible?: boolean;
  unread?: number;
}) {
  const { t } = useI18n();
  // "Dead cart" treatment for past / cancelled sessions in History.
  // Drains color (grayscale), softens contrast, and labels the state.
  // `Date.now()` differs between SSR render and client hydration, which
  // can flip `isPast` mid-hydration and cause a className mismatch. Gate
  // the time-derived bits behind a `mounted` flag so SSR and the initial
  // client render produce identical markup.
  const [mounted, setMounted] = useState(false);
  const [reviewLinkCopied, setReviewLinkCopied] = useState(false);
  useEffect(() => setMounted(true), []);
  const startMs = s?.start_at ? new Date(s.start_at).getTime() : 0;
  const endMs = s?.end_at ? new Date(s.end_at).getTime() : startMs + 3 * 60 * 60 * 1000;
  const isCancelled = s?.status === "cancelled";
  const isPast =
    isCancelled || s?.status === "completed" || (mounted && endMs > 0 && Date.now() > endMs);
  const premiumSlug = typeof s?.slug === "string" ? s.slug.trim() : "";
  const reviewPath = premiumSlug
    ? `/session/${encodeURIComponent(premiumSlug)}/review`
    : `/sessions/${encodeURIComponent(String(s?.id ?? ""))}/review`;

  // Readable start/end strings shown on History rows (for both users + hosts).
  // Same calendar day: "Mon, 12 May · 18:00 – 19:30"
  // Different days:    "Mon, 12 May 18:00 → Tue, 13 May 09:00"
  const dateTimeLabel = useMemo(
    () => (startMs ? formatSessionRange(s.start_at, s.end_at) : null),
    [startMs, s?.start_at, s?.end_at],
  );

  return (
    <div
      className={cn(
        "relative [&_[data-testid=premium-session-card]]:opacity-75",
        isPast &&
          "[&_[data-testid=premium-session-card]]:grayscale [&_[data-testid=premium-session-card]]:saturate-0 [&_[data-testid=premium-session-card]]:contrast-90",
      )}
      aria-label={isPast ? t("sessions.status.pastSession") : undefined}
    >
      <PremiumSessionCard s={s} highlighted={highlighted} innerRef={innerRef} isPast={isPast} liveCapacity={false} />
      {isPast && !isCancelled && s?.id && (
        <div data-testid="history-session-review-actions" className="relative z-50 mt-2 flex flex-col gap-2 rounded-xl border border-emerald-core/25 bg-onyx/70 p-2">
          <button type="button" aria-label={`Copy a ready-to-send review invitation for ${s.title || "this session"}`}
              onClick={async () => {
                const reviewUrl = `${APP_ORIGIN}${reviewPath}`;
                const invitation = `⚽ *One match, one team — your voice matters!*\n\n${buildReviewWhatsAppMessage({ title: String(s.title ?? "your session"), reviewUrl })}\n\n🎖️ *Your effort counts:* Signed-in members can earn 10 review XP where eligible. If you joined as a non-host player, reviewing your ended session confirms attendance automatically, adds +40 attendance XP and counts toward the attendance leaderboard. No QR scan required.\n\n🏆 *Help crown our MVP:* The host and every eligible joined non-host player can each vote once for a joined teammate, including the host if they played, within 48 hours of the match ending. No QR scan needed to vote. The system selects the winner when voting closes — no host override. Guests and people who did not join cannot cast MVP votes.\n\n💚 *More than a game:* ILWIR SPORTS stands for *Iman · Leadership · Workrate · Ikhlas · Respect*. An honest review helps us build better sessions for everyone.\n\n🤝 Couldn't vote this time? Join an ILWIR SPORTS session next time and be part of the team.\n\n*No Ego. Just ILWIR.*`;
                setReviewLinkCopied(await copyTextWithFallback(invitation));
              }}
              className="inline-flex min-h-11 flex-1 items-center justify-center rounded-xl border border-gold/40 bg-gold/10 px-3 text-xs font-bold text-gold focus-visible:ring-2 focus-visible:ring-gold">
              {reviewLinkCopied ? "Invitation ready to paste" : "Copy player review invitation"}
          </button>
          {!s.is_host && (
            <a href={`${reviewPath}#leave-review`}
              aria-label={`Review ${s.title || "this session"} and see your XP eligibility`}
              className="inline-flex min-h-11 flex-1 items-center justify-center rounded-xl bg-emerald-glow px-3 text-xs font-bold text-onyx focus-visible:ring-2 focus-visible:ring-gold">
              Review session · Check XP
            </a>
          )}
          <span aria-live="polite" className="text-[11px] leading-4 text-mist">
            {s.is_host ? "Includes the session title and premium review link. Joined-player reviews count toward attendance." : "Eligible review +10 XP. Attendance and +40 XP require accepted proof."}
          </span>
        </div>
      )}
      {isPast && s?.is_host && (
        <a
          href={`/sessions/new?reuse=${encodeURIComponent(s.id)}`}
          data-testid="reuse-hosted-session"
          aria-label={t("sessions.useAgainAria", { title: s.title || t("sd.session") })}
          className="relative z-10 mt-2 ml-auto inline-flex min-h-11 items-center rounded-full border border-emerald-core/60 bg-onyx/95 px-4 text-xs font-bold text-emerald-glow shadow-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-glow"
        >
          {t("sessions.useAgain")}
        </a>
      )}
      {isPast && (
        <span className="pointer-events-none absolute right-3 top-3 z-30 rounded-full border border-white/15 bg-graphite/85 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.22em] text-pearl/80 backdrop-blur-sm">
          {isCancelled ? t("sessions.status.cancelled") : t("sessions.status.ended")}
        </span>
      )}
      {!isPast && s?.is_host && (
        <span className="pointer-events-none absolute left-3 top-3 z-20">
          <HostingBadge />
        </span>
      )}
      {isPast && dateTimeLabel && (
        <span className={cn(
            "pointer-events-none relative mt-2 inline-flex max-w-full rounded-2xl border border-white/15 bg-onyx/85 px-2.5 py-1 text-[11px] font-medium leading-snug tracking-wide text-pearl/80",
            s?.is_host ? "max-w-[calc(100%-9rem)]" : "max-w-[calc(100%-1.5rem)]",
          )}>
          {dateTimeLabel}
        </span>
      )}
      {chatEligible && !isPast && unread ? (
        <span className="pointer-events-none absolute right-3 top-3 z-20 inline-grid h-5 min-w-5 place-items-center rounded-full bg-[var(--emerald-glow)] px-1.5 text-[10px] font-bold text-onyx shadow-[0_0_12px_-2px_var(--emerald-glow)]">
          {unread > 9 ? "9+" : unread}
        </span>
      ) : null}
    </div>
  );
}

/**
 * Window-virtualized session list. Only renders the rows currently in the
 * viewport (plus a small overscan), so the page stays smooth even with
 * thousands of paginated sessions in memory.
 */
function SessionsList({
  list,
  rawCount,
  genderFilter,
  onClearGender,
  onResetFilters,
  activeAdvanced,
  isLoading,
  highlight,
  highlightRef,
  sentinelRef,
  isFetchingNextPage,
  hasNextPage,
  serverFailed,
  serverError,
  onRetry,
  emptyTab,
  radiusKm,
  radiusRecovery,
  onWidenRadius,
  onShowAllDistances,
  hasAnyUpcoming,
  ignoreRadius,
}: {
  list: any[];
  rawCount: number;
  genderFilter: "any" | "male" | "female";
  onClearGender: () => void;
  onResetFilters: () => void;
  activeAdvanced: number;
  isLoading: boolean;
  highlight: string | null;
  highlightRef: React.MutableRefObject<HTMLDivElement | null>;
  sentinelRef: React.MutableRefObject<HTMLDivElement | null>;
  isFetchingNextPage: boolean;
  hasNextPage: boolean;
  serverFailed?: boolean;
  serverError?: string | null;
  onRetry?: () => void;
  emptyTab?: string;
  radiusKm?: number;
  radiusRecovery?: { beyondCount: number | null; complete: boolean } | null;
  onWidenRadius?: () => void;
  onShowAllDistances?: () => void;
  hasAnyUpcoming?: boolean | null;
  ignoreRadius?: boolean;
}) {
  const { t } = useI18n();
  const parentRef = useRef<HTMLDivElement | null>(null);
  const lapsed = useIsAuthLapsed();
  const meId = useUserId();

  // Sessions the current user can chat in: hosting OR joined.
  const { data: joinedIds = [] } = useQuery({
    queryKey: ["my-joined-session-ids", meId ?? null],
    enabled: !!meId,
    queryFn: async () => {
      const uid = meId;
      if (!uid) return [] as string[];
      const { data } = await supabase
        .from("session_participants")
        .select("session_id")
        .eq("user_id", uid)
        .in("status", ["joined", "attended"]);
      return (data ?? []).map((r: any) => r.session_id as string);
    },
    staleTime: 60_000,
  });
  const eligibleIds = useMemo(() => {
    const set = new Set<string>(joinedIds);
    for (const s of list) if (s?.is_host) set.add(s.id);
    return Array.from(set).filter((id) => list.some((s: any) => s.id === id));
  }, [list, joinedIds]);
  const unreadMap = useSessionsUnread(eligibleIds);

  const rowVirtualizer = useWindowVirtualizer({
    count: list.length,
    estimateSize: () => 240, // px — typical PremiumSessionCard incl. spacing
    overscan: 6,
    scrollMargin: parentRef.current?.offsetTop ?? 0,
    measureElement: (el) => el.getBoundingClientRect().height,
  });

  // SB-05: restore scroll by session id, not pixel offset. The anchor is the row at the
  // viewport top; it is re-resolved against the fresh list on return.
  const scrollRestoredRef = useRef(false);
  const captureAnchorRef = useRef<() => void>(() => {});
  captureAnchorRef.current = () => {
    if (typeof window === "undefined" || !parentRef.current) return;
    const top = -parentRef.current.getBoundingClientRect().top;
    const rows = rowVirtualizer
      .getVirtualItems()
      .map((vi) => ({ id: list[vi.index]?.id ?? "", start: vi.start }))
      .filter((r) => r.id !== "");
    writeScrollAnchor(captureScrollAnchorId(rows, top));
  };
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onPageHide = () => captureAnchorRef.current();
    window.addEventListener("pagehide", onPageHide);
    return () => {
      captureAnchorRef.current();
      window.removeEventListener("pagehide", onPageHide);
    };
  }, []);
  useEffect(() => {
    if (scrollRestoredRef.current || list.length === 0) return;
    scrollRestoredRef.current = true;
    const anchorId = readScrollAnchor();
    const index = findScrollAnchorIndex(
      list.map((s: any) => s.id as string),
      anchorId,
    );
    if (index < 0) return;
    rowVirtualizer.scrollToIndex(index, { align: "start" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list.length]);

  // Track scroll FPS + virtualization effectiveness for this list.
  useScrollFps("sessions-list", () => ({
    rendered: rowVirtualizer.getVirtualItems().length,
    total: list.length,
  }));

  // Auth-lapse edge case takes priority over the loading skeleton — when the
  // session is lapsed, withAuthFallback short-circuits to an empty list and
  // we'd otherwise flash skeleton rows for a tick before <AuthLapseEmpty />
  // mounts. Render the lapse state first so the loading UI never flashes.
  if (lapsed && list.length === 0) {
    return <AuthLapseEmpty />;
  }
  if (isLoading && list.length === 0) {
    return (
      <section
        className="mt-6 space-y-3 px-5 pb-[calc(var(--bottom-nav-h)+var(--fab-clearance))]"
        aria-busy="true"
        aria-label={t("sessions.results.loading")}
      >
        {[0, 1, 2, 3, 4].map((i) => (
          <PremiumSessionSkeleton key={i} delay={i * 0.12} />
        ))}
      </section>
    );
  }
  if (!isLoading && list.length === 0) {
    if (lapsed) return <AuthLapseEmpty />;
    if (serverFailed) {
      return (
        <section
          className="mt-6 px-5 pb-[calc(var(--bottom-nav-h)+var(--fab-clearance))]"
          data-testid="sessions-empty-fallback"
          role="alert"
          aria-live="polite"
        >
          <EmptyState
            icon={CalendarOff}
            title={t("sessions.error.discoveryTitle")}
            description={
              serverError
                ? t("sessions.error.discoveryDesc", { error: serverError })
                : t("sessions.error.discoveryDescFallback")
            }
            action={
              <button
                type="button"
                onClick={() => {
                  if (onRetry) onRetry();
                  else if (typeof window !== "undefined") window.location.reload();
                }}
                className="inline-flex min-h-[44px] items-center rounded-full bg-gradient-emerald px-5 py-2 text-[11px] font-bold uppercase tracking-[0.22em] text-primary-foreground focus-visible:ring-2 focus-visible:ring-emerald-glow focus-visible:outline-none"
              >
                {t("sessions.action.tryAgain")}
              </button>
            }
          />
        </section>
      );
    }

    // Filter-only empty state: nearby sessions exist, but the active gender
    // filter excluded them all. Surface that clearly so the user knows the
    // results are filtered and how to undo it.
    if (rawCount > 0 && genderFilter !== "any") {
      const label =
        genderFilter === "male" ? t("sessions.gender.men") : t("sessions.gender.women");
      return (
        <section
          className="mt-6 px-5 pb-[calc(var(--bottom-nav-h)+var(--fab-clearance))]"
          data-testid="sessions-empty-filtered"
        >
          <EmptyState
            icon={FilterIcon}
            title={t("sessions.empty.genderTitle", { label })}
            description={t("sessions.empty.genderDesc")}
            action={
              <div className="flex flex-col items-center gap-5">
                <HostSessionCta
                  label={t("sessions.empty.fallback.cta")}
                  headline={t("sessions.host.headline")}
                />
                <button
                  type="button"
                  onClick={onClearGender}
                  className="inline-flex min-h-[44px] items-center rounded-full bg-gradient-emerald px-5 py-2 text-[11px] font-bold uppercase tracking-[0.22em] text-primary-foreground focus-visible:ring-2 focus-visible:ring-emerald-glow focus-visible:outline-none"
                >
                  {t("sessions.action.showAllGenders")}
                </button>
              </div>
            }
          />
        </section>
      );
    }
    if (rawCount > 0 && activeAdvanced > 0) {
      return (
        <section
          className="mt-6 px-5 pb-[calc(var(--bottom-nav-h)+var(--fab-clearance))]"
          data-testid="sessions-empty-filtered"
        >
          <EmptyState
            icon={FilterIcon}
            title={t("sessions.empty.filterTitle")}
            description={t(
              activeAdvanced === 1
                ? "sessions.empty.filterDescOne"
                : "sessions.empty.filterDescMany",
              { count: activeAdvanced },
            )}
            action={
              <div className="flex flex-col items-center gap-5">
                <HostSessionCta
                  label={t("sessions.empty.fallback.cta")}
                  headline={t("sessions.host.headline")}
                />
                <button
                  type="button"
                  onClick={onResetFilters}
                  className="inline-flex min-h-[44px] items-center rounded-full bg-gradient-emerald px-5 py-2 text-[11px] font-bold uppercase tracking-[0.22em] text-primary-foreground focus-visible:ring-2 focus-visible:ring-emerald-glow focus-visible:outline-none"
                >
                  {t("sessions.action.resetFilters")}
                </button>
              </div>
            }
          />
        </section>
      );
    }
    // 021 FR-008 — an empty page inside a radius is not "no sessions". Say how
    // many are further away (only when that number is exact) and offer the two
    // recovery actions. Loading/error/auth states above always win.
    if (
      radiusRecovery &&
      radiusKm != null &&
      (onWidenRadius || onShowAllDistances) &&
      shouldOfferRadiusRecovery({
        radiusKm,
        ignoreRadius,
        hasAnyUpcoming,
        radiusRecovery,
      })
    ) {
      const beyond = radiusRecovery.beyondCount;
      const description = !radiusRecovery.complete || beyond == null
        ? t("sessions.empty.radius.beyondUnknown")
        : beyond > 0
          ? t("sessions.empty.radius.beyondCount", { count: beyond })
          : t("sessions.empty.radius.beyondUnknown");
      return (
        <section
          className="mt-6 px-5 pb-[calc(var(--bottom-nav-h)+var(--fab-clearance))]"
          data-testid="sessions-empty-radius"
          aria-live="polite"
        >
          <EmptyState
            icon={CalendarOff}
            title={t("sessions.empty.radius.title", { km: radiusKm })}
            description={description}
            action={
              <div className="flex flex-col items-center gap-5">
                <HostSessionCta
                  label={t("sessions.empty.fallback.cta")}
                  headline={t("sessions.host.headline")}
                />
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {onWidenRadius && (
                    <button
                      type="button"
                      onClick={onWidenRadius}
                      className="inline-flex min-h-[44px] items-center rounded-full bg-gradient-emerald px-5 py-2 text-[11px] font-bold uppercase tracking-[0.22em] text-primary-foreground focus-visible:ring-2 focus-visible:ring-emerald-glow focus-visible:outline-none"
                    >
                      {t("sessions.empty.radius.widen", { km: nextRadius(radiusKm) })}
                    </button>
                  )}
                  {onShowAllDistances && (
                    <button
                      type="button"
                      onClick={onShowAllDistances}
                      className="inline-flex min-h-[44px] items-center rounded-full border border-border px-5 py-2 text-[11px] font-bold uppercase tracking-[0.22em] text-foreground focus-visible:ring-2 focus-visible:ring-emerald-glow focus-visible:outline-none"
                    >
                      {t("sessions.empty.radius.showAll")}
                    </button>
                  )}
                </div>
              </div>
            }
          />
        </section>
      );
    }
    // Issue #644 — zero upcoming sessions site-wide (the server probed when the
    // first page was empty). Say so plainly, offer the actions that can change
    // it, and never render the old widen / show-all buttons that refetched
    // nothing. Loading, error, auth and filter states above always win.
    if (hasAnyUpcoming === false) {
      return (
        <section
          className="mt-6 px-5 pb-[calc(var(--bottom-nav-h)+var(--fab-clearance))]"
          data-testid="sessions-empty-sitewide"
          aria-live="polite"
        >
          <EmptyState
            icon={CalendarOff}
            title={t("sessions.empty.fallback.title")}
            description={t("sessions.empty.fallback.desc")}
            action={
              <div className="flex flex-col items-center gap-3">
                <HostSessionCta
                  label={t("sessions.empty.fallback.cta")}
                  headline={t("sessions.host.headline")}
                />
                <Link
                  to="/clubs"
                  className="inline-flex min-h-[44px] items-center rounded-full border border-border px-5 py-2 text-[11px] font-bold uppercase tracking-[0.22em] text-foreground focus-visible:ring-2 focus-visible:ring-emerald-glow focus-visible:outline-none"
                >
                  {t("tabs.clubs.label")}
                </Link>
              </div>
            }
          />
        </section>
      );
    }
    const tabCopy: Record<string, { title: string; description: string; cta?: string }> = {
      active: {
        title: "sessions.empty.active.title",
        description: "sessions.empty.active.desc",
      },
      upcoming: {
        title: "sessions.empty.upcoming.title",
        description: "sessions.empty.upcoming.desc",
      },
      hosting: {
        title: "sessions.empty.hosting.title",
        description: "sessions.empty.hosting.desc",
        cta: "sessions.empty.hosting.cta",
      },
      history: {
        title: "sessions.empty.history.title",
        description: "sessions.empty.history.desc",
      },
      invited: {
        title: "sessions.empty.invited.title",
        description: "sessions.empty.invited.desc",
      },
      pending: {
        title: "sessions.empty.pending.title",
        description: "sessions.empty.pending.desc",
      },
      completed: {
        title: "sessions.empty.completed.title",
        description: "sessions.empty.completed.desc",
      },
      archived: {
        title: "sessions.empty.archived.title",
        description: "sessions.empty.archived.desc",
      },
    };
    const copy =
      emptyTab && tabCopy[emptyTab]
        ? tabCopy[emptyTab]
        : {
            title: "sessions.empty.fallback.title",
            description: "sessions.empty.fallback.desc",
            cta: "sessions.empty.fallback.cta",
          };
    const ctaLabel = copy.cta ?? "sessions.empty.fallback.cta";
    const isHostingEmpty = emptyTab === "hosting";
    return (
      <section
        className="mt-6 px-5 pb-[calc(var(--bottom-nav-h)+var(--fab-clearance))]"
        data-testid={isHostingEmpty ? "sessions-empty-hosting" : undefined}
      >
        <EmptyState
          icon={CalendarOff}
          title={t(copy.title)}
          description={t(copy.description)}
          action={
            <HostSessionCta
              label={t(ctaLabel)}
              testId={isHostingEmpty ? "host-session-cta" : undefined}
            />
          }
        />
      </section>
    );
  }

  const items = rowVirtualizer.getVirtualItems();
  const totalSize = rowVirtualizer.getTotalSize();
  const scrollMargin = rowVirtualizer.options.scrollMargin;

  return (
    <section
      className="mt-6 px-5 pb-[calc(var(--bottom-nav-h)+var(--fab-clearance))]"
      aria-label={t("sessions.results.aria", { count: list.length })}
    >
      <div ref={parentRef} className="relative" style={{ height: totalSize }}>
        {items.map((vi) => {
          const s = list[vi.index];
          if (!s) return null;
          return (
            <div
              key={s.id}
              data-index={vi.index}
              ref={rowVirtualizer.measureElement}
              className="absolute inset-x-0 pb-3"
              style={{
                transform: `translateY(${vi.start - scrollMargin}px)`,
                contentVisibility: "auto",
                containIntrinsicSize: "240px",
              }}
            >
              <SessionRow
                s={s}
                highlighted={highlight === s.id}
                innerRef={highlight === s.id ? highlightRef : undefined}
                chatEligible={eligibleIds.includes(s.id)}
                unread={unreadMap[s.id] ?? 0}
              />
            </div>
          );
        })}
      </div>
      <div
        ref={sentinelRef}
        className="flex h-12 items-center justify-center"
        aria-live="polite"
        aria-busy={isFetchingNextPage}
      >
        {isFetchingNextPage ? (
          <span className="inline-flex items-center gap-2 text-[10px] uppercase tracking-[0.3em] text-mist">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            {t("sessions.loadingMore")}
          </span>
        ) : !hasNextPage && list.length > 0 ? (
          <span className="text-[10px] uppercase tracking-[0.3em] text-mist">
            {t("sessions.end")}
          </span>
        ) : null}
      </div>
    </section>
  );
}

function HistoryTruncatedBanner({ days }: { days: number }) {
  const { t } = useI18n();
  useEffect(() => {
    try {
      import("@/lib/analytics").then(({ track }) =>
        track("upgrade_banner_impression", {
          surface: "sessions_history",
          perk: "history.full",
          days,
        }),
      );
    } catch {}
  }, [days]);
  return (
    <div className="mb-3 mx-5 rounded-2xl border border-gold/30 bg-card/70 p-3 text-center">
      <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-gold">
        {t("sessions.historyDays", { days })}
      </p>
      <p className="mt-1 text-xs text-mist">{t("sessions.historyBody")}</p>
      <Link
        to="/membership"
        hash="pro"
        onClick={() => {
          try {
            import("@/lib/analytics").then(({ track }) =>
              track("upgrade_banner_click", {
                surface: "sessions_history",
                perk: "history.full",
                target_tier: "pro",
              }),
            );
          } catch {}
        }}
        className="mt-2 inline-flex rounded-full bg-gradient-gold px-4 py-1.5 text-[10px] font-bold uppercase tracking-[0.22em] text-onyx"
      >
        {t("sessions.historyCta")}
      </Link>
    </div>
  );
}
