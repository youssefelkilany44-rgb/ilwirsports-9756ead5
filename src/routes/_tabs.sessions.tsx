import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { ALLOWED_SPORTS } from "@/lib/allowed-sports";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useVirtualizer } from "@tanstack/react-virtual";
import { motion, LayoutGroup, AnimatePresence } from "framer-motion";
import { Search, MapPinned, Loader2, SlidersHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";
import { listNearbySessions } from "@/lib/sessions.functions";
import { useGeoStore } from "@/lib/geo";
import { useDistanceStore } from "@/lib/distance";
import { supabase } from "@/integrations/supabase/client";
import { SessionMapView } from "@/components/sessions/SessionMapView";
import { useScrollFps } from "@/lib/perf";
import { withAuthFallbackArray } from "@/lib/query-client";
import { useIsAuthLapsed } from "@/lib/auth-lapse";
import { AuthLapseEmpty } from "@/components/AuthLapseEmpty";
import { PremiumSessionCard } from "@/components/cards/PremiumSessionCard";
import {
  SessionsFilterSheet,
  DEFAULT_FILTERS,
  activeFilterCount,
  type SessionsFilterValues,
} from "@/components/sessions/SessionsFilterSheet";
import { SessionsCreateFab } from "@/components/sessions/SessionsCreateFab";

export const Route = createFileRoute("/_tabs/sessions")({
  validateSearch: (s: Record<string, unknown>) => ({
    highlight: typeof s.highlight === "string" ? s.highlight : undefined,
    filter: typeof s.filter === "string" ? s.filter : undefined,
    sport: typeof s.sport === "string" ? s.sport : undefined,
    skill: typeof s.skill === "string" ? s.skill : undefined,
    gender: typeof s.gender === "string" ? s.gender : undefined,
    tag: typeof s.tag === "string" ? s.tag : undefined,
  }),
  beforeLoad: async () => {
    if (typeof window === "undefined") return;
    const { data } = await supabase.auth.getSession();
    if (!data.session) throw redirect({ to: "/login" });
  },
  head: () => ({ meta: [{ title: "Sessions — ILWIR" }] }),
  component: SessionsPage,
});

const FEE_OPTIONS = [
  { v: "any", label: "All" },
  { v: "free", label: "Free" },
  { v: "paid", label: "Paid" },
] as const;
const WHEN_OPTIONS = [
  { v: "any", label: "Anytime" },
  { v: "today", label: "Today" },
  { v: "tomorrow", label: "Tomorrow" },
  { v: "week", label: "This week" },
] as const;
const SKILL_OPTIONS = [
  { v: "any", label: "All skills" },
  { v: "beginner", label: "Beginner" },
  { v: "intermediate", label: "Intermediate" },
  { v: "advanced", label: "Advanced" },
  { v: "pro", label: "Pro" },
] as const;
const GENDER_OPTIONS = [
  { v: "any", label: "Mixed" },
  { v: "male", label: "Men" },
  { v: "female", label: "Women" },
] as const;
const VISIBILITY_OPTIONS = [
  { v: "any", label: "All access" },
  { v: "public", label: "Public" },
  { v: "club", label: "Club" },
] as const;
const DISTANCE_OPTIONS = [
  { v: 5, label: "5 km" },
  { v: 10, label: "10 km" },
  { v: 25, label: "25 km" },
  { v: 50, label: "50 km" },
  { v: 100, label: "100 km" },
] as const;

function SessionsPage() {
  const { highlight, sport: sportSlug, skill: skillFromUrl, gender: genderFromUrl, tag } = Route.useSearch();
  const geo = useGeoStore();
  const [sportId, setSportId] = useState<string | null>(null);
  const [fee, setFee] = useState<"any" | "free" | "paid">("any");
  const [when, setWhen] = useState<"any" | "today" | "tomorrow" | "week">("any");
  const [skill, setSkill] = useState<"any" | "beginner" | "intermediate" | "advanced" | "pro">("any");
  const [gender, setGender] = useState<"any" | "male" | "female">("any");
  const [visibility, setVisibility] = useState<"any" | "public" | "club">("any");
  const [radiusKm, setRadiusKm] = useState<number>(50);
  const [barakah, setBarakah] = useState<boolean>(false);
  const [liveOnly, setLiveOnly] = useState<boolean>(false);
  const [moreOpen, setMoreOpen] = useState<boolean>(false);
  const [query, setQuery] = useState("");
  const [showMap, setShowMap] = useState(false);
  const [sortMode, setSortMode] = useState<"soonest" | "nearest">("soonest");
  const distancePrefs = useDistanceStore();
  const highlightRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (geo.status === "idle") geo.request();
  }, [geo]);

  const { data: sports } = useQuery({
    queryKey: ["sports"],
    queryFn: withAuthFallbackArray<{ id: string; name: string; slug: string }>(async () => {
      const { data, error } = await supabase
        .from("sports")
        .select("id,name,slug")
        .in("name", ALLOWED_SPORTS as unknown as string[])
        .order("name");
      if (error) throw error;
      return data ?? [];
    }),
  });

  // Apply incoming "Start matching" filters from a tapped card.
  useEffect(() => {
    if (sportSlug && sports?.length) {
      const found = sports.find((s) => s.slug === sportSlug || s.name === sportSlug);
      if (found) setSportId(found.id);
    }
  }, [sportSlug, sports]);
  useEffect(() => {
    if (skillFromUrl && ["beginner", "intermediate", "advanced", "pro"].includes(skillFromUrl)) {
      setSkill(skillFromUrl as any);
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
  const lapsed = useIsAuthLapsed();
  const {
    data,
    isLoading,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useInfiniteQuery({
    queryKey: ["nearby-sessions", { sportId, fee, when, query, radiusKm, lat: geo.lat, lng: geo.lng }],
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }) => {
      const { isAuthError } = await import("@/lib/query-client");
      const { markAuthLapse, isAuthLapsed } = await import("@/lib/auth-lapse");
      if (isAuthLapsed()) return { items: [], nextCursor: null };
      try {
        return (await fetchNearby({
          data: {
            lat: geo.lat,
            lng: geo.lng,
            radius_km: radiusKm,
            sport_id: sportId,
            fee,
            when,
            query: query || null,
            limit: 30,
            cursor: pageParam,
          },
        })) as any;
      } catch (err) {
        if (isAuthError(err)) {
          markAuthLapse();
          return { items: [], nextCursor: null };
        }
        throw err;
      }
    },
    getNextPageParam: (last: any) => last?.nextCursor ?? undefined,
    placeholderData: (prev) => prev,
    staleTime: 30_000,
  });

  // Background-prefetch the most likely next filter combinations on idle so
  // tapping a different fee/when/sport pill shows results instantly.
  //
  // Hardening:
  //  - When deps change we ABORT any prefetch still in-flight (AbortController)
  //    AND call qc.cancelQueries on each scheduled key so React Query stops
  //    pushing stale data into the cache.
  //  - Skip queries whose data is already in the cache and still fresh
  //    (`getQueryState`) — no redundant network.
  const qc = useQueryClient();
  useEffect(() => {
    if (typeof window === "undefined") return;
    const controller = new AbortController();
    const scheduledKeys: any[] = [];

    const ric: (cb: () => void) => number =
      "requestIdleCallback" in window
        ? (window as any).requestIdleCallback.bind(window)
        : (cb: () => void) => window.setTimeout(cb, 250) as unknown as number;

    const handle = ric(() => {
      if (controller.signal.aborted) return;
      const variants: Array<{ fee: typeof fee; when: typeof when }> = [];
      const fees: Array<typeof fee> = ["any", "free", "paid"];
      const whens: Array<typeof when> = ["any", "today", "tomorrow", "week"];
      for (const f of fees) for (const w of whens) {
        if (f === fee && w === when) continue;
        variants.push({ fee: f, when: w });
      }
      // Cap to keep memory + bandwidth bounded.
      for (const v of variants.slice(0, 6)) {
        if (controller.signal.aborted) return;
        const key = ["nearby-sessions", { sportId, fee: v.fee, when: v.when, query, radiusKm, lat: geo.lat, lng: geo.lng }];

        // Dedupe: skip if a recent successful result is already cached.
        const state = qc.getQueryState(key);
        const FRESH_MS = 30_000;
        if (state?.data && state.dataUpdatedAt && Date.now() - state.dataUpdatedAt < FRESH_MS) {
          continue;
        }
        // Dedupe: skip if a fetch is already in flight.
        if (state?.fetchStatus === "fetching") continue;

        scheduledKeys.push(key);
        qc.prefetchInfiniteQuery({
          queryKey: key,
          initialPageParam: null as string | null,
          queryFn: ({ signal }) => {
            // Race the React-Query signal with our own cleanup signal.
            if (controller.signal.aborted) {
              return Promise.reject(new DOMException("aborted", "AbortError"));
            }
            const onAbort = () => {
              // Forward our cleanup to the in-flight fetch.
              try {
                (signal as any)?.dispatchEvent?.(new Event("abort"));
              } catch {
                /* noop */
              }
            };
            controller.signal.addEventListener("abort", onAbort, { once: true });
            return (fetchNearby({
              data: {
                lat: geo.lat,
                lng: geo.lng,
                radius_km: radiusKm,
                sport_id: sportId,
                fee: v.fee,
                when: v.when,
                query: query || null,
                limit: 30,
                cursor: null,
              },
              signal,
            }) as any);
          },
        }).catch(() => {
          /* aborted or transient — ignore */
        });
      }
    });
    return () => {
      controller.abort();
      if ("cancelIdleCallback" in window) (window as any).cancelIdleCallback(handle);
      // Tell React Query to drop in-flight fetches we scheduled.
      for (const key of scheduledKeys) {
        qc.cancelQueries({ queryKey: key }).catch(() => {});
      }
    };
  }, [sportId, fee, when, query, radiusKm, geo.lat, geo.lng]); // eslint-disable-line react-hooks/exhaustive-deps

  const list = useMemo<any[]>(() => {
    const all = (data?.pages ?? []).flatMap((p: any) => p?.items ?? []);
    const filtered = all.filter((s: any) => {
      if (skill !== "any" && s.min_skill && s.min_skill !== skill) return false;
      if (gender !== "any" && s.gender && s.gender !== "any" && s.gender !== gender) return false;
      if (visibility !== "any" && s.visibility && s.visibility !== visibility) return false;
      if (barakah && !s.prayer_break) return false;
      if (liveOnly) {
        const cap = Math.max(1, s.capacity ?? 0);
        const taken = Math.max(0, s.joined_count ?? 0);
        if (taken >= cap) return false;
      }
      return true;
    });
    if (sortMode === "nearest") {
      // Sessions without a known distance fall to the bottom so users always
      // see geo-localized results first when they pick "Nearest".
      return [...filtered].sort((a, b) => {
        const da = a.distance_km ?? Number.POSITIVE_INFINITY;
        const db = b.distance_km ?? Number.POSITIVE_INFINITY;
        return da - db;
      });
    }
    return filtered;
  }, [data, skill, gender, visibility, barakah, liveOnly, sortMode]);

  const mapMarkers = useMemo(
    () =>
      list
        .filter((s: any) => s.lat != null && s.lng != null)
        .map((s: any) => ({ id: s.id, lat: s.lat, lng: s.lng, title: s.title })),
    [list],
  );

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

  return (
    <div className="pb-24">
      <section className="px-5 pt-5">
        <h1 className="font-display text-3xl font-bold text-pearl">Sessions</h1>
        <p className="mt-1 text-sm text-mist">Find your game. Book a pitch. Bring barakah.</p>

        <div className="mt-4 flex gap-2">
          <div className="flex flex-1 items-center gap-2 rounded-full border border-border bg-card px-4 py-2.5">
            <Search className="h-4 w-4 text-mist" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search title…"
              className="w-full bg-transparent text-sm text-pearl placeholder:text-mist focus:outline-none"
            />
          </div>
          <button
            onClick={() => setShowMap((v) => !v)}
            className={cn(
              "grid h-10 w-10 place-items-center rounded-full border transition",
              showMap
                ? "border-emerald-core bg-emerald-core/15 text-emerald-glow"
                : "border-border bg-card text-mist",
            )}
            aria-label="Toggle map"
          >
            <MapPinned className="h-4 w-4" />
          </button>
        </div>

        <LayoutGroup id="sessions-filters">
          <PillRow>
            <Pill groupId="sport" active={!sportId} onClick={() => setSportId(null)}>
              All sports
            </Pill>
            {sports?.map((s: any) => (
              <Pill
                groupId="sport"
                key={s.id}
                active={sportId === s.id}
                onClick={() => setSportId(s.id)}
              >
                {s.name}
              </Pill>
            ))}
          </PillRow>

          <PillRow className="mt-2">
            {WHEN_OPTIONS.map((o) => (
              <Pill groupId="when" key={o.v} active={when === o.v} onClick={() => setWhen(o.v)}>
                {o.label}
              </Pill>
            ))}
            <Divider />
            {FEE_OPTIONS.map((o) => (
              <Pill groupId="fee" key={o.v} active={fee === o.v} onClick={() => setFee(o.v)}>
                {o.label}
              </Pill>
            ))}
          </PillRow>

          <PillRow className="mt-2">
            {SKILL_OPTIONS.map((o) => (
              <Pill
                groupId="skill"
                key={o.v}
                active={skill === o.v}
                onClick={() => setSkill(o.v as any)}
              >
                {o.label}
              </Pill>
            ))}
            <Divider />
            {GENDER_OPTIONS.map((o) => (
              <Pill
                groupId="gender"
                key={o.v}
                active={gender === o.v}
                onClick={() => setGender(o.v as any)}
              >
                {o.label}
              </Pill>
            ))}
          </PillRow>

          <PillRow className="mt-2">
            <Pill
              groupId="sort"
              active={sortMode === "soonest"}
              onClick={() => setSortMode("soonest")}
            >
              Soonest
            </Pill>
            <Pill
              groupId="sort"
              active={sortMode === "nearest"}
              onClick={() => setSortMode("nearest")}
            >
              Nearest
            </Pill>
            <Divider />
            {(["auto", "km", "mi"] as DistanceUnit[]).map((u) => (
              <Pill
                groupId="dist-unit"
                key={u}
                active={distancePrefs.unit === u}
                onClick={() => distancePrefs.setUnit(u)}
              >
                {u === "auto" ? "Auto" : u.toUpperCase()}
              </Pill>
            ))}
            <Divider />
            {([0.1, 0.5, 1] as DistancePrecision[]).map((p) => (
              <Pill
                groupId="dist-precision"
                key={p}
                active={distancePrefs.precision === p}
                onClick={() => distancePrefs.setPrecision(p)}
              >
                ±{p} km
              </Pill>
            ))}
          </PillRow>

          <PillRow className="mt-2">
            {DISTANCE_OPTIONS.map((o) => (
              <Pill
                groupId="distance"
                key={o.v}
                active={radiusKm === o.v}
                onClick={() => setRadiusKm(o.v)}
              >
                {o.label}
              </Pill>
            ))}
            <Divider />
            <Pill
              groupId="live"
              active={liveOnly}
              onClick={() => setLiveOnly((v) => !v)}
            >
              Has slots
            </Pill>
            <Pill
              groupId="barakah"
              active={barakah}
              onClick={() => setBarakah((v) => !v)}
              tone="gold"
            >
              <Moon className="mr-1 inline h-3 w-3" /> Barakah
            </Pill>
            <Pill
              groupId="more"
              active={moreOpen}
              onClick={() => setMoreOpen((v) => !v)}
            >
              {moreOpen ? "Less" : "More"}
            </Pill>
          </PillRow>

          {moreOpen && (
            <PillRow className="mt-2">
              {VISIBILITY_OPTIONS.map((o) => (
                <Pill
                  groupId="visibility"
                  key={o.v}
                  active={visibility === o.v}
                  onClick={() => setVisibility(o.v as any)}
                >
                  {o.label}
                </Pill>
              ))}
            </PillRow>
          )}
        </LayoutGroup>

        {showMap && geo.lat != null && geo.lng != null && (
          <div className="mt-4">
            <SessionMapView
              center={{ lat: geo.lat, lng: geo.lng }}
              markers={mapMarkers}
              height={280}
            />
          </div>
        )}
      </section>

      <SessionsList
        list={list}
        rawCount={(data?.pages ?? []).reduce((n: number, p: any) => n + (p?.items?.length ?? 0), 0)}
        genderFilter={gender}
        onClearGender={() => setGender("any")}
        isLoading={isLoading}
        highlight={highlight ?? null}
        highlightRef={highlightRef}
        sentinelRef={sentinelRef}
        isFetchingNextPage={isFetchingNextPage}
        hasNextPage={!!hasNextPage}
      />

      <Link
        to="/sessions/new"
        className="fixed bottom-[calc(var(--bottom-nav-h)+1rem)] right-5 z-40 grid h-14 w-14 place-items-center rounded-full bg-gradient-emerald text-primary-foreground glow-emerald-md premium-shine transition-transform duration-[var(--dur-base)] ease-[var(--ease-spring)] hover:scale-[1.04] active:scale-[0.94]"
        aria-label="Create session"
      >
        <Plus className="h-6 w-6" />
      </Link>
    </div>
  );
}

function PillRow({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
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
}: {
  s: any;
  highlighted?: boolean;
  innerRef?: React.Ref<HTMLDivElement>;
}) {
  return <PremiumSessionCard s={s} highlighted={highlighted} innerRef={innerRef} />;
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
  isLoading,
  highlight,
  highlightRef,
  sentinelRef,
  isFetchingNextPage,
  hasNextPage,
}: {
  list: any[];
  rawCount: number;
  genderFilter: "any" | "male" | "female";
  onClearGender: () => void;
  isLoading: boolean;
  highlight: string | null;
  highlightRef: React.MutableRefObject<HTMLDivElement | null>;
  sentinelRef: React.MutableRefObject<HTMLDivElement | null>;
  isFetchingNextPage: boolean;
  hasNextPage: boolean;
}) {
  const parentRef = useRef<HTMLDivElement | null>(null);
  const lapsed = useIsAuthLapsed();
  const rowVirtualizer = useVirtualizer({
    count: list.length,
    getScrollElement: () => (typeof window !== "undefined" ? (document.scrollingElement as HTMLElement) : null),
    estimateSize: () => 240, // px — typical PremiumSessionCard incl. spacing
    overscan: 6,
    measureElement: (el) => el.getBoundingClientRect().height,
  });

  // Track scroll FPS + virtualization effectiveness for this list.
  useScrollFps("sessions-list", () => ({
    rendered: rowVirtualizer.getVirtualItems().length,
    total: list.length,
  }));

  if (isLoading && list.length === 0) {
    return (
      <section className="mt-6 space-y-3 px-5">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="h-40 animate-pulse rounded-3xl border border-border bg-card" />
        ))}
      </section>
    );
  }
  if (!isLoading && list.length === 0) {
    if (lapsed) return <AuthLapseEmpty />;
    // Filter-only empty state: nearby sessions exist, but the active gender
    // filter excluded them all. Surface that clearly so the user knows the
    // results are filtered and how to undo it.
    if (rawCount > 0 && genderFilter !== "any") {
      const label = genderFilter === "male" ? "Men only" : "Women only";
      return (
        <section className="mt-6 px-5" data-testid="sessions-empty-filtered">
          <div className="rounded-3xl border border-border bg-card p-8 text-center">
            <p className="font-display text-lg font-bold text-pearl">No matches for {label}</p>
            <p className="mt-1 text-sm text-mist">
              Nearby sessions are filtered by gender. Try switching to Mixed to see everything.
            </p>
            <button
              type="button"
              onClick={onClearGender}
              className="mt-4 inline-flex rounded-full bg-gradient-emerald px-5 py-2 text-[11px] font-bold uppercase tracking-[0.22em] text-primary-foreground"
            >
              Show all genders
            </button>
          </div>
        </section>
      );
    }
    return (
      <section className="mt-6 px-5">
        <div className="rounded-3xl border border-border bg-card p-8 text-center">
          <p className="font-display text-lg font-bold text-pearl">No sessions yet</p>
          <p className="mt-1 text-sm text-mist">Be the first to host one in your area.</p>
          <Link
            to="/sessions/new"
            className="mt-4 inline-flex rounded-full bg-gradient-emerald px-5 py-2 text-[11px] font-bold uppercase tracking-[0.22em] text-primary-foreground"
          >
            Host a session
          </Link>
        </div>
      </section>
    );
  }

  const items = rowVirtualizer.getVirtualItems();
  const totalSize = rowVirtualizer.getTotalSize();

  return (
    <section className="mt-6 px-5">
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
              style={{ transform: `translateY(${vi.start}px)` }}
            >
              <SessionRow
                s={s}
                highlighted={highlight === s.id}
                innerRef={highlight === s.id ? highlightRef : undefined}
              />
            </div>
          );
        })}
      </div>
      <div ref={sentinelRef} className="flex h-12 items-center justify-center">
        {isFetchingNextPage ? (
          <Loader2 className="h-4 w-4 animate-spin text-mist" />
        ) : !hasNextPage && list.length > 0 ? (
          <span className="text-[10px] uppercase tracking-[0.3em] text-mist">End of list</span>
        ) : null}
      </div>
    </section>
  );
}
