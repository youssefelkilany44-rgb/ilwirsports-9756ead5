/**
 * PremiumSessionCard — ILWIR session card.
 *
 * Mixes the structural clarity of a clean booking-style card (emoji-rich
 * title, slots-left pill, distance, tag chips) with the energetic ILWIR
 * dark surface (gold capacity gradient, prayer-break banner, big CTA).
 *
 * Tapping the card or the primary CTA always navigates to the session
 * detail screen, where the user submits a Request to Join. The card itself
 * never joins inline — joining is single-source-of-truth on the detail
 * page so optimistic state, dua confirmation, and waitlist all stay in
 * one place.
 *
 * Realtime joined-count keeps the "X left" pill, slots-left label, and
 * progress bar in sync as players join from any device.
 */
import * as React from "react";
import { Link, useNavigate, useRouter } from "@tanstack/react-router";
import { useOnceAction } from "@/hooks/use-once-action";
import { AnimatePresence, motion, useReducedMotion, type Variants } from "framer-motion";
import { MapPin, Clock, Users, Flame, Lock, Shield, Repeat, Moon, Crown, ChevronDown, ChevronRight, Calendar, Zap, Wand2, Link2, Camera, ArrowRight, RefreshCw, AlertCircle, BadgeCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import { tap, transitions } from "@/lib/motion";
import { getSportMeta, sportDisplayName } from "@/lib/allowed-sports";
import { supabase } from "@/integrations/supabase/client";
import { readSessionOccupancy } from "@/lib/session-occupancy";
import {
  reconnectSessionCapacity,
  subscribeSessionCapacity,
} from "@/integrations/supabase/session-capacity-hub";
import { computeCapacity, nextBackoffMs } from "@/lib/capacity";
import { track } from "@/lib/analytics";
import { formatDistance, useDistanceStore } from "@/lib/distance";
import { useGeoStore } from "@/lib/geo";
import { AccessBadge } from "@/components/sessions/AccessBadge";
import { AccessChip } from "@/components/sessions/AccessChip";
import { SessionChips, toSessionChipInput } from "@/components/sessions/SessionChips";
import { GoldenBadge } from "@/components/sessions/GoldenBadge";
import { VenueBadgeChip } from "@/components/sessions/VenueBadgeChip";
import { VenueSocialProof } from "@/components/sessions/VenueSocialProof";
import { PlayerChip } from "@/components/identity/PlayerChip";
import { sessionLockCopy } from "@/lib/session-lock-copy";
import { formatSessionLocation } from "@/lib/venue-display";
import { useI18n } from "@/lib/i18n";
import { useUserId } from "@/hooks/use-user-id";
import { useSessionSplitHalvesCardPrices } from "@/hooks/use-session-split-halves-card-prices";
import { resolveCardFeeMode } from "@/lib/sessions/split-card-fee-display";

export type PremiumSession = {
  id: string;
  title: string;
  description?: string | null;
  start_at: string;
  end_at?: string | null;
  venue_name?: string | null;
  venue_address?: string | null;
  city?: string | null;

  capacity: number;
  joined_count?: number | null;
  fee_cents?: number | null;
  currency?: string | null;
  visibility?: "public" | "private" | "club" | "unlisted" | null;
  min_skill?: "beginner" | "intermediate" | "advanced" | "pro" | null;
  gender?: "any" | "male" | "female" | null;
  status?: string | null;
  recurrence_rule?: string | null;
  prayer_break?: boolean | null;
  tags?: string[] | null;
  distance_km?: number | null;
  host_name?: string | null;
  host_avatar_url?: string | null;
  host_id?: string | null;
  host_tier?: string | null;
  host_is_verified?: boolean | null;
  host_verified_trigger?: string | null;

  is_host?: boolean | null;
  ai_pick?: boolean | null;
  ai_reason?: string | null;
  is_golden?: boolean | null;
  golden_source?: string | null;
  energy?: "hot" | "buzzing" | "warm" | "quiet" | null;
  game_template?: "casual" | "king_stay" | "league" | "mini_playoff" | null;
  min_games_per_team?: number | null;
  include_host?: boolean | null;
  play_format?: string | null;
  photographer?: boolean | null;
  sports?: { name?: string | null; slug?: string | null } | null;
  /** Current viewer's participant status, when known (from "my sessions"). */
  _my_part_status?: string | null;
  /** Optional reputation badge for the venue ("Trending", "Featured", etc.). */
  venue_badge?: import("@/lib/venues-utils").VenueBadgeKind;
  /** Optional venue social-proof signals attached server-side. */
  venue_social?: {
    session_count?: number | null;
    favorite_count?: number | null;
    recent_session_count?: number | null;
  } | null;
  /** Fair host-count validation: true when ≥1 non-host player scanned in. */
  is_validated_session?: boolean | null;
  validated_attendance_count?: number | null;
};

type Tone = "emerald" | "gold" | "sky" | "rose" | "violet" | "amber" | "cyan" | "lime";

const TONE: Record<Tone, { core: string; glow: string; soft: string; ink: string }> = {
  emerald: {
    core: "oklch(0.68 0.16 158)",
    glow: "oklch(0.82 0.17 156)",
    soft: "oklch(0.82 0.17 156 / 0.18)",
    ink: "oklch(0.96 0.02 156)",
  },
  gold: {
    core: "oklch(0.78 0.12 82)",
    glow: "oklch(0.88 0.10 84)",
    soft: "oklch(0.86 0.10 84 / 0.18)",
    ink: "oklch(0.18 0.02 80)",
  },
  sky: {
    core: "oklch(0.72 0.13 230)",
    glow: "oklch(0.85 0.13 225)",
    soft: "oklch(0.82 0.13 230 / 0.18)",
    ink: "oklch(0.96 0.02 225)",
  },
  rose: {
    core: "oklch(0.70 0.18 18)",
    glow: "oklch(0.84 0.16 18)",
    soft: "oklch(0.82 0.16 18 / 0.18)",
    ink: "oklch(0.96 0.02 18)",
  },
  violet: {
    core: "oklch(0.65 0.20 295)",
    glow: "oklch(0.80 0.18 295)",
    soft: "oklch(0.78 0.18 295 / 0.18)",
    ink: "oklch(0.96 0.02 295)",
  },
  amber: {
    core: "oklch(0.78 0.16 65)",
    glow: "oklch(0.88 0.14 78)",
    soft: "oklch(0.86 0.14 70 / 0.20)",
    ink: "oklch(0.18 0.02 70)",
  },
  cyan: {
    core: "oklch(0.72 0.13 200)",
    glow: "oklch(0.85 0.13 198)",
    soft: "oklch(0.82 0.13 200 / 0.18)",
    ink: "oklch(0.96 0.02 200)",
  },
  lime: {
    core: "oklch(0.80 0.18 130)",
    glow: "oklch(0.88 0.18 130)",
    soft: "oklch(0.85 0.18 130 / 0.18)",
    ink: "oklch(0.18 0.02 130)",
  },
};

// Sport-specific visual personality applied on top of the unified ILWIR
// base style. Tweaks glow intensity, CTA pulse tempo and a subtle accent
// flag (neon = futsal, bold = basketball, light = badminton, energetic =
// football). All other sports fall back to the calm default.
type Personality = {
  glow: number; // multiplier for outer card glow
  pulseDur: number; // CTA arrow halo duration (s)
  accent?: "neon" | "bold" | "light" | "energetic";
};
const SPORT_PERSONALITY: Record<string, Personality> = {
  Football: { glow: 1.25, pulseDur: 1.4, accent: "energetic" },
  Basketball: { glow: 1.45, pulseDur: 1.6, accent: "bold" },
  Badminton: { glow: 0.7, pulseDur: 2.4, accent: "light" },
  Futsal: { glow: 1.6, pulseDur: 1.15, accent: "neon" },
};

const SPORT_MOTION: Record<string, Variants> = {
  Football: {
    idle: { rotate: 0 },
    hover: { rotate: 360, transition: { duration: 1.4, ease: "easeInOut" } },
  },
  Futsal: {
    idle: { rotate: 0 },
    hover: { rotate: -360, transition: { duration: 1.2, ease: "easeInOut" } },
  },
  Basketball: {
    idle: { y: 0 },
    hover: { y: [0, -6, 0, -3, 0], transition: { duration: 0.9, ease: "easeOut" } },
  },
  Volleyball: { idle: { y: 0 }, hover: { y: [0, -8, 0], transition: { duration: 0.7 } } },
  Badminton: {
    idle: { rotate: 0 },
    hover: { rotate: [0, -18, 18, -10, 0], transition: { duration: 0.9 } },
  },
  Tennis: { idle: { x: 0 }, hover: { x: [0, -4, 4, -2, 0], transition: { duration: 0.7 } } },
  Padel: { idle: { x: 0 }, hover: { x: [0, 4, -4, 2, 0], transition: { duration: 0.7 } } },
  Pickleball: {
    idle: { rotate: 0 },
    hover: { rotate: [0, 12, -8, 4, 0], transition: { duration: 0.7 } },
  },
  Netball: {
    idle: { scale: 1 },
    hover: { scale: [1, 1.18, 0.96, 1.08, 1], transition: { duration: 0.7 } },
  },
  Cricket: { idle: { rotate: 0 }, hover: { rotate: [0, -25, 0], transition: { duration: 0.6 } } },
  Rugby: { idle: { rotate: 0 }, hover: { rotate: [0, 25, -10, 0], transition: { duration: 0.7 } } },
  "Sepak Takraw": {
    idle: { rotate: 0 },
    hover: { rotate: 360, transition: { duration: 1.6, ease: "easeInOut" } },
  },
  "Table Tennis": {
    idle: { x: 0 },
    hover: { x: [0, -6, 6, -3, 3, 0], transition: { duration: 0.6 } },
  },
  Running: { idle: { x: 0 }, hover: { x: [0, 4, 0], transition: { duration: 0.5, repeat: 1 } } },
  Cycling: {
    idle: { rotate: 0 },
    hover: { rotate: 360, transition: { duration: 1.0, ease: "linear" } },
  },
  Hiking: {
    idle: { rotate: 0 },
    hover: { rotate: [0, -10, 10, 0], transition: { duration: 0.8 } },
  },
  "Gym/Fitness": {
    idle: { scale: 1 },
    hover: { scale: [1, 1.18, 1], transition: { duration: 0.5, repeat: 1 } },
  },
};

import {
  formatDateLocalized as fmtDateL,
  formatTimeLocalized as fmtTimeL,
  formatTimeZone,
  formatRelativeStart as relativeStart,
} from "@/lib/format-datetime";

/**
 * FR-F05 — signed-out viewers and unknown counts must never see a meaningless
 * "0/0". Copy comes from `t("sessions.card.spotsOpen")` (shipped in all seven
 * locales with T064); signed-in viewers with a known count still see the real
 * taken/total occupancy.
 */

// `${session}:${viewer}:${count}` keys whose list-provided count has already
// been shown once; see the capacity effect. Bounded so long sessions of
// scrolling cannot grow it without limit.
const shownPropCounts = new Set<string>();
const SHOWN_PROP_COUNTS_MAX = 2_000;
function rememberShownPropCount(key: string) {
  if (shownPropCounts.size >= SHOWN_PROP_COUNTS_MAX) shownPropCounts.clear();
  shownPropCounts.add(key);
}

function PremiumSessionCardImpl({
  s,
  highlighted = false,
  variant = "list",
  innerRef,
  isPast = false,
  liveCapacity = true,
}: {
  s: PremiumSession;
  highlighted?: boolean;
  variant?: "list" | "carousel";
  innerRef?: React.Ref<HTMLDivElement>;
  /** Past or cancelled session — joining/waitlist actions are disabled. */
  isPast?: boolean;
  /**
   * Subscribe to live capacity changes for this session. Lists that already
   * render many cards (e.g. /sessions) pass false: each card opening its own
   * postgres_changes channel would hold one realtime subscription per card.
   * Those lists use the batched occupancy already returned by the list query
   * and re-read on focus / manual refresh.
   */
  liveCapacity?: boolean;
}) {
  const { t, locale } = useI18n();
  const navigate = useNavigate();
  const router = useRouter();

  // Eagerly preload the session-detail route (chunk + loader) on any pointer
  // interaction with this card. Combined with the tap-lock below this means
  // the detail screen is fully warm before the click actually fires, so it
  // opens with no spinner and double-taps never dispatch twice.
  const preloadDetail = React.useCallback(() => {
    router
      .preloadRoute({
        to: "/sessions/$sessionId",
        params: { sessionId: s.id },
      })
      .catch(() => {});
  }, [router, s.id]);
  const reduce = useReducedMotion();
  // SSR and the first client render must agree before showing the Golden sheen.
  const [goldenMotionReady, setGoldenMotionReady] = React.useState(false);
  React.useEffect(() => setGoldenMotionReady(true), []);
  const meta = getSportMeta(s.sports?.name ?? null);
  // Card-level tone overrides so visually-similar pitch sports don't share a
  // palette. Futsal gets a distinct cyan card while Football keeps emerald.
  const sportName = s.sports?.name ?? "";
  const {
    data: splitCardPrices,
    isPending: splitPricePending,
    isError: splitPriceError,
  } = useSessionSplitHalvesCardPrices(s.id, sportName);
  const cardFeeMode = resolveCardFeeMode({
    sportName, isPending: splitPricePending, isError: splitPriceError, tiers: splitCardPrices,
  });
  const CARD_TONE_OVERRIDES: Record<string, Tone> = {
    Futsal: "cyan",
  };
  const tone = (CARD_TONE_OVERRIDES[sportName] ?? meta?.tone ?? "emerald") as Tone;
  const palette = TONE[tone];
  const emoji = meta?.emoji ?? "🏆";
  const sportVariants = SPORT_MOTION[sportName];
  const persona: Personality = SPORT_PERSONALITY[sportName] ?? { glow: 1, pulseDur: 1.8 };
  const [swipeProgress, setSwipeProgress] = React.useState(0);

  // Distance preferences + GPS area for the right-aligned distance pill.
  const distUnit = useDistanceStore((s) => s.unit);
  const distPrecision = useDistanceStore((s) => s.precision);
  const area = useGeoStore((g) => g.area);
  const distanceLabel =
    formatDistance(s.distance_km ?? null, {
      unit: distUnit,
      precision: distPrecision,
      away: true,
      locale,
    }) ??
    area ??
    t("sessions.card.nearby");

  // Realtime joined count -----------------------------------------------------
  // Track count + loading + error + subscription health so the capacity row
  // never gets stuck on a stale value and surfaces a retry path.
  // Both guests and members use the aggregate; the private roster stays private.
  const userId = useUserId();
  const initialCount = typeof s.joined_count === "number" ? s.joined_count : null;
  const countScope = `${s.id}:${userId ?? "guest"}`;
  const [countSnapshot, setCountSnapshot] = React.useState({ scope: countScope, value: initialCount });
  const liveCount = countSnapshot.scope === countScope ? countSnapshot.value : initialCount;
  const setLiveCount = React.useCallback((value: number | null) => {
    setCountSnapshot({ scope: countScope, value });
  }, [countScope]);
  const [capLoading, setCapLoading] = React.useState<boolean>(initialCount === null);
  const [capError, setCapError] = React.useState<string | null>(null);
  const [subStatus, setSubStatus] = React.useState<"idle" | "joining" | "live" | "error">("idle");
  const [refreshNonce, setRefreshNonce] = React.useState(0);
  const [retryAttempt, setRetryAttempt] = React.useState(0);
  const [nextRetryAt, setNextRetryAt] = React.useState<number | null>(null);
  const countRequest = React.useRef(0);

  // Sync prop -> state when the parent gives us a fresh count.
  React.useEffect(() => {
    setLiveCount(typeof s.joined_count === "number" ? s.joined_count : null);
    setCapLoading(s.joined_count == null);
  }, [s.id, s.joined_count, userId, setLiveCount]);

  const fetchCount = React.useCallback(async () => {
    const request = ++countRequest.current;
    try {
      setCapError(null);
      const counts = await readSessionOccupancy(supabase, [s.id], userId ?? "guest");
      if (request !== countRequest.current) return;
      const count = counts.get(s.id);
      if (count === undefined) throw new Error("Session capacity is unavailable");
      if (typeof count === "number") {
        setLiveCount(count);
        setCapLoading(false);
      }
    } catch (e: any) {
      if (request !== countRequest.current) return;
      const msg = e?.message ?? "Could not load capacity";
      setLiveCount(null);
      setCapError(msg);
      setCapLoading(false);
      track("session_card.capacity_fetch_error", { session_id: s.id, message: msg });
    }
  }, [s.id, setLiveCount, userId]);

  React.useEffect(() => {
    if (typeof window === "undefined") return;
    if (userId === undefined) return;
    // A list-provided count is fresh the first time it is shown, so that
    // mount skips the occupancy read. A later mount with the same count (a
    // virtualized row scrolling back, a revisit) re-reads, because this card
    // was not subscribed while it was unmounted. Realtime events, focus,
    // retries and manual refresh always re-read.
    const propCountKey = typeof s.joined_count === "number" ? `${countScope}:${s.joined_count}` : null;
    const trustProp = propCountKey !== null && !shownPropCounts.has(propCountKey);
    if (propCountKey) rememberShownPropCount(propCountKey);
    if (userId === null) {
      // Guests cannot receive private roster realtime events. Refresh the
      // aggregate on focus/manual refresh without a second polling system.
      if (!trustProp) void fetchCount();
      const onFocus = () => void fetchCount();
      window.addEventListener("focus", onFocus);
      setSubStatus("idle");
      return () => {
        countRequest.current += 1;
        window.removeEventListener("focus", onFocus);
      };
    }
    if (!liveCapacity) {
      // No per-card realtime channel on list surfaces: the list query already
      // returns batched occupancy, and focus / manual refresh keep it current.
      if (!trustProp || retryAttempt > 0 || refreshNonce > 0) void fetchCount();
      const onFocus = () => void fetchCount();
      window.addEventListener("focus", onFocus);
      setSubStatus("idle");
      return () => {
        countRequest.current += 1;
        window.removeEventListener("focus", onFocus);
      };
    }
    let cancelled = false;
    setSubStatus("joining");

    // Reconnects (retry/refresh) may have missed events, so they re-read.
    if (!trustProp || retryAttempt > 0 || refreshNonce > 0) void fetchCount();

    const cleanup = subscribeSessionCapacity(
      s.id,
      () => {
        if (!cancelled) fetchCount();
      },
      (status) => {
        if (cancelled) return;
        if (status === "live") {
          setSubStatus("live");
          setCapError(null);
          setRetryAttempt(0);
          setNextRetryAt(null);
        } else if (status === "error") {
          setSubStatus("error");
          setCapError("Live updates disconnected");
        } else {
          setSubStatus("joining");
        }
      },
    );
    return () => {
      cancelled = true;
      countRequest.current += 1;
      cleanup();
    };
    // The prop count is read at (re)subscribe time only; a prop count change
    // is applied by the prop->state sync effect above, not by a refetch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.id, refreshNonce, fetchCount, retryAttempt, userId, liveCapacity]);

  // Backoff retry: when the channel errors, schedule another reconnect
  // attempt using `nextBackoffMs` and surface the wait time so the UI can
  // show "retrying in Ns".
  React.useEffect(() => {
    if (subStatus !== "error") return;
    const delay = nextBackoffMs(retryAttempt);
    const target = Date.now() + delay;
    setNextRetryAt(target);
    track("session_card.capacity_retry_scheduled", {
      session_id: s.id,
      attempt: retryAttempt + 1,
      delay_ms: delay,
    });
    const t = window.setTimeout(() => {
      setRetryAttempt((n) => n + 1);
      setRefreshNonce((n) => n + 1);
    }, delay);
    return () => window.clearTimeout(t);
  }, [subStatus, retryAttempt, s.id]);

  // Tick every second while waiting on a retry so the countdown updates.
  const [, forceTick] = React.useState(0);
  React.useEffect(() => {
    if (subStatus !== "error" || nextRetryAt === null) return;
    const t = window.setInterval(() => forceTick((n) => n + 1), 1000);
    return () => window.clearInterval(t);
  }, [subStatus, nextRetryAt]);

  const handleRefreshCapacity = React.useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      e.preventDefault();
      setCapLoading(liveCount === null);
      setCapError(null);
      setRetryAttempt(0);
      setNextRetryAt(null);
      track("session_card.capacity_manual_refresh", { session_id: s.id });
      // Recycle the SHARED channel (all cards for this session resume on the
      // replacement) plus an authoritative count fetch. Do NOT bump
      // refreshNonce here: the nonce path tears this card's subscription down
      // and rebuilds it, which on top of the reconnect is a second
      // reconstruction per click — the old hub rebuilt onto the dying channel
      // object and the card silently stopped receiving updates.
      if (liveCapacity) reconnectSessionCapacity(s.id);
      void fetchCount();
    },
    [liveCapacity, liveCount, s.id, fetchCount],
  );

  // Derived numbers via shared pure helper (unit-tested separately).
  const capacityState = computeCapacity({ capacity: s.capacity, joinedCount: liveCount });
  const { hasCapacity, total, rawTaken, taken, remaining, pct, full, almostFull, oversold } =
    capacityState;

  // FR-F05: whenever we cannot show a real, meaningful taken/total — the
  // count is still unknown, or the session has no capacity set — show the
  // honest "Spots open" label instead of a "0/0" / "0/—" style readout.
  // A known capacity + known count is untouched (guests included), so the
  // realtime capacity contract keeps working.
  const showSpotsOpen = liveCount === null || !hasCapacity;

  const retrySecondsLeft =
    subStatus === "error" && nextRetryAt !== null
      ? Math.max(0, Math.ceil((nextRetryAt - Date.now()) / 1000))
      : 0;

  // F-003 (React #418 on /sessions): "now" differs between the SSR pass and
  // hydration, so live/energy/countdown text mismatched. Render the clock-
  // dependent bits only after mount; server + first client paint agree.
  const startMs = new Date(s.start_at).getTime();
  const clockNow = useHydratedNow();
  const minsToStart = clockNow === null ? Number.POSITIVE_INFINITY : Math.round((startMs - clockNow) / 60000);
  const isLive =
    clockNow !== null && startMs - clockNow <= 90 * 60 * 1000 && startMs - clockNow > -3600 * 1000;

  // Energy: hot (live or fast-filling soon), buzzing (>=60% full), warm (>=30%), quiet
  const energy: "hot" | "buzzing" | "warm" | "quiet" =
    s.energy ??
    (isLive || (pct >= 50 && minsToStart < 180)
      ? "hot"
      : pct >= 60
        ? "buzzing"
        : pct >= 30
          ? "warm"
          : "quiet");
  const energyMeta: Record<
    typeof energy,
    { label: string; bg: string; fg: string; pulse?: boolean }
  > = {
    hot: {
      label: t("sessions.legend.hot.label"),
      bg: "color-mix(in oklab, oklch(0.70 0.20 25) 22%, transparent)",
      fg: "oklch(0.88 0.15 25)",
      pulse: true,
    },
    buzzing: {
      label: t("sessions.legend.buzzing.label"),
      bg: "color-mix(in oklab, var(--gold) 18%, transparent)",
      fg: "var(--gold)",
    },
    warm: { label: t("sessions.legend.warm.label"), bg: "var(--card-soft)", fg: "var(--card-glow)" },
    quiet: { label: t("sessions.legend.chill.label"), bg: "var(--surface-glass)", fg: "var(--mist)" },
  } as const;
  const eMeta = energyMeta[energy];

  const fee =
    (s.fee_cents ?? 0) > 0
      ? `${s.currency ?? "MYR"} ${((s.fee_cents ?? 0) / 100).toFixed(2)}`
      : t("sessions.chip.free");
  // Location display via shared formatter — long addresses wrap to two
  // lines with a stable min-height so the card never shifts or overflows.
  const location = formatSessionLocation({
    venue_address: s.venue_address,
    venue_name: s.venue_name,
    city: s.city,
  });
  const hasAnyLocation = location.hasLocation;
  const venueName = location.primary;
  const secondaryLocation = location.secondary;

  // Slots-left pill tone shifts as the session fills.
  const slotsTone = liveCount === null
    ? { bg: "var(--muted)", fg: "var(--mist)" }
    : full
    ? { bg: "color-mix(in oklab, oklch(0.65 0.20 25) 22%, transparent)", fg: "oklch(0.85 0.15 22)" }
    : almostFull
      ? { bg: "color-mix(in oklab, var(--gold) 18%, transparent)", fg: "var(--gold)" }
      : { bg: "var(--card-soft)", fg: "var(--card-glow)" };

  const isPrivateOrClub = s.visibility === "private" || s.visibility === "club";
  // Real sessions.is_golden flag comes through listNearbySessions projection;
  // never infer gold status from featured/AI pick, host tier or price.
  const isGolden = s.is_golden === true && !isPast;

  // UI state ------------------------------------------------------------------

  // Tap-lock: ignore rapid duplicate taps so frantic double-clicks never
  // dispatch two navigations (which previously caused a visible "stutter").
  const open = useOnceAction(() => {
    void navigate({ to: "/sessions/$sessionId", params: { sessionId: s.id } });
  }, 700);
  const styleVars = {
    "--card-core": palette.core,
    "--card-glow": palette.glow,
    "--card-soft": palette.soft,
    "--card-ink": palette.ink,
  } as React.CSSProperties;

  // Min-games-per-team appears in the secondary line below the chip strip
  // (the unified SessionChips renderer handles all the standard chips).
  const minGamesLabel =
    s.min_games_per_team && s.min_games_per_team > 0
      ? t("sessions.card.minGames", {
          count: s.min_games_per_team,
          game: s.min_games_per_team === 1 ? t("sessions.card.game") : t("sessions.card.games"),
        })
      : null;

  return (
    <motion.div
      ref={innerRef as any}
      whileHover="hover"
      initial="idle"
      animate="idle"
      whileTap={tap}
      transition={transitions.spring}
      style={{
        ...styleVars,
        boxShadow:
          persona.glow > 1
            ? `0 ${10 * persona.glow}px ${28 * persona.glow}px -18px color-mix(in oklab, var(--card-glow) ${Math.round(40 * persona.glow)}%, transparent)`
            : undefined,
      }}
      data-testid="premium-session-card"
      data-sport-accent={persona.accent ?? "calm"}
      onPointerEnter={preloadDetail}
      onPointerDown={preloadDetail}
      drag={!isPast && !reduce ? "x" : false}
      dragConstraints={{ left: 0, right: 0 }}
      dragElastic={{ left: 0, right: 0.45, top: 0, bottom: 0 }}
      dragSnapToOrigin
      onDrag={(_, info) => {
        if (info.offset.x > 0) setSwipeProgress(Math.min(1, info.offset.x / 100));
      }}
      onDragEnd={(_, info) => {
        setSwipeProgress(0);
        if (info.offset.x > 70 || info.velocity.x > 500) open();
      }}
      onClick={(e) => {
        const target = e.target as HTMLElement | null;
        if (target?.closest?.("a,button,input,textarea,select,label")) return;
        open();
      }}
      className={cn(
        "group relative block overflow-hidden rounded-[var(--radius-card)] border bg-card shadow-depth-1 outline-none transition-[box-shadow,border-color] duration-[var(--dur-base)] ease-[var(--ease-spring)] hover:shadow-depth-2 focus-within:ring-2 focus-within:ring-[color:var(--card-glow)] focus-within:ring-offset-2 focus-within:ring-offset-background",
        !isPast && !reduce && "touch-pan-y cursor-grab active:cursor-grabbing",
        persona.accent === "neon" && "[--card-glow-boost:1.4]",
        variant === "carousel" && "w-[280px] min-w-[280px] max-w-[280px] self-stretch snap-start",
        highlighted
          ? "ring-2 ring-[color:var(--card-glow)] [border-color:color-mix(in_oklab,var(--card-glow)_55%,transparent)]"
          : "border-border hover:[border-color:color-mix(in_oklab,var(--card-core)_45%,transparent)]",
        isGolden && "border-amber-300/65 ring-1 ring-amber-300/25 shadow-[inset_0_1px_0_rgba(255,233,168,0.2)]",
      )}
    >
      {isGolden && (
        <>
          <span
            aria-hidden
            className="pointer-events-none absolute inset-0"
            style={{
              background: "linear-gradient(132deg, rgba(251,212,121,0.10) 0%, transparent 24%, transparent 74%, rgba(148,99,24,0.14) 100%)",
            }}
          />
          {goldenMotionReady && !reduce && (
            <span
              aria-hidden
              className="pointer-events-none absolute inset-y-0 -left-1/3 w-1/3"
              style={{
                background: "linear-gradient(100deg, transparent, rgba(255,229,154,0.16), transparent)",
                animation: "ilwir-shimmer-sweep 1.2s ease-out 1 forwards",
              }}
            />
          )}
        </>
      )}
      {/* Stadium ambience */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-30"
        style={{
          background:
            "radial-gradient(120% 80% at 100% 0%, color-mix(in oklab, var(--card-core) 22%, transparent) 0%, transparent 55%), radial-gradient(80% 60% at 0% 100%, color-mix(in oklab, var(--card-glow) 14%, transparent) 0%, transparent 60%)",
        }}
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -inset-x-10 -top-10 h-24 -rotate-12 opacity-0 transition-opacity duration-500 group-hover:opacity-100"
        style={{
          background:
            "linear-gradient(90deg, transparent 0%, color-mix(in oklab, var(--card-glow) 28%, transparent) 50%, transparent 100%)",
          filter: "blur(20px)",
        }}
      />

      {!isPast && !reduce && swipeProgress > 0 && (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-4"
          style={{ opacity: swipeProgress }}
        >
          <span
            className="grid h-10 w-10 place-items-center rounded-full"
            style={{
              background: "linear-gradient(135deg, var(--card-core), var(--card-glow))",
              color: "oklch(0.14 0.02 160)",
              transform: `scale(${0.8 + swipeProgress * 0.4})`,
              boxShadow: `0 0 ${20 * swipeProgress}px color-mix(in oklab, var(--card-glow) 60%, transparent)`,
            }}
          >
            <ArrowRight className="h-5 w-5" />
          </span>
        </div>
      )}

      <div className="relative p-3.5">
        {/* Header row: medallion + title block + slots pill */}
        <div className="flex items-start gap-2.5">
          <motion.div
            variants={reduce ? undefined : sportVariants}
            className="relative grid h-11 w-11 shrink-0 place-items-center rounded-2xl text-lg will-change-transform"
            style={{
              background:
                "linear-gradient(135deg, color-mix(in oklab, var(--card-core) 28%, transparent), color-mix(in oklab, var(--card-glow) 18%, transparent))",
              boxShadow:
                "inset 0 0 0 1px color-mix(in oklab, var(--card-glow) 30%, transparent), 0 8px 24px -12px color-mix(in oklab, var(--card-core) 60%, transparent)",
            }}
          >
            <span className="drop-shadow-sm" aria-hidden>
              {emoji}
            </span>
            {isLive && (
              <span
                aria-hidden
                className="absolute -right-1 -top-1 h-3 w-3 rounded-full"
                style={{ background: "var(--card-glow)", boxShadow: "0 0 0 3px var(--card-soft)" }}
              >
                <span
                  className="absolute inset-0 animate-ping rounded-full"
                  style={{ background: "var(--card-glow)" }}
                />
              </span>
            )}
          </motion.div>

          <div className="min-w-0 flex-1">
            {/* Photo-1 style emoji-rich title line */}
            <div className="flex flex-wrap items-center gap-1.5">
              {isGolden && <GoldenBadge size="sm" showTooltip />}
              {s.ai_pick && (
                <motion.span
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={transitions.spring}
                  aria-label={t("sessions.card.aiRecommended")}
                  className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.22em]"
                  style={{
                    background:
                      "linear-gradient(135deg, color-mix(in oklab, var(--gold) 28%, transparent), color-mix(in oklab, var(--card-glow) 24%, transparent))",
                    color: "var(--gold-ink, var(--gold))",
                    boxShadow: "inset 0 0 0 1px color-mix(in oklab, var(--gold) 40%, transparent)",
                  }}
                >
                  <Wand2 className="h-2.5 w-2.5" /> {t("sessions.card.aiPick")}
                </motion.span>
              )}
              {s.is_validated_session && (
                <span
                  aria-label={t("sessions.card.validatedAria")}
                  title={t("sessions.card.validatedTitle")}
                  className="inline-flex items-center gap-1 rounded-full border border-emerald-core/40 bg-emerald-core/15 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.22em] text-emerald-glow"
                >
                  <BadgeCheck className="h-2.5 w-2.5" /> {t("sessions.card.validated")}
                </span>
              )}
            </div>
            {/* Preserve the complete host-authored event/team title on /sessions,
                just as /join does. 1-line truncation hid the teams and match date
                on mobile, making recurring events impossible to distinguish. */}
            <h3 className="mt-1 flex items-start gap-1.5 font-display text-[17px] font-extrabold leading-snug tracking-tight text-pearl sm:text-lg" title={s.title}>
              <span className="shrink-0" aria-hidden>{emoji}</span>
              <span className="min-w-0 flex-1 whitespace-normal break-words [overflow-wrap:anywhere]">{s.title}</span>
            </h3>
            <p className="mt-1 inline-flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-mist">
              <span className="inline-flex items-center gap-1">
                <Calendar className="h-3 w-3" style={{ color: "var(--card-glow-ink, var(--card-glow))" }} />
                {fmtDateL(s.start_at, locale)}
              </span>
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3 w-3" style={{ color: "var(--card-glow-ink, var(--card-glow))" }} />
                {fmtTimeL(s.start_at, locale)}
                {s.end_at ? ` – ${fmtTimeL(s.end_at, locale)}` : ""}
                <span className="ml-1 text-[10px] text-mist">{formatTimeZone(s.start_at)}</span>
              </span>
              <span className="text-[10px] uppercase tracking-[0.2em] text-mist">
                {isPast
                  ? s.status === "cancelled"
                    ? t("sessions.status.cancelled")
                    : t("sessions.status.ended")
                  : relativeStart(s.start_at, t)}
              </span>
            </p>
          </div>

          <div className="flex shrink-0 flex-col items-end gap-1">
            <span
              className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-bold tabular-nums text-mist"
              aria-label={showSpotsOpen ? t("sessions.card.spotsOpen") : t("sessions.card.joinedAria", { count: taken, total })}
            >
              {showSpotsOpen ? t("sessions.card.spotsOpen") : `${taken}/${hasCapacity ? total : "—"}`}
            </span>
            <motion.span
              key={`left-${remaining}-${full ? "f" : "o"}`}
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={transitions.spring}
              className="rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.18em]"
              style={{ background: slotsTone.bg, color: slotsTone.fg }}
              aria-live="polite"
              aria-atomic="true"
              aria-label={
                isPast
                  ? t("sessions.card.joinedAria", { count: taken, total })
                  : showSpotsOpen ? t("sessions.card.spotsOpen") : full ? t("sessions.card.fullAria") : t("sessions.card.slotsLeftAria", { count: remaining })
              }
            >
              {isPast
                ? `${taken}/${hasCapacity ? total : "—"}`
                : showSpotsOpen ? t("sessions.card.spotsOpen") : full ? t("sessions.card.full") : t("sessions.card.left", { count: remaining })}
            </motion.span>
          </div>
        </div>

        {/* Sport · Venue · Host row */}
        <div className="mt-2.5 space-y-1 text-[11px] text-mist">
          {/* F68: this was a fixed three-column grid. The distance pill's width is fixed by its
              text, so at 320 the venue column was left with about 50px: the address truncated to
              "Setia Alam..." and the venue badge (FEATURED / TRENDING), which cannot shrink,
              overflowed the cell and painted over the distance pill (64px of overlap at 320, 17px
              of it vertical). A wrapping row lets the pill drop to its own line when the venue
              needs the room, so the address stays readable and nothing overlaps. At 1400 the row
              still holds all three on one line. */}
          <div className="flex flex-wrap items-center gap-2">
            <span
              className="shrink-0 font-semibold text-pearl/80"
              title={s.sports?.name ? sportDisplayName(t, s.sports.name) : t("sessions.card.sport")}
            >
              {s.sports?.name ? sportDisplayName(t, s.sports.name) : t("sessions.card.sport")}
            </span>
            <span
              className="inline-flex min-w-0 flex-1 basis-36 flex-wrap items-start gap-1 min-h-[1.25rem]"
              aria-label={t("sessions.card.locationAria", {
                venue: venueName,
                secondary: secondaryLocation ? `, ${secondaryLocation}` : "",
              })}
              title={t("sessions.card.locationTitle", {
                venue: venueName,
                secondary: secondaryLocation ? ` · ${secondaryLocation}` : "",
              })}
            >
              <MapPin className="mt-[2px] h-3 w-3 shrink-0" style={{ color: "var(--card-glow-ink, var(--card-glow))" }} />
              <span
                className={cn(
                  "min-w-0 line-clamp-2 break-words font-medium",
                  hasAnyLocation ? "text-pearl/90" : "italic text-mist",
                )}
              >
                {venueName}
                {secondaryLocation ? (
                  <span className="text-mist"> · {secondaryLocation}</span>
                ) : null}
              </span>
              {s.venue_badge ? (
                <VenueBadgeChip kind={s.venue_badge} className="ml-1 shrink-0" />
              ) : null}
            </span>

            <Link
              to="/sessions/map"
              search={{ focus: s.id, mode: "discover" } as any}
              onClick={(e) => e.stopPropagation()}
              data-testid="card-distance"
              className="ml-auto inline-flex min-h-11 shrink-0 items-center justify-center rounded-full px-1 text-[10px] font-semibold uppercase tracking-[0.16em] transition active:scale-[0.96] hover:brightness-110"
              aria-label={t("sessions.card.showOnMap", { distance: distanceLabel })}
              title={distanceLabel}
            >
              <span
                className="inline-flex items-center gap-1 rounded-full px-2 py-1"
                style={{
                  background: "color-mix(in oklab, var(--card-core) 14%, transparent)",
                  color: "var(--card-glow-ink, var(--card-glow))",
                  boxShadow: "inset 0 0 0 1px color-mix(in oklab, var(--card-glow) 28%, transparent)",
                }}
              >
                {distanceLabel}
                <ChevronRight className="h-3 w-3" />
              </span>
            </Link>
          </div>
          <VenueSocialProof social={s.venue_social} />
          {s.host_name && (
            <div
              className="flex min-w-0 items-center gap-1.5 text-[10px] uppercase tracking-[0.18em] text-mist"
              title={t("sessions.card.hostedByTitle", { name: s.host_name })}
            >
              {s.is_host ? <Crown className="h-2.5 w-2.5 shrink-0 text-gold" /> : null}
              <span className="shrink-0">{t("sessions.card.hostedBy")}</span>
              <span className="min-w-0 flex-1">
                <PlayerChip
                  userId={s.host_id ?? null}
                  displayName={s.host_name}
                  avatarUrl={s.host_avatar_url}
                  tier={s.host_tier}
                  verified={s.host_is_verified ?? undefined}
                  verifiedTrigger={s.host_verified_trigger ?? undefined}
                  size="xs"
                  className="gap-1.5"
                />
              </span>
            </div>
          )}
          {s.ai_pick && s.ai_reason && (
            <p
              className="mt-1 flex items-start gap-1.5 rounded-lg px-2 py-1 text-[10px] leading-snug"
              style={{
                background: "color-mix(in oklab, var(--gold) 8%, transparent)",
                color: "var(--gold-ink, var(--gold))",
              }}
            >
              <Wand2 className="mt-0.5 h-2.5 w-2.5 shrink-0" />
              <span className="font-medium normal-case tracking-normal">{s.ai_reason}</span>
            </p>
          )}
        </div>

        {/* Unified chip strip — single source of truth. */}
        {/* F68c: the previous treatment made the strip one nowrap row inside a sideways scroller.
            On a phone-width card that clipped the last pill at the card edge with no affordance -
            a half-cut chip reads as a bug, not as "swipe me" - and the negative margin let the
            row run past the card's own padding. The strip wraps inside the card again, with no
            chip cap, so every chip is fully drawn and nothing ends in a "+N MORE" pill. */}
        <div className="mt-2.5">
          <SessionChips
            session={s}
            input={{
              ...toSessionChipInput(s),
              is_live: isLive,
              is_full: full,
              is_completed: isPast,
              // Append min-games as a synthetic tag so it flows through the
              // same overflow/dedup pipeline as everything else.
              tags: [...(s.tags ?? []), ...(minGamesLabel ? [minGamesLabel] : [])],
            }}
            hideGroups={cardFeeMode !== "flat" ? ["payment"] : undefined}
            max={0}
            density="default"
          />
          {cardFeeMode === "checking" && (
            <p data-testid="split-halves-fee-checking" aria-live="polite" className="mt-1 text-[10px] text-mist">
              {t("sessions.card.pkgChecking")}
            </p>
          )}
          {cardFeeMode === "unavailable" && (
            <p data-testid="split-halves-fee-unavailable" role="status" className="mt-1 text-[10px] text-amber-300">
              {t("sessions.card.pkgUnavailable")}
            </p>
          )}
        </div>

        {cardFeeMode === "split" && splitCardPrices && splitCardPrices.length > 0 && (
          <div
            data-split-halves-card-prices
            aria-label={t("sessions.card.pkgAria")}
            className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 rounded-xl border border-gold/25 bg-gold/[0.055] px-2.5 py-1.5 text-[10px] text-pearl"
          >
            <span className="text-[9px] font-black uppercase tracking-[0.13em] text-gold">{t("sessions.card.pkgLabel")}</span>
            {splitCardPrices.map((tier) => (
              <span key={tier.halves} className="rounded-full border border-gold/20 bg-black/20 px-1.5 py-0.5 font-semibold tabular-nums text-gold/95">
                {tier.label} RM{(tier.cents / 100).toFixed(2)}
              </span>
            ))}
          </div>
        )}

        {/* Prayer-break banner (photo 2) */}
        {s.prayer_break && (
          <div
            className="mt-3 flex items-center gap-2 rounded-xl border px-3 py-2 text-[11px]"
            style={{
              background: "color-mix(in oklab, var(--gold) 10%, transparent)",
              borderColor: "color-mix(in oklab, var(--gold) 35%, transparent)",
              color: "var(--gold-ink, var(--gold))",
            }}
          >
            <Moon className="h-3.5 w-3.5 shrink-0" />
            <span className="font-semibold">{t("sessions.card.prayerBreakPlanned")}</span>
          </div>
        )}

        {/* Capacity progress + slots-left label */}
        <div className="mt-2.5">
          <div className="mb-1 flex items-center justify-between gap-3 text-[11px]">
            {capLoading && liveCount === null ? (
              <span className="inline-flex items-center gap-1.5 text-mist">
                <Users className="h-3 w-3" style={{ color: "var(--card-glow-ink, var(--card-glow))" }} />
                <span className="inline-block h-3 w-10 animate-pulse rounded bg-muted" />
                <span className="text-mist">{t("sessions.card.joined", { total: hasCapacity ? total : "—" })}</span>
              </span>
            ) : liveCount === null ? (
              <span
                className="inline-flex items-center gap-1.5 text-rose-300"
                data-testid="capacity-error"
              >
                <AlertCircle className="h-3 w-3" />
                <span className="font-semibold">{t("sessions.card.capacityLoadFailed")}</span>
                {retrySecondsLeft > 0 && (
                  <span className="text-[10px] text-rose-200/80">
                    {t("sessions.card.retryingIn", { seconds: retrySecondsLeft })}
                  </span>
                )}
                <button
                  type="button"
                  onClick={handleRefreshCapacity}
                  className="ml-1 rounded-full border border-rose-300/40 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.2em] text-rose-200 hover:bg-rose-300/10"
                  title={t("sessions.card.reconnectTitle")}
                >
                  {t("sessions.card.retryNow")}
                </button>
              </span>
            ) : (
              <motion.span
                key={`pl-${taken}-${total}`}
                initial={{ opacity: 0.6 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.35 }}
                className="inline-flex items-center gap-1.5 text-mist"
              >
                <Users className="h-3 w-3" style={{ color: "var(--card-glow-ink, var(--card-glow))" }} />
                {showSpotsOpen ? (
                  <span className="font-semibold text-pearl">{t("sessions.card.spotsOpen")}</span>
                ) : (
                  <>
                    <span className="font-semibold text-pearl">{taken}</span>
                    <span className="text-mist">
                      {t("sessions.card.joinedCount", { total: hasCapacity ? total : "∞" })}
                      {oversold && <span className="ml-1 text-gold">(+{rawTaken - total})</span>}
                    </span>
                  </>
                )}
                <button
                  type="button"
                  onClick={handleRefreshCapacity}
                  aria-label={t("sessions.card.refreshCapacity")}
                  title={
                    subStatus === "live"
                      ? t("sessions.card.liveRefresh")
                      : subStatus === "error"
                        ? t("sessions.card.reconnect")
                        : t("sessions.card.refresh")
                  }
                  className="tap-44 ml-1 grid h-5 w-5 place-items-center rounded-full text-mist hover:bg-muted hover:text-pearl"
                >
                  <RefreshCw
                    className={cn("h-2.5 w-2.5", subStatus === "joining" && "animate-spin")}
                  />
                </button>
                {subStatus === "live" && (
                  <span
                    aria-label={t("sessions.card.live")}
                    title={t("sessions.card.liveActive")}
                    className="relative ml-0.5 inline-block h-1.5 w-1.5"
                  >
                    <span className="absolute inset-0 rounded-full bg-emerald-400" />
                    <span className="absolute inset-0 rounded-full bg-emerald-400 animate-ping opacity-60" />
                  </span>
                )}
                {subStatus === "error" && (
                  <span
                    aria-label={
                      retrySecondsLeft > 0
                        ? t("sessions.card.liveOfflineRetry", { seconds: retrySecondsLeft })
                        : t("sessions.card.liveOfflineRefresh")
                    }
                    title={
                      retrySecondsLeft > 0
                        ? t("sessions.card.reconnectingIn", { seconds: retrySecondsLeft })
                        : t("sessions.card.liveOfflineRefresh")
                    }
                    className="ml-0.5 inline-flex items-center gap-1"
                  >
                    <span className="inline-block h-1.5 w-1.5 rounded-full bg-rose-400/80" />
                    {retrySecondsLeft > 0 && (
                      <span className="text-[9px] text-rose-300/80">{retrySecondsLeft}s</span>
                    )}
                  </span>
                )}
              </motion.span>
            )}
            {/* F68: the slots-left count used to repeat here, beside "1 / 14 joined", while the
                header pill at the top of the same card already states it. It was the only thing on
                the card the floating Ask button ever covered, and it duplicated a number stated
                twice already. Removed rather than moved: the header pill is the glance value and
                the joined count plus the progress bar are the detail. */}
          </div>
          {liveCount !== null && <div className="h-1.5 overflow-hidden rounded-full bg-muted" data-testid="capacity-progress">
            <motion.div
              className="h-full rounded-full"
              initial={false}
              animate={{ width: `${pct}%` }}
              transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
              style={{
                background:
                  full || almostFull
                    ? "var(--gradient-gold)"
                    : "linear-gradient(90deg, var(--card-core), var(--card-glow))",
              }}
            />
          </div>}
        </div>

        {/* "You left / You were removed" panel — shown when the viewer's
            participant row was dropped (self-leave, host removal, or a
            legacy "cancelled" participant status) but the session is still
            rejoinable. */}
        {!isPast &&
          (s._my_part_status === "cancelled" ||
            s._my_part_status === "left" ||
            s._my_part_status === "kicked") &&
          s.status !== "cancelled" &&
          !full && (
            <div
              role="status"
              aria-label={
                s._my_part_status === "kicked"
                  ? t("sessions.card.removedAria")
                  : t("sessions.card.leftAria")
              }
              className="mt-4 flex w-full flex-col items-center gap-0.5 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-center"
            >
              <span className="text-[11px] font-bold uppercase tracking-[0.22em] text-amber-200">
                {s._my_part_status === "kicked"
                  ? t("sessions.card.removed")
                  : t("sessions.card.leftSession")}
              </span>
              <span className="text-[10px] text-mist">
                {s._my_part_status === "kicked"
                  ? t("sessions.card.removedDescription")
                  : t("sessions.card.leftDescription")}
              </span>
            </div>
          )}

        {/* Primary CTA — full-width, gold, navigates to detail.
            For past/cancelled sessions, render a status panel that explains
            why joining is unavailable and surfaces the end time. */}
        {isPast
          ? (() => {
              const cancelled = s.status === "cancelled";
              const endIso = s.end_at ?? s.start_at;
              const endLabel =
                `${fmtDateL(endIso, locale)} · ${fmtTimeL(endIso, locale)} ${formatTimeZone(endIso)}`.trim();
              return (
                <div
                  role="status"
                  aria-label={cancelled ? t("sessions.status.cancelled") : t("sessions.status.ended")}
                  className="mt-4 flex w-full flex-col items-center gap-0.5 rounded-2xl border border-white/10 bg-graphite/40 px-4 py-3 text-center"
                >
                  <span className="text-[11px] font-bold uppercase tracking-[0.22em] text-pearl/85">
                    {cancelled ? t("sessions.status.cancelled") : t("sessions.status.ended")}
                  </span>
                  <span className="text-[10px] text-mist">
                    {cancelled
                      ? t("sessions.card.cancelledClosed", { time: endLabel })
                      : t("sessions.card.endedClosed", { time: endLabel })}
                  </span>
                </div>
              );
            })()
          : (() => {
              // Unified lock/cancel messaging — single source of truth so cards,
              // Manage Session, host overview, player detail, and Join CTA all
              // read identical badge + description strings without a refresh.
              const lc = sessionLockCopy(s as any, "player");
              if (lc.isBlocked) {
                return (
                  <div
                    role="status"
                    aria-label={lc.badge}
                    className="mt-3 flex w-full flex-col items-center gap-0.5 rounded-2xl border border-white/10 bg-graphite/40 px-4 py-3 text-center"
                  >
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.22em] text-pearl/85">
                      <Lock className="h-3 w-3" /> {lc.badge}
                    </span>
                    <span className="text-[10px] text-mist">{lc.description}</span>
                  </div>
                );
              }
              return (
                // D11-F5 (Phase D) — WCAG 2.5.3, label in name.
                //
                // The name has to contain everything the button visibly shows,
                // which here is two lines: the state word ("JOIN"/"Gabung"/…)
                // and the sub-line under it. Building the label from those same
                // two translated strings guarantees containment in every locale
                // — a hand-written "View and join {title}" could never contain
                // them, because it shares no words with either line. The
                // session title is appended last: it is the one thing a
                // screen-reader user needs that the card does not show next to
                // the button.
                <motion.button
                  type="button"
                  onClick={open}
                  whileHover={reduce ? undefined : { x: 2 }}
                  whileTap={{ scale: 0.97 }}
                  transition={transitions.spring}
                  aria-label={
                    full
                      ? `${t("sessions.card.waitlist")} · ${t("sessions.card.addWaitlist")} — ${s.title}`
                      : isPrivateOrClub
                        ? `${t("sessions.card.request")} · ${t("sessions.card.sendRequest")} — ${s.title}`
                        : `${t("sessions.card.join")} · ${t("sessions.card.tapViewJoin")} — ${s.title}`
                  }
                  aria-describedby={`cta-hint-${s.id}`}
                  className="group/cta relative mt-3 flex w-full items-center justify-between gap-3 overflow-hidden rounded-2xl px-3 py-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--card-glow)] focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                  style={{
                    background:
                      "linear-gradient(90deg, color-mix(in oklab, var(--card-core) 12%, transparent) 0%, color-mix(in oklab, var(--card-glow) 6%, transparent) 100%)",
                    boxShadow:
                      "inset 0 0 0 1px color-mix(in oklab, var(--card-glow) 24%, transparent)",
                  }}
                >
                  <span id={`cta-hint-${s.id}`} className="sr-only">
                    {t("sessions.card.openHint")}
                  </span>
                  <span
                    aria-hidden
                    className="pointer-events-none absolute inset-0 overflow-hidden rounded-2xl"
                  >
                    <span
                      className="absolute -inset-y-2 -left-1/3 w-1/3 -skew-x-12 opacity-0 transition-all duration-700 group-hover/cta:left-[110%] group-hover/cta:opacity-100 motion-reduce:hidden"
                      style={{
                        background:
                          "linear-gradient(90deg, transparent, color-mix(in oklab, var(--card-glow) 35%, transparent), transparent)",
                        filter: "blur(8px)",
                      }}
                    />
                  </span>

                  <span className="flex min-w-0 flex-col">
                    <span
                      className="text-[9px] font-bold uppercase tracking-[0.28em]"
                      style={{ color: "var(--card-glow-ink, var(--card-glow))" }}
                    >
                      {full
                        ? t("sessions.card.waitlist")
                        : isPrivateOrClub
                          ? t("sessions.card.request")
                          : t("sessions.card.join")}
                    </span>
                    <span className="truncate text-[12px] font-semibold text-pearl/95">
                      {full
                        ? t("sessions.card.addWaitlist")
                        : isPrivateOrClub
                          ? t("sessions.card.sendRequest")
                          : t("sessions.card.tapViewJoin")}
                    </span>
                  </span>

                  <motion.span
                    aria-hidden
                    className="relative grid h-9 w-9 shrink-0 place-items-center rounded-full"
                    style={{
                      background: full
                        ? "linear-gradient(135deg, oklch(0.65 0.20 25), oklch(0.78 0.18 22))"
                        : "linear-gradient(135deg, var(--card-core), var(--card-glow))",
                      color: full ? "white" : "oklch(0.14 0.02 160)",
                    }}
                  >
                    <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover/cta:translate-x-0.5 motion-reduce:transition-none" />
                  </motion.span>
                </motion.button>
              );
            })()}
      </div>
    </motion.div>
  );
}

/**
 * Memoized so list/grid parents don't re-render every card on unrelated
 * state changes. Session objects are treated as immutable upstream.
 */
export const PremiumSessionCard = React.memo(PremiumSessionCardImpl);

/** `null` during SSR + the hydration render, then a minute-resolution clock. */
function useHydratedNow(): number | null {
  const [now, setNow] = React.useState<number | null>(null);
  React.useEffect(() => {
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);
  return now;
}

function cap(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/**
 * PhotographerChip — flashy 3D-tilting camera badge with a periodic
 * "flash" pulse to telegraph that a photographer will be on-site.
 * Designed to feel premium, satisfying, and attention-grabbing without
 * dominating the chip strip.
 */
/**
 * PhotographerChip config.
 *
 * - `speed`: master tempo in seconds for the breathing + shine cycle.
 *   The text shine, icon tilt, flash and glow all derive from this so the
 *   chip reads as one synchronized beat instead of competing animations.
 * - `intensity`: 0 (subtle) → 1 (flashy). Scales sheen opacity, glow,
 *   tilt amplitude and flash strength together.
 *
 * Defaults are tuned for the Sessions feed; pass overrides where the chip
 * appears in calmer surfaces (e.g. detail page) or hero placements.
 */
export interface PhotographerChipConfig {
  speed?: number;
  intensity?: number;
}

function PhotographerChip({ speed = 3.2, intensity = 0.85 }: PhotographerChipConfig = {}) {
  const { t } = useI18n();
  const reduce = useReducedMotion();
  // Detect Windows High Contrast / forced-colors so we hand off to a
  // system-painted, fully legible chip instead of our gradient text.
  const [forcedColors, setForcedColors] = React.useState(false);
  React.useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(forced-colors: active)");
    const sync = () => setForcedColors(mq.matches);
    sync();
    mq.addEventListener?.("change", sync);
    return () => mq.removeEventListener?.("change", sync);
  }, []);

  const safeSpeed = Math.max(0.8, speed);
  const safeIntensity = Math.min(1, Math.max(0, intensity));
  // Single shared period keeps shine, breathing, flash & glow in lockstep.
  const period = safeSpeed;
  const flashOpacity = 0.6 + 0.4 * safeIntensity;
  const sheenOpacity = 0.25 + 0.35 * safeIntensity;
  const tiltDeg = 6 + 8 * safeIntensity;
  const scaleAmp = 1 + 0.04 * safeIntensity;
  // Static-premium: never play the per-card infinite flash/shine/tilt loop.
  // The chip still visually distinguishes itself via gold gradient + glow.
  const staticFallback = true;
  void reduce;
  void forcedColors;
  void flashOpacity;
  void sheenOpacity;
  void tiltDeg;
  void scaleAmp;
  void period;

  return (
    <motion.span
      role="img"
      aria-label={t("sessions.card.photographerOnSite")}
      title={t("sessions.card.photographerOnSite")}
      initial={staticFallback ? { opacity: 0 } : { opacity: 0, scale: 0.85 }}
      animate={staticFallback ? { opacity: 1 } : { opacity: 1, scale: 1 }}
      transition={
        staticFallback ? { duration: 0.18 } : { type: "spring", stiffness: 380, damping: 22 }
      }
      className="relative inline-flex shrink-0 items-center gap-1 overflow-hidden whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-amber-100 max-w-full align-middle forced-colors:bg-[ButtonFace] forced-colors:text-[ButtonText] forced-colors:border forced-colors:border-[ButtonText]"
      style={{
        background: forcedColors
          ? undefined
          : "linear-gradient(135deg, oklch(0.32 0.06 80) 0%, oklch(0.22 0.04 60) 50%, oklch(0.30 0.07 30) 100%)",
        boxShadow: forcedColors
          ? undefined
          : "inset 0 1px 0 oklch(0.96 0.10 90 / 0.35), inset 0 -1px 0 oklch(0 0 0 / 0.5), 0 4px 14px -4px oklch(0.85 0.18 80 / 0.55)",
        transformStyle: "preserve-3d",
        perspective: "400px",
        contain: "paint",
      }}
    >
      {/* Hard camera-flash burst — sharp white pop synced to the beat */}
      {!staticFallback && (
        <>
          <motion.span
            aria-hidden
            className="pointer-events-none absolute inset-0"
            initial={{ opacity: 0 }}
            animate={{ opacity: [0, 1, 0.35, 0] }}
            transition={{
              duration: period,
              repeat: Infinity,
              ease: "easeOut",
              times: [0, 0.06, 0.18, 0.5],
            }}
            style={{
              background:
                "radial-gradient(circle at 22% 50%, oklch(1 0 0 / 1) 0%, oklch(1 0.04 95 / 0.6) 18%, oklch(1 0 0 / 0.15) 40%, transparent 70%)",
              mixBlendMode: "screen",
            }}
          />
          {/* Lens bloom ring expanding from the camera */}
          <motion.span
            aria-hidden
            className="pointer-events-none absolute left-1.5 top-1/2 h-2 w-2 -translate-y-1/2 rounded-full"
            initial={{ scale: 0.4, opacity: 0 }}
            animate={{ scale: [0.4, 3.2, 4], opacity: [0, flashOpacity, 0] }}
            transition={{
              duration: period,
              repeat: Infinity,
              ease: "easeOut",
              times: [0, 0.18, 0.55],
            }}
            style={{
              background: "oklch(1 0 0 / 0.9)",
              boxShadow: "0 0 14px 4px oklch(1 0.04 95 / 0.85)",
              mixBlendMode: "screen",
              filter: "blur(0.5px)",
            }}
          />
        </>
      )}
      {/* Specular shine sweep — same period as breathing */}
      {!staticFallback && (
        <motion.span
          aria-hidden
          className="pointer-events-none absolute inset-0"
          initial={{ x: "-120%" }}
          animate={{ x: "140%" }}
          transition={{ duration: period, repeat: Infinity, ease: "easeInOut" }}
          style={{
            background: `linear-gradient(110deg, transparent 35%, oklch(1 0 0 / ${sheenOpacity}) 50%, transparent 65%)`,
            filter: "blur(2px)",
          }}
        />
      )}
      {/* 3D-tilting camera icon — same period; capped tilt */}
      <motion.span
        aria-hidden
        className="relative grid h-3.5 w-3.5 shrink-0 place-items-center"
        animate={
          staticFallback
            ? undefined
            : {
                rotateY: [-tiltDeg, tiltDeg, -tiltDeg],
                rotateX: [tiltDeg / 3, -tiltDeg / 3, tiltDeg / 3],
                scale: [1, scaleAmp, 1],
              }
        }
        transition={{ duration: period, repeat: Infinity, ease: "easeInOut" }}
        style={{ transformStyle: "preserve-3d" }}
      >
        <Camera
          className="h-3 w-3 text-amber-200 forced-colors:text-[ButtonText]"
          style={{
            filter: staticFallback
              ? "drop-shadow(0 1px 0 oklch(0 0 0 / 0.6))"
              : `drop-shadow(0 0 ${4 + 4 * safeIntensity}px oklch(0.92 0.18 88 / ${0.55 + 0.35 * safeIntensity})) drop-shadow(0 1px 0 oklch(0 0 0 / 0.6))`,
          }}
        />
        {!staticFallback && (
          <motion.span
            aria-hidden
            className="absolute right-[1px] top-[1px] h-1 w-1 rounded-full"
            style={{
              background: "oklch(1 0 0)",
              boxShadow: `0 0 ${4 + 4 * safeIntensity}px 2px oklch(0.95 0.15 88 / ${0.5 + 0.4 * safeIntensity})`,
            }}
            animate={{ opacity: [0.2, 1, 0.2] }}
            transition={{ duration: period / 2, repeat: Infinity, ease: "easeInOut" }}
          />
        )}
      </motion.span>
      {/* "Photo" text — high-contrast amber by default; metallic shine sweep
         shares the master period so it pulses in sync with breathing.
         Falls back to a solid, AA-contrast color under reduced motion or
         forced-colors so the label is always legible. */}
      <span
        className="relative bg-clip-text"
        style={
          staticFallback
            ? { color: forcedColors ? "ButtonText" : "oklch(0.96 0.10 90)" }
            : {
                color: "transparent",
                backgroundImage:
                  "linear-gradient(110deg, oklch(0.92 0.10 88) 0%, oklch(0.92 0.10 88) 35%, oklch(1 0.02 95) 48%, oklch(1 0.05 95) 52%, oklch(0.92 0.10 88) 65%, oklch(0.92 0.10 88) 100%)",
                backgroundSize: "250% 100%",
                WebkitBackgroundClip: "text",
                backgroundClip: "text",
                animation: `photo-shine ${period}s linear infinite`,
                // Keep a readable amber as fallback color if the gradient
                // ever fails to paint (older WebKit, print, etc.).
                WebkitTextFillColor: "transparent",
              }
        }
      >
        Photo
      </span>
      <style>{`@keyframes photo-shine { 0% { background-position: 200% 0; } 100% { background-position: -50% 0; } }`}</style>
    </motion.span>
  );
}
