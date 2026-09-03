import * as React from "react";
import { Link } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { Radar, MapPin, Flame, Users, TrendingUp, Satellite, WifiOff, Info } from "lucide-react";
import { motion, useMotionValue, useTransform, animate } from "framer-motion";
import { useMotionPreference } from "@/hooks/use-motion-preference";
import { useGeoStore } from "@/lib/geo";
import { haversine } from "@/lib/geo";
import { createSafeChannel } from "@/integrations/supabase/safe-channel";
import { track } from "@/lib/analytics";
import type { DiscoverySession } from "@/lib/discovery";
import { fillPct } from "@/lib/discovery";
import { GpsDiagnosticsPanel } from "@/components/location/GpsDiagnosticsPanel";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";

/**
 * "LIVE NEAR YOU" — premium discovery surface.
 *
 * Replaces the old static "N sessions starting soon" badge with dynamic local
 * activity intelligence derived strictly from real backend session data:
 *  - thisWeek count, nearby count, tonight count, almost-full count
 *  - top trending sport in the upcoming window
 *  - personalized one-line insight
 *
 * No "Quick Join" CTA. Background uses oversized blurred typography
 * (PLAY / LIVE / ACTIVE / NEARBY / THIS WEEK) with parallax drift, breathing
 * emerald glow rings, floating particles and animated stat chips.
 */

type Props = {
  /** Upcoming sessions (next 7 days), already filtered to non-cancelled. */
  sessions?: DiscoverySession[];
  /** Map of sessionId -> joined count, for almost-full computation. */
  joinedCounts?: Record<string, number>;
  /** City label, falls back to geo store area, then "your area". */
  city?: string;
  /** Optional id of the closest live session for deep-link. */
  liveSessionId?: string;
  /** User's preferred radius in km — used for "within Nkm" copy. Defaults to 15. */
  preferredDistanceKm?: number;
  /** Render a static, layout-stable skeleton while data is loading. */
  loading?: boolean;
  /** Geolocation lifecycle from useGeoStore — used to show "locating" state. */
  locationStatus?: "idle" | "loading" | "granted" | "denied" | "unavailable";
};

const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;
/** Default radius when the user hasn't tuned a preferred distance yet. */
const DEFAULT_RADIUS_KM = 15;
/** Progressive expansion ladder for tonight / this-week fallbacks. */
const RADIUS_LADDER_KM = [15, 25, 50, 100];
/**
 * Snap raw GPS coords to ~1km grid so micro-jitter (walking/standing) doesn't
 * recompute the nearby list. Only meaningful movement crosses a grid cell.
 */
const STABLE_GRID_DECIMALS = 2; // ~1.1km at the equator

/** Progressive radius search — returns the first radius that yields >0 results. */
function progressiveCount(
  sessions: DiscoverySession[],
  geo: { lat: number; lng: number } | null,
  predicate: (s: DiscoverySession) => boolean,
  startKm: number,
): { count: number; radiusKm: number; expanded: boolean } {
  const ladder = RADIUS_LADDER_KM.filter((r) => r >= startKm);
  if (ladder[0] !== startKm) ladder.unshift(startKm);
  // No geo — predicate-only count, no expansion.
  if (!geo) {
    let c = 0;
    for (const s of sessions) if (predicate(s)) c += 1;
    return { count: c, radiusKm: startKm, expanded: false };
  }
  for (const r of ladder) {
    let c = 0;
    for (const s of sessions) {
      if (!predicate(s)) continue;
      if (s.lat == null || s.lng == null) continue;
      if (haversine(geo.lat, geo.lng, s.lat, s.lng) <= r) c += 1;
    }
    if (c > 0) return { count: c, radiusKm: r, expanded: r > startKm };
  }
  return { count: 0, radiusKm: ladder[ladder.length - 1], expanded: true };
}

type Facts = {
  thisWeek: number;
  nearby: number;
  tonight: number;
  almostFull: number;
  topSport: string | null;
  topSportCount: number;
  radiusKm: number;
};

export function computeFacts(
  sessions: DiscoverySession[],
  joined: Record<string, number>,
  geo: { lat: number; lng: number } | null,
  radiusKm: number,
  now: Date,
): Facts {
  const weekEnd = now.getTime() + 7 * DAY;
  const todayEnd = new Date(now);
  todayEnd.setHours(23, 59, 59, 999);
  const sportCount = new Map<string, number>();
  let thisWeek = 0;
  let nearby = 0;
  let tonight = 0;
  let almostFull = 0;

  for (const s of sessions) {
    const t = new Date(s.start_at).getTime();
    if (t < now.getTime() || t > weekEnd) continue;
    thisWeek += 1;

    const sport = s.sports?.name?.trim();
    if (sport) sportCount.set(sport, (sportCount.get(sport) ?? 0) + 1);

    if (geo && s.lat != null && s.lng != null) {
      const d = haversine(geo.lat, geo.lng, s.lat, s.lng);
      if (d <= radiusKm) nearby += 1;
    }

    if (t <= todayEnd.getTime()) {
      const hr = new Date(s.start_at).getHours();
      if (hr >= 18 && hr <= 23) tonight += 1;
    }

    const j = joined[s.id] ?? 0;
    if (fillPct(s, j) >= 70) almostFull += 1;
  }

  let topSport: string | null = null;
  let topSportCount = 0;
  for (const [name, n] of sportCount.entries()) {
    if (n > topSportCount) {
      topSport = name;
      topSportCount = n;
    }
  }

  return { thisWeek, nearby, tonight, almostFull, topSport, topSportCount, radiusKm };
}

export function pickHeadline(f: Facts, city: string): string {
  if (f.nearby > 0) {
    return f.topSport
      ? `${f.nearby} ${f.topSport.toLowerCase()} ${f.nearby === 1 ? "session" : "sessions"} within ${f.radiusKm}km`
      : `${f.nearby} ${f.nearby === 1 ? "session" : "sessions"} within ${f.radiusKm}km`;
  }
  if (f.tonight > 0) {
    return `${f.tonight} evening ${f.tonight === 1 ? "session" : "sessions"} near you tonight`;
  }
  if (f.thisWeek > 0) {
    return `${f.thisWeek} ${f.thisWeek === 1 ? "session" : "sessions"} this week near you`;
  }
  return `${city} is quiet right now`;
}

export function pickInsight(f: Facts, city: string): string {
  if (f.almostFull >= 3) return `${f.almostFull} sessions are filling up — momentum is building.`;
  if (f.tonight > 0 && f.topSport)
    return `Evening ${f.topSport.toLowerCase()} sessions are trending nearby.`;
  if (f.topSport && f.topSportCount >= 3)
    return `${f.topSport} is most active around ${city} this week.`;
  if (f.nearby > 0) return `Players near ${city} are joining more sessions this week.`;
  if (f.thisWeek > 0) return `Expand your radius to discover more sessions nearby.`;
  return `Be the first to host nearby — your community is waiting.`;
}

/** Smoothly counts up to a target integer. */
function useCountUp(target: number, reduced: boolean) {
  const mv = useMotionValue(0);
  const [val, setVal] = React.useState(0);
  React.useEffect(() => {
    if (reduced) {
      setVal(target);
      mv.set(target);
      return;
    }
    const controls = animate(mv, target, {
      duration: 0.9,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (v) => setVal(Math.round(v)),
    });
    return () => controls.stop();
  }, [target, reduced, mv]);
  return val;
}

export function LiveNearYou({
  sessions = [],
  joinedCounts = {},
  city,
  liveSessionId,
  preferredDistanceKm,
  loading = false,
  locationStatus,
}: Props) {
  // Static-premium: force reduced motion for this card. The radar ping rings,
  // floating particles, parallax word drift, breathing glow ring, and stat
  // glow pulses were running infinitely on the home feed. The card now
  // renders fully static; the live data still updates as usual.
  useMotionPreference();
  const reduced = true;

  const lat = useGeoStore((s) => s.lat);
  const lng = useGeoStore((s) => s.lng);
  const area = useGeoStore((s) => s.area);
  const storeStatus = useGeoStore((s) => s.status);
  const confidence = useGeoStore((s) => s.confidence);
  const status = locationStatus ?? storeStatus;

  // Quantize coords to a ~1km grid so tiny GPS drift doesn't churn the list.
  // Only meaningful movement (crossing a grid cell) recomputes facts.
  const stableLat = lat != null ? Number(lat.toFixed(STABLE_GRID_DECIMALS)) : null;
  const stableLng = lng != null ? Number(lng.toFixed(STABLE_GRID_DECIMALS)) : null;
  const geo = stableLat != null && stableLng != null ? { lat: stableLat, lng: stableLng } : null;
  const cityLabel = city ?? area ?? "your area";
  const radiusKm = preferredDistanceKm ?? DEFAULT_RADIUS_KM;

  // Smart distance gate: when geo is known, only sessions within radius feed
  // the headline + stat counts. When geo is unknown, fall back to the full
  // upcoming list so the surface still shows something useful.
  const scopedSessions = React.useMemo(() => {
    if (!geo) return sessions;
    return sessions.filter((s) => {
      if (s.lat == null || s.lng == null) return false;
      return haversine(geo.lat, geo.lng, s.lat, s.lng) <= radiusKm;
    });
  }, [sessions, geo, radiusKm]);

  const facts = React.useMemo(
    () => computeFacts(scopedSessions, joinedCounts, geo, radiusKm, new Date()),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [scopedSessions, joinedCounts, stableLat, stableLng, radiusKm],
  );

  // Progressive-radius discovery — strict at preferred km first, expands only
  // when the closest band is empty. Never fakes proximity.
  const progressive = React.useMemo(() => {
    const now = Date.now();
    const weekEnd = now + 7 * DAY;
    const todayEnd = new Date();
    todayEnd.setHours(23, 59, 59, 999);
    const inWindow = (s: DiscoverySession) => {
      const t = +new Date(s.start_at);
      return t >= now && t <= weekEnd;
    };
    const isTonight = (s: DiscoverySession) => {
      const t = +new Date(s.start_at);
      return t >= now && t <= todayEnd.getTime();
    };
    const tonight = progressiveCount(sessions, geo, isTonight, radiusKm);
    const week = progressiveCount(sessions, geo, inWindow, radiusKm);
    return { tonight, week };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessions, stableLat, stableLng, radiusKm]);

  // Realtime: invalidate discovery feed when sessions or participants change.
  // Debounced so a burst of joins doesn't thrash the query.
  const queryClient = useQueryClient();
  React.useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const invalidate = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        queryClient.invalidateQueries({ queryKey: ["discovery-feed"] });
      }, 600);
    };
    const cleanup = createSafeChannel("live-near-you", (ch) =>
      ch
        .on("postgres_changes", { event: "*", schema: "public", table: "sessions" }, invalidate)
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "session_participants" },
          invalidate,
        ),
    );
    return () => {
      if (timer) clearTimeout(timer);
      cleanup();
    };
  }, [queryClient]);

  // Analytics: discovery latency + GPS confidence accuracy.
  // Tracks how often cached vs precise location drives the nearby list.
  const lastUpdated = useGeoStore((s) => s.lastUpdated);
  const ttffMs = useGeoStore((s) => s.ttffMs);
  const reportedConfidenceRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (!geo) return;
    const key = `${confidence}::${stableLat}::${stableLng}::${facts.nearby}`;
    if (reportedConfidenceRef.current === key) return;
    reportedConfidenceRef.current = key;
    track("discovery.nearby_rendered", {
      confidence,
      from_cache: confidence === "cached",
      nearby_count: facts.nearby,
      tonight_count: progressive.tonight.count,
      week_count: progressive.week.count,
      radius_km: radiusKm,
      tonight_expanded_to_km: progressive.tonight.expanded ? progressive.tonight.radiusKm : null,
      week_expanded_to_km: progressive.week.expanded ? progressive.week.radiusKm : null,
      ttff_ms: ttffMs,
      gps_age_ms: lastUpdated ? Date.now() - lastUpdated : null,
      __dedupe_key: `${confidence}::${radiusKm}`,
      __dedupe_ms: 4000,
    });
  }, [
    confidence,
    geo,
    stableLat,
    stableLng,
    facts.nearby,
    progressive.tonight.count,
    progressive.tonight.expanded,
    progressive.tonight.radiusKm,
    progressive.week.count,
    progressive.week.expanded,
    progressive.week.radiusKm,
    radiusKm,
    ttffMs,
    lastUpdated,
  ]);

  // GPS diagnostics panel (opened from badge tap).
  const [diagOpen, setDiagOpen] = React.useState(false);
  function openDiag(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    track("discovery.gps_diag_opened", { confidence, status });
    setDiagOpen(true);
  }

  // NOTE: loading / locating early returns moved AFTER all hooks below to
  // keep hook order stable across renders (React error #310 regression).

  // Premium copy overrides: never show "quiet right now" in UI. Pure helpers
  // (pickHeadline/pickInsight) keep their test-bound strings.
  const allZero =
    facts.nearby === 0 && progressive.tonight.count === 0 && progressive.week.count === 0;
  const rawHeadline = pickHeadline(facts, cityLabel);

  // Rotating intelligent empty-state headlines — alive, sporty, energetic.
  const ENERGY_HEADLINES = React.useMemo(
    () => [
      "Live athlete radar active",
      `${cityLabel} is ready for the next kickoff`,
      "Brotherhood energy starts nearby",
      "Nearby players are waiting for momentum",
      "Start the energy tonight",
    ],
    [cityLabel],
  );
  const rotatingHeadline = React.useMemo(() => {
    // Stable per ~30s window so it doesn't flicker on every render.
    const bucket = Math.floor(Date.now() / 30000);
    return ENERGY_HEADLINES[bucket % ENERGY_HEADLINES.length];
  }, [ENERGY_HEADLINES]);

  const headline = allZero
    ? rotatingHeadline
    : rawHeadline.endsWith("quiet right now")
      ? `${progressive.week.count} ${progressive.week.count === 1 ? "session" : "sessions"} within ${progressive.week.radiusKm} km this week`
      : rawHeadline;

  // AI-style helper line explaining WHY content appears.
  const rawInsight = pickInsight(facts, cityLabel);
  const insight = allZero
    ? "Scanning the athlete network around you — the radar stays live 24/7."
    : facts.nearby > 0 && facts.topSport
      ? `Prioritizing ${facts.topSport.toLowerCase()} within ${radiusKm} km`
      : progressive.week.expanded && facts.nearby === 0
        ? `Showing broader nearby discovery — expanding beyond ${radiusKm} km`
        : progressive.tonight.count > 0
          ? "Trending evening sessions nearby"
          : rawInsight;

  // Live confidence pill — premium AI-intelligence state.
  type DiscoveryState = {
    label: string;
    dot: string;
    cls: string;
  };
  const discoveryState: DiscoveryState =
    facts.nearby >= 3
      ? {
          label: "Strong nearby match",
          dot: "bg-emerald-glow",
          cls: "border-emerald-core/40 bg-emerald-core/10 text-emerald-glow",
        }
      : progressive.tonight.count > 0 && !progressive.tonight.expanded
        ? {
            label: "Trending tonight",
            dot: "bg-fuchsia-300",
            cls: "border-fuchsia-400/40 bg-fuchsia-500/10 text-fuchsia-200",
          }
        : progressive.week.expanded || progressive.tonight.expanded
          ? {
              label: "Expanding discovery",
              dot: "bg-gold",
              cls: "border-gold/40 bg-gold/10 text-gold",
            }
          : {
              label: "Live radar active",
              dot: "bg-sky-300",
              cls: "border-sky-400/40 bg-sky-500/10 text-sky-200",
            };

  // Whether the card is currently using expanded (>preferred radius) discovery
  // because the preferred 15km band yielded too few results. Drives the info
  // tooltip + the "Expanding discovery" pill.
  const isExpandedDiscovery = progressive.week.expanded || progressive.tonight.expanded;
  const expandedToKm = Math.max(
    progressive.week.expanded ? progressive.week.radiusKm : radiusKm,
    progressive.tonight.expanded ? progressive.tonight.radiusKm : radiusKm,
  );

  // Analytics: fire when the discovery-state pill, headline, or insight string
  // transitions to a new value. Lets us measure how often users land on a
  // "Strong nearby match" vs an "Expanding discovery" experience.
  const prevStateRef = React.useRef<string | null>(null);
  const prevHeadlineRef = React.useRef<string | null>(null);
  const prevInsightRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    const prev = prevStateRef.current;
    if (prev !== null && prev !== discoveryState.label) {
      track("discovery.state_changed", {
        from: prev,
        to: discoveryState.label,
        nearby: facts.nearby,
        tonight: progressive.tonight.count,
        week: progressive.week.count,
        radius_km: radiusKm,
        expanded: isExpandedDiscovery,
        expanded_to_km: isExpandedDiscovery ? expandedToKm : null,
      });
    }
    prevStateRef.current = discoveryState.label;
  }, [
    discoveryState.label,
    facts.nearby,
    progressive.tonight.count,
    progressive.week.count,
    radiusKm,
    isExpandedDiscovery,
    expandedToKm,
  ]);
  React.useEffect(() => {
    const prev = prevHeadlineRef.current;
    if (prev !== null && prev !== headline) {
      track("discovery.headline_changed", {
        from: prev,
        to: headline,
        all_zero: allZero,
        state: discoveryState.label,
      });
    }
    prevHeadlineRef.current = headline;
  }, [headline, allZero, discoveryState.label]);
  React.useEffect(() => {
    const prev = prevInsightRef.current;
    if (prev !== null && prev !== insight) {
      track("discovery.insight_changed", {
        from: prev,
        to: insight,
        expanded: isExpandedDiscovery,
        state: discoveryState.label,
      });
    }
    prevInsightRef.current = insight;
  }, [insight, isExpandedDiscovery, discoveryState.label]);

  // Animated stat counters — use progressive values for tonight/this-week.
  const nearbyN = useCountUp(facts.nearby, reduced);
  const weekN = useCountUp(progressive.week.count, reduced);
  const tonightN = useCountUp(progressive.tonight.count, reduced);

  // Parallax for background typography
  const drift = useMotionValue(0);
  React.useEffect(() => {
    if (reduced) return;
    const c = animate(drift, 1, {
      duration: 18,
      ease: "linear",
      repeat: Infinity,
      repeatType: "reverse",
    });
    return () => c.stop();
  }, [reduced, drift]);
  const xA = useTransform(drift, [0, 1], [-20, 20]);
  const xB = useTransform(drift, [0, 1], [10, -14]);
  const xC = useTransform(drift, [0, 1], [-8, 14]);

  const linkProps = liveSessionId
    ? ({ to: "/sessions/map", search: { focus: liveSessionId, mode: "discover" } } as const)
    : ({ to: "/sessions/map", search: { mode: "discover" } } as const);

  // Deterministic particle positions (no SSR mismatch).
  const particles = Array.from({ length: 10 }).map((_, i) => ({
    left: `${(i * 11 + 5) % 95}%`,
    delay: (i * 0.35) % 3,
    duration: 5 + (i % 4),
    size: 3 + (i % 3),
  }));

  const bgWords = [
    { text: "PLAY", x: xA, top: "8%", left: "-4%", size: "text-[120px]" },
    { text: "LIVE", x: xB, top: "38%", right: "-6%", size: "text-[96px]" },
    { text: "ACTIVE", x: xC, top: "62%", left: "-8%", size: "text-[84px]" },
  ];

  const chips: { icon: React.ReactNode; label: string; tone: "emerald" | "gold" | "rose" }[] = [];
  if (facts.almostFull > 0)
    chips.push({
      icon: <Flame className="h-3 w-3" />,
      label: `${facts.almostFull} filling up`,
      tone: "rose",
    });
  if (facts.topSport && facts.topSportCount >= 2)
    chips.push({
      icon: <TrendingUp className="h-3 w-3" />,
      label: `${facts.topSport} trending`,
      tone: "gold",
    });
  if (facts.nearby > 0)
    chips.push({
      icon: <MapPin className="h-3 w-3" />,
      label: `Popular within ${radiusKm}km`,
      tone: "emerald",
    });
  if (chips.length === 0)
    chips.push({
      icon: <DiamondIcon className="h-3 w-3" />,
      label: "Be the first to host",
      tone: "gold",
    });

  // ── Conditional early returns (kept AFTER all hooks for stable hook order) ──
  if (loading) {
    return (
      <div
        aria-busy="true"
        aria-live="polite"
        className="relative mx-5 mt-5 block min-h-[260px] overflow-hidden rounded-[28px] border border-border bg-gradient-onyx p-5 shadow-elegant"
      >
        <div className="flex items-center gap-3">
          <div className="h-11 w-11 animate-pulse rounded-2xl bg-emerald-core/15" />
          <div className="flex-1 space-y-2">
            <div className="h-2 w-24 animate-pulse rounded bg-pearl/10" />
            <div className="h-3 w-3/4 animate-pulse rounded bg-pearl/15" />
          </div>
        </div>
        <div className="mt-4 grid grid-cols-3 gap-2">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="h-[58px] animate-pulse rounded-2xl border border-border/60 bg-onyx/40"
            />
          ))}
        </div>
        <div className="mt-3 h-3 w-2/3 animate-pulse rounded bg-pearl/10" />
        <div className="mt-3 flex gap-1.5">
          <div className="h-4 w-20 animate-pulse rounded-full bg-pearl/10" />
          <div className="h-4 w-24 animate-pulse rounded-full bg-pearl/10" />
        </div>
      </div>
    );
  }

  if (!geo && status === "loading") {
    return (
      <div
        aria-busy="true"
        aria-live="polite"
        className="relative mx-5 mt-5 block min-h-[160px] overflow-hidden rounded-[28px] border border-border bg-gradient-onyx p-5 shadow-elegant"
      >
        <div className="flex items-center gap-3">
          <div className="relative grid h-11 w-11 place-items-center rounded-2xl bg-emerald-core/10">
            <Radar className="h-5 w-5 animate-pulse text-emerald-glow" />
            {!reduced && (
              <motion.span
                aria-hidden
                className="absolute inset-0 rounded-2xl border border-emerald-glow/40"
                animate={{ scale: [1, 1.4, 1.7], opacity: [0.6, 0.1, 0] }}
                transition={{ duration: 2, repeat: Infinity, ease: "easeOut" }}
              />
            )}
          </div>
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-emerald-glow">
              Live near you
            </p>
            <p className="mt-0.5 font-display text-[16px] font-bold leading-tight text-pearl">
              Finding your position…
            </p>
            <p className="mt-1 text-[11px] leading-snug text-mist">
              Showing the full session feed if GPS takes more than a moment.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <Link
      {...linkProps}
      aria-label={`Discovery: ${headline}. ${insight}`}
      className="group relative mx-5 mt-5 block min-h-[260px] overflow-hidden rounded-[28px] border border-border bg-gradient-onyx p-5 shadow-elegant transition hover:border-emerald-core/50"
    >
      {/* Breathing emerald glow ring */}
      {!reduced && (
        <motion.div
          aria-hidden
          className="pointer-events-none absolute -inset-px rounded-[28px]"
          style={{
            background:
              "radial-gradient(60% 80% at 20% 10%, oklch(0.68 0.16 158 / 0.18), transparent 65%), radial-gradient(40% 60% at 90% 90%, oklch(0.78 0.12 82 / 0.10), transparent 70%)",
          }}
          animate={{ opacity: [0.7, 1, 0.7] }}
          transition={{ duration: 4.5, repeat: Infinity, ease: "easeInOut" }}
        />
      )}

      {/* Oversized blurred typography — parallax */}
      <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
        {bgWords.map((w, i) => (
          <motion.span
            key={i}
            style={{
              x: reduced ? 0 : w.x,
              top: w.top,
              left: w.left,
              right: w.right,
            }}
            className={`absolute font-display ${w.size} font-black uppercase leading-none tracking-tighter text-pearl/[0.035] blur-[2px] select-none`}
          >
            {w.text}
          </motion.span>
        ))}
      </div>

      {/* Floating particles */}
      {!reduced && (
        <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
          {particles.map((p, i) => (
            <motion.span
              key={i}
              className="absolute bottom-0 rounded-full bg-emerald-glow/30 blur-[1px]"
              style={{ left: p.left, width: p.size, height: p.size }}
              initial={{ y: 0, opacity: 0 }}
              animate={{ y: -140, opacity: [0, 0.8, 0] }}
              transition={{
                duration: p.duration,
                delay: p.delay,
                repeat: Infinity,
                ease: "easeOut",
              }}
            />
          ))}
        </div>
      )}

      {/* Header row */}
      <div className="relative flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="relative grid h-11 w-11 place-items-center rounded-2xl bg-emerald-core/10">
            {/* Static radar decoration — concentric rings + crosshair, no animation */}
            <span
              aria-hidden
              className="absolute inset-0 rounded-2xl border border-emerald-glow/40"
            />
            <span
              aria-hidden
              className="absolute inset-1 rounded-xl border border-emerald-glow/25"
            />
            <span
              aria-hidden
              className="absolute inset-2 rounded-lg border border-emerald-glow/15"
            />
            <Radar className="relative h-5 w-5 text-emerald-glow" />
          </div>
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.3em] text-emerald-glow">
              <span className="relative inline-flex h-1.5 w-1.5">
                {!reduced && (
                  <span className="absolute inline-flex h-full w-full rounded-full bg-emerald-glow opacity-75 animate-ping" />
                )}
                <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-glow" />
              </span>
              Live near you
            </p>
            <p
              className="mt-0.5 font-display text-[17px] font-bold leading-tight text-pearl"
              aria-live="polite"
              aria-atomic="true"
            >
              {headline}
            </p>

            <p className="mt-1 text-[11px] leading-snug text-mist">
              {confidence === "precise"
                ? `Live accurate sessions within ${radiusKm} km of you`
                : confidence === "approximate"
                  ? `Approximate discovery active — within ~${radiusKm} km`
                  : confidence === "cached"
                    ? `Using your last known area — refreshing in the background`
                    : `Showing live sessions within ${radiusKm} km of your location`}
            </p>
          </div>
        </div>
        <GpsBadge confidence={confidence} status={status} reduced={reduced} onClick={openDiag} />
        <GpsDiagnosticsPanel open={diagOpen} onClose={() => setDiagOpen(false)} />
      </div>

      {/* Stat row — always render the premium dashboard, even at zero. */}
      <div className="relative mt-4 grid grid-cols-3 gap-2">
        <Stat
          icon={<MapPin className="h-3 w-3" />}
          label={`Within ${radiusKm} km`}
          value={nearbyN}
          tone="emerald"
          pulse={facts.nearby > 0}
          reduced={reduced}
        />
        <Stat
          icon={<Users className="h-3 w-3" />}
          label={progressive.tonight.expanded ? "Expanded nearby" : "Tonight"}
          subLabel={progressive.tonight.expanded ? `${progressive.tonight.radiusKm} km` : undefined}
          value={tonightN}
          tone="gold"
          pulse={progressive.tonight.count > 0}
          reduced={reduced}
        />
        <Stat
          icon={<DiamondIcon className="h-3 w-3" />}
          label={progressive.week.expanded ? "Broader discovery" : "This week"}
          subLabel={progressive.week.expanded ? `${progressive.week.radiusKm} km` : undefined}
          value={weekN}
          tone="emerald"
          pulse={progressive.week.count > 0}
          reduced={reduced}
        />
      </div>

      {allZero && (
        <div className="relative mt-3 rounded-2xl border border-emerald-core/25 bg-onyx/40 p-3">
          <p className="font-display text-[13px] font-semibold text-pearl">
            {geo
              ? `Be the first to spark momentum within ${radiusKm} km — the network is listening.`
              : status === "denied" || status === "unavailable"
                ? "Turn on location to light up the athlete network around you."
                : "Live athlete activity updates in real time."}
          </p>
        </div>
      )}

      {/* Insight + chips */}
      <div className="relative mt-3 flex items-start gap-1.5">
        <p className="flex-1 text-[12px] leading-snug text-mist">{insight}</p>
        {isExpandedDiscovery && (
          <Popover>
            <PopoverTrigger asChild>
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  track("discovery.expanded_info_opened", {
                    radius_km: radiusKm,
                    expanded_to_km: expandedToKm,
                    nearby: facts.nearby,
                  });
                }}
                aria-label="Why is discovery expanded?"
                className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-gold/40 bg-gold/10 text-gold transition hover:brightness-110"
              >
                <Info className="h-3 w-3" />
              </button>
            </PopoverTrigger>
            <PopoverContent
              align="end"
              side="top"
              onClick={(e) => e.stopPropagation()}
              className="w-64 rounded-2xl border-gold/30 bg-onyx/95 p-3 text-[12px] leading-snug text-pearl shadow-elegant backdrop-blur-xl"
            >
              <p className="font-display text-[11px] font-semibold uppercase tracking-[0.2em] text-gold">
                Expanded discovery
              </p>
              <p className="mt-1.5 text-mist">
                Only {facts.nearby} {facts.nearby === 1 ? "session is" : "sessions are"} live within
                your preferred {radiusKm} km radius right now, so the radar widened to{" "}
                {expandedToKm} km to surface more brotherhood energy nearby.
              </p>
            </PopoverContent>
          </Popover>
        )}
      </div>

      <div className="relative mt-3 flex flex-wrap items-center gap-1.5">
        {/* Live discovery state pill — premium AI confidence signal */}
        <motion.span
          initial={reduced ? false : { opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
          role="status"
          aria-live="polite"
          aria-atomic="true"
          className={
            "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.18em] " +
            discoveryState.cls
          }
        >
          <span className="relative inline-flex h-1.5 w-1.5">
            {!reduced && (
              <span
                className={`absolute inline-flex h-full w-full rounded-full opacity-75 animate-ping ${discoveryState.dot}`}
              />
            )}
            <span
              className={`relative inline-flex h-1.5 w-1.5 rounded-full ${discoveryState.dot}`}
            />
          </span>
          {discoveryState.label}
        </motion.span>

        <span className="flex items-center gap-1 text-[10px] uppercase tracking-[0.18em] text-mist">
          <MapPin className="h-3 w-3" /> {cityLabel}
        </span>
        {chips.map((c, i) => (
          <motion.span
            key={i}
            initial={reduced ? false : { opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 + i * 0.06, duration: 0.4 }}
            className={
              "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.18em] " +
              (c.tone === "rose"
                ? "border-rose-400/40 bg-rose-500/10 text-rose-200"
                : c.tone === "gold"
                  ? "border-gold/40 bg-gold/10 text-gold"
                  : "border-emerald-core/40 bg-emerald-core/10 text-emerald-glow")
            }
          >
            {c.icon}
            {c.label}
          </motion.span>
        ))}
      </div>
    </Link>
  );
}

function Stat({
  icon,
  label,
  subLabel,
  value,
  tone,
  pulse,
  reduced,
}: {
  icon: React.ReactNode;
  label: string;
  subLabel?: string;
  value: number;
  tone: "emerald" | "gold";
  pulse?: boolean;
  reduced?: boolean;
}) {
  const toneCls =
    tone === "gold" ? "border-gold/30 text-gold" : "border-emerald-core/30 text-emerald-glow";
  const glowCls =
    tone === "gold"
      ? "0 0 0 1px rgba(212,175,84,0.0), 0 0 18px rgba(212,175,84,0.18)"
      : "0 0 0 1px rgba(16,185,129,0.0), 0 0 18px rgba(16,185,129,0.22)";
  return (
    <motion.div
      animate={
        !reduced && pulse
          ? { boxShadow: ["0 0 0 rgba(0,0,0,0)", glowCls, "0 0 0 rgba(0,0,0,0)"] }
          : undefined
      }
      transition={{ duration: 2.4, repeat: Infinity, ease: "easeInOut" }}
      className={
        "relative overflow-hidden rounded-2xl border bg-gradient-to-br from-emerald-core/10 to-card/60 px-2.5 py-2 backdrop-blur-md " +
        toneCls
      }
    >
      <p className="flex items-center gap-1 text-[9px] font-semibold uppercase tracking-[0.2em] text-mist">
        {icon}
        {label}
      </p>
      <div className="mt-0.5 flex items-baseline gap-1">
        <motion.p
          key={value}
          initial={reduced ? false : { opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
          className="font-display text-[18px] font-bold leading-none"
        >
          {value}
        </motion.p>
        {subLabel && (
          <span className="text-[9px] font-medium uppercase tracking-[0.18em] text-mist/80">
            {subLabel}
          </span>
        )}
      </div>
    </motion.div>
  );
}

function GpsBadge({
  confidence,
  status,
  reduced,
  onClick,
}: {
  confidence: "precise" | "approximate" | "cached" | "none";
  status: "idle" | "loading" | "granted" | "denied" | "unavailable";
  reduced: boolean;
  onClick?: (e: React.MouseEvent) => void;
}) {
  const off = status === "denied" || status === "unavailable";
  const tone = off
    ? {
        ring: "border-rose-400/40 text-rose-200 bg-rose-500/10",
        label: "GPS off",
        Icon: WifiOff,
        dotCls: "bg-rose-300",
      }
    : confidence === "precise"
      ? {
          ring: "border-emerald-core/40 text-emerald-glow bg-emerald-core/10",
          label: "Live GPS",
          Icon: Satellite,
          dotCls: "bg-emerald-glow",
        }
      : confidence === "approximate"
        ? {
            ring: "border-emerald-core/30 text-emerald-glow bg-emerald-core/[0.06]",
            label: "Approximate",
            Icon: Satellite,
            dotCls: "bg-emerald-glow/70",
          }
        : confidence === "cached"
          ? {
              ring: "border-gold/40 text-gold bg-gold/10",
              label: "Cached",
              Icon: Radar,
              dotCls: "bg-gold",
            }
          : {
              ring: "border-border text-mist bg-onyx/40",
              label: "Locating",
              Icon: Radar,
              dotCls: "bg-mist",
            };
  const { Icon } = tone;
  return (
    <button
      type="button"
      onClick={onClick}
      className={
        "relative inline-flex min-h-[40px] items-center gap-1.5 rounded-full border px-3 py-1.5 text-[9px] font-semibold uppercase tracking-[0.2em] shrink-0 transition hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow focus-visible:ring-offset-1 focus-visible:ring-offset-background " +
        tone.ring
      }
      aria-label={`Location: ${tone.label}. Tap for diagnostics`}
      title={`${tone.label} — tap for diagnostics`}
    >
      <span className="relative inline-flex h-1.5 w-1.5">
        {!reduced && confidence === "precise" && (
          <span className="absolute inline-flex h-full w-full rounded-full bg-emerald-glow opacity-75 animate-ping" />
        )}
        <span className={`relative inline-flex h-1.5 w-1.5 rounded-full ${tone.dotCls}`} />
      </span>
      <Icon className="h-3 w-3" />
      {tone.label}
    </button>
  );
}
