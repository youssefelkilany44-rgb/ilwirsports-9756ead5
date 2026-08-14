import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import {
  getDeenFeed,
  togglePrayer,
  toggleDuaBookmark,
  updateDeenSettings,
} from "@/lib/deen.functions";
import { type PrayerTime } from "@/lib/prayer-times.functions";
import { getCanonicalPrayerTimes, buildCanonicalPrayerCacheKey } from "@/lib/prayer-canonical";
import { resolveJakimZoneDetailed } from "@/lib/prayer-reference";
import { useStaffLens } from "@/hooks/use-staff-lens";

import { useApp } from "@/lib/store";
import { haptic, milestoneHaptic, setHapticEnabled } from "@/lib/haptics";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import {
  DuaSheet,
  type Dua,
  type DuaCategoryKey,
  type SwipeSensitivity,
} from "@/components/deen/DuaSheet";
import { GoldDrift } from "@/components/deen/GoldDrift";
import { withAuthFallback } from "@/lib/query-client";
import { useIsAuthLapsed } from "@/lib/auth-lapse";
import { AuthLapseEmpty } from "@/components/AuthLapseEmpty";
import { BookOpen, Heart, Flame, Moon, Sun, RotateCcw, ChevronLeft, ChevronRight, X, Check, BookmarkCheck, Bell, BellOff, AlertTriangle, Settings as SettingsIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { getFriendlyDataError } from "@/lib/data-errors";
import { track } from "@/lib/analytics";
import { PremiumSheet, PremiumButton } from "@/components/ui/ilwir";
import { AiPlanCard } from "@/routes/_tabs.profile";
import { CommunityPrayerCounter } from "@/components/deen/CommunityPrayerCounter";
import { PrayerSyncHealthPanel } from "@/components/deen/PrayerSyncHealthPanel";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";

export const Route = createFileRoute("/_tabs/deen")({
  head: () => ({
    meta: [
      { title: "Deen — ILWIR" },
      {
        name: "description",
        content:
          "Prayer tracker, Quran reflections, dhikr counter, and sports duas — discipline of the soul before discipline of the body.",
      },
      { name: "robots", content: "noindex,nofollow,noarchive" },
      { property: "og:title", content: "Deen — ILWIR" },
      {
        property: "og:description",
        content:
          "Prayer tracker, Quran reflections, dhikr counter and sports duas for the ILWIR brotherhood.",
      },
      { property: "og:url", content: "https://ilwirsports.app/deen" },
      { property: "og:type", content: "website" },
    ],
    links: [{ rel: "canonical", href: "https://ilwirsports.app/deen" }],
  }),
  component: DeenPage,
});

type Card = {
  id: string;
  ayah_ref: string;
  arabic: string;
  translation: string;
  reflection: string | null;
  theme: string | null;
};
type DeenSettings = {
  dhikr_count: number;
  dhikr_target: number;
  reminders_enabled: boolean;
  prayer_reminder_time: string;
  dhikr_reminder_time: string;
  dua_reminder_time: string;
  prayer_reminder_enabled: boolean;
  dhikr_reminder_enabled: boolean;
  dua_reminder_enabled: boolean;
  haptic_enabled: boolean;
  dua_swipe_sensitivity: SwipeSensitivity;
  last_dua_index: number;
  last_dua_category: string;
};

function PrayerRing({ done, total = 5 }: { done: number; total?: number }) {
  const pct = (done / total) * 100;
  const r = 64;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative grid h-44 w-44 place-items-center">
      <svg viewBox="0 0 160 160" className="absolute inset-0 -rotate-90">
        <circle cx="80" cy="80" r={r} stroke="oklch(1 0 0 / 0.08)" strokeWidth="8" fill="none" />
        <circle
          cx="80"
          cy="80"
          r={r}
          stroke="url(#emeraldGrad)"
          strokeWidth="8"
          fill="none"
          strokeDasharray={c}
          strokeDashoffset={c - (pct / 100) * c}
          strokeLinecap="round"
          style={{ transition: "stroke-dashoffset 700ms cubic-bezier(.22,1,.36,1)" }}
        />
        <defs>
          <linearGradient id="emeraldGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="oklch(0.42 0.12 160)" />
            <stop offset="100%" stopColor="oklch(0.78 0.17 156)" />
          </linearGradient>
        </defs>
      </svg>
      <div className="text-center">
        <p className="font-display text-4xl font-bold text-pearl">
          {done}/{total}
        </p>
        <p className="text-[10px] uppercase tracking-[0.3em] text-emerald-glow">Today's prayers</p>
      </div>
    </div>
  );
}

function DeenSkeleton() {
  return (
    <div className="space-y-4 px-5 pt-5 pb-10">
      <Skeleton className="h-10 w-40" />
      <Skeleton className="h-60 w-full rounded-3xl" />
      <Skeleton className="h-32 w-full rounded-3xl" />
      <Skeleton className="h-44 w-full rounded-3xl" />
      <Skeleton className="h-48 w-full rounded-3xl" />
      <div className="grid grid-cols-2 gap-3">
        <Skeleton className="h-24 rounded-2xl" />
        <Skeleton className="h-24 rounded-2xl" />
      </div>
    </div>
  );
}

const REMINDER_STORAGE_KEY = "ilwir-deen-reminder-fired";

function shouldFire(timeHHmm: string, lastFiredDate: string | null, todayKey: string): boolean {
  if (lastFiredDate === todayKey) return false;
  const [h, m] = timeHHmm.split(":").map(Number);
  const now = new Date();
  if (now.getHours() < h) return false;
  if (now.getHours() === h && now.getMinutes() < m) return false;
  return true;
}

function useDailyReminders(settings: DeenSettings | undefined) {
  useEffect(() => {
    if (!settings || !settings.reminders_enabled) return;
    if (typeof window === "undefined" || !("Notification" in window)) return;
    if (Notification.permission !== "granted") return;

    const fire = () => {
      const today = new Date().toISOString().slice(0, 10);
      let fired: Record<string, string> = {};
      try {
        fired = JSON.parse(localStorage.getItem(REMINDER_STORAGE_KEY) || "{}");
      } catch {}
      const checks: { key: string; time: string; title: string; body: string; on: boolean }[] = [
        {
          key: "prayer",
          time: settings.prayer_reminder_time,
          title: "Prayer Tracker",
          body: "Have you logged your prayers today?",
          on: settings.prayer_reminder_enabled,
        },
        {
          key: "dhikr",
          time: settings.dhikr_reminder_time,
          title: "Dhikr Reminder",
          body: "Take a moment for Subhanallah · Alhamdulillah · Allahu Akbar.",
          on: settings.dhikr_reminder_enabled,
        },
        {
          key: "dua",
          time: settings.dua_reminder_time,
          title: "Sports Dua",
          body: "Open today's dua before training.",
          on: settings.dua_reminder_enabled,
        },
      ];
      for (const c of checks) {
        if (!c.on) continue;
        if (shouldFire(c.time, fired[c.key] ?? null, today)) {
          try {
            new Notification(`ILWIR · ${c.title}`, { body: c.body });
            // Gentle pulse so the reminder is felt as well as seen.
            milestoneHaptic([10, 40, 14]);
            fired[c.key] = today;
          } catch {}
        }
      }
      localStorage.setItem(REMINDER_STORAGE_KEY, JSON.stringify(fired));
    };

    fire();
    const id = window.setInterval(fire, 60_000);
    return () => window.clearInterval(id);
  }, [
    settings?.reminders_enabled,
    settings?.prayer_reminder_time,
    settings?.dhikr_reminder_time,
    settings?.dua_reminder_time,
    settings?.prayer_reminder_enabled,
    settings?.dhikr_reminder_enabled,
    settings?.dua_reminder_enabled,
  ]);
}

// ──────────────────────────────────────────────────────────────────────────
// Real prayer-times wiring (replaces the old hardcoded mock).
// Pulls the user's browser geolocation (with a "set your location" prompt
// when blocked), then resolves the 5 daily prayers via the Aladhan API
// server-side. Loading + error states never invent times.
// ──────────────────────────────────────────────────────────────────────────

const COORDS_STORAGE_KEY = "ilwir-deen-coords";
const LIVE_REGION_ID = "ilwir-deen-live";

type Coords = { lat: number; lng: number };

/**
 * Force an assertive screen-reader announcement. Sonner toasts default to
 * role=status (polite) which some screen readers de-prioritize or skip
 * entirely when the toast appears off-screen. A dedicated assertive live
 * region guarantees the message is announced. Focus is intentionally NOT
 * moved — prayer-location save is a passive confirmation, not a context
 * switch, and stealing focus would be hostile to keyboard users.
 */
function announce(message: string) {
  if (typeof document === "undefined") return;
  let el = document.getElementById(LIVE_REGION_ID);
  if (!el) {
    el = document.createElement("div");
    el.id = LIVE_REGION_ID;
    el.setAttribute("role", "status");
    el.setAttribute("aria-live", "assertive");
    el.setAttribute("aria-atomic", "true");
    el.style.cssText =
      "position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0;";
    document.body.appendChild(el);
  }
  // Clear first so identical consecutive messages still announce.
  el.textContent = "";
  window.setTimeout(() => {
    if (el) el.textContent = message;
  }, 50);
}

function usePrayerLocation(): {
  coords: Coords | null;
  request: (opts?: { notify?: boolean }) => void;
  clear: () => void;
  denied: boolean;
} {
  const [coords, setCoords] = useState<Coords | null>(() => {
    if (typeof window === "undefined") return null;
    try {
      const raw = window.localStorage.getItem(COORDS_STORAGE_KEY);
      if (!raw) return null;
      const v = JSON.parse(raw);
      if (typeof v?.lat === "number" && typeof v?.lng === "number") return v;
    } catch {}
    return null;
  });
  const [denied, setDenied] = useState(false);

  const request = (opts: { notify?: boolean } = {}) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setDenied(true);
      if (opts.notify) toast.error("Location unavailable on this device");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const next = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        const hadPrev = !!coords;
        setCoords(next);
        setDenied(false);
        try {
          window.localStorage.setItem(COORDS_STORAGE_KEY, JSON.stringify(next));
        } catch {}
        if (opts.notify) {
          const title = hadPrev ? "Prayer location updated" : "Prayer location saved";
          toast.success(title, {
            description: "We'll use this for accurate prayer times.",
            // Sonner exposes role=status by default; bump priority + duration
            // so assistive tech announces the change reliably.
            duration: 5000,
            closeButton: true,
          });
          // Belt-and-braces a11y: assertive announcement + analytics ping.
          announce(`${title}. Updated prayer times will load shortly.`);
          try {
            track("prayer_location_saved", { source: hadPrev ? "change" : "initial" });
          } catch {}
        }
      },
      () => {
        setDenied(true);
        if (opts.notify)
          toast.error("Couldn't get your location", {
            description: "Check your browser permissions and try again.",
          });
      },
      { enableHighAccuracy: false, timeout: 8_000, maximumAge: 60 * 60 * 1000 },
    );
  };

  const clear = () => {
    setCoords(null);
    setDenied(false);
    try {
      window.localStorage.removeItem(COORDS_STORAGE_KEY);
    } catch {}
    toast.message("Prayer location cleared", { duration: 4000, closeButton: true });
    announce("Prayer location cleared.");
    try {
      track("prayer_location_cleared");
    } catch {}
  };

  // Auto-request once on mount when we have no cached coords AND we haven't
  // been denied. Once persisted, never re-prompt the browser permission.
  useEffect(() => {
    if (!coords && !denied) request();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { coords, request, clear, denied };
}

function PrayerTimesGrid({
  prayers,
  done,
  loading,
  error,
  isFetching,
  failureCount,
  errorUpdatedAt,
  maxRetries,
  retryDelay,
  onRetry,
  onRequestLocation,
  hasLocation,
  onToggle,
  canToggle,
}: {
  prayers: PrayerTime[] | undefined;
  done: { key: string; done: boolean }[];
  loading: boolean;
  error: unknown;
  isFetching: boolean;
  failureCount: number;
  errorUpdatedAt: number;
  maxRetries: number;
  retryDelay: (attempt: number) => number;
  onRetry: () => void;
  onRequestLocation: () => void;
  hasLocation: boolean;
  onToggle: (key: string, isDone: boolean) => void;
  canToggle: boolean;
}) {
  if (!hasLocation) {
    return (
      <div className="mt-5 w-full rounded-2xl border border-gold/25 bg-card/60 p-4 text-center">
        <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-gold">
          Set your location
        </p>
        <p className="mt-1 text-xs text-mist">Real prayer times need your city or location.</p>
        <button
          type="button"
          onClick={onRequestLocation}
          className="mt-3 rounded-full bg-gradient-emerald px-4 py-2 text-[11px] font-bold uppercase tracking-[0.22em] text-primary-foreground"
        >
          Use my location
        </button>
      </div>
    );
  }
  // Mid-retry state: query hasn't fully failed yet but at least one attempt
  // missed. Show progress + countdown to the next backoff attempt.
  if (isFetching && failureCount > 0 && !prayers) {
    return (
      <RetryingCard
        failureCount={failureCount}
        maxRetries={maxRetries}
        errorUpdatedAt={errorUpdatedAt}
        retryDelay={retryDelay}
        onRetry={onRetry}
      />
    );
  }
  if (loading) {
    return (
      <div className="mt-5 grid w-full grid-cols-5 gap-1.5">
        {[0, 1, 2, 3, 4].map((i) => (
          <Skeleton key={i} className="h-14 rounded-xl" />
        ))}
      </div>
    );
  }
  if (error || !prayers) {
    return (
      <div
        role="alert"
        className="mt-5 w-full rounded-2xl border border-destructive/40 bg-destructive/10 p-3 text-center"
      >
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-destructive">
          Prayer times unavailable
        </p>
        <p className="mt-1 text-[10px] text-mist">
          Tried {failureCount}/{maxRetries + 1} times. Tap retry to start over.
        </p>
        <button
          type="button"
          onClick={onRetry}
          className="mt-2 inline-flex items-center gap-1 rounded-full border border-destructive/40 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-destructive"
        >
          <RotateCcw className="h-3 w-3" /> Retry
        </button>
      </div>
    );
  }
  return (
    <div className="mt-5 grid w-full grid-cols-5 gap-1.5">
      {prayers.map((p) => {
        const isDone = done.find((x) => x.key === p.key)?.done ?? false;
        return (
          <button
            key={p.key}
            onClick={() => onToggle(p.key, isDone)}
            disabled={!canToggle}
            className={cn(
              "flex flex-col items-center gap-1 rounded-xl border py-2 text-[10px] font-semibold uppercase tracking-[0.14em] transition active:scale-95 disabled:opacity-50",
              isDone
                ? "border-emerald-core/40 bg-emerald-core/15 text-emerald-glow shadow-emerald-soft"
                : "border-border bg-card text-mist",
            )}
            aria-pressed={isDone}
            aria-label={`${p.label} prayer at ${p.time} ${isDone ? "completed" : "not completed"}`}
          >
            {p.label}
            <span className="text-[9px] text-mist">{p.time}</span>
            {isDone && <Check className="h-3 w-3" />}
          </button>
        );
      })}
    </div>
  );
}

function RetryingCard({
  failureCount,
  maxRetries,
  errorUpdatedAt,
  retryDelay,
  onRetry,
}: {
  failureCount: number;
  maxRetries: number;
  errorUpdatedAt: number;
  retryDelay: (attempt: number) => number;
  onRetry: () => void;
}) {
  // The query already scheduled its next attempt at errorUpdatedAt + delay.
  // Tick once a second so the countdown stays accurate without re-rendering
  // the whole Deen page.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, []);
  const nextDelay = retryDelay(failureCount - 1);
  const nextAt = errorUpdatedAt + nextDelay;
  const remainingMs = Math.max(0, nextAt - now);
  const remainingSec = Math.ceil(remainingMs / 1000);
  const pct = Math.min(100, ((nextDelay - remainingMs) / Math.max(1, nextDelay)) * 100);
  return (
    <div
      role="status"
      aria-live="polite"
      className="mt-5 w-full rounded-2xl border border-gold/30 bg-card/60 p-3 text-center"
    >
      <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-gold">
        Re-fetching prayer times
      </p>
      <p className="mt-1 text-[10px] text-mist">
        Attempt {failureCount} of {maxRetries} ·{" "}
        {remainingMs > 0 ? `next try in ${remainingSec}s` : "trying now…"}
      </p>
      <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-onyx">
        <div
          className="h-full bg-gradient-to-r from-gold/60 to-emerald-glow transition-[width] duration-200"
          style={{ width: `${pct}%` }}
        />
      </div>
      <button
        type="button"
        onClick={onRetry}
        className="mt-2 inline-flex items-center gap-1 rounded-full border border-border bg-onyx px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-mist hover:text-pearl"
      >
        <RotateCcw className="h-3 w-3" /> Retry now
      </button>
    </div>
  );
}

function DeenPage() {
  const { barakah, setBarakah } = useApp();

  const feedFn = useServerFn(getDeenFeed);
  const toggleFn = useServerFn(togglePrayer);
  const bookmarkFn = useServerFn(toggleDuaBookmark);
  const settingsFn = useServerFn(updateDeenSettings);
  const qc = useQueryClient();

  const lapsed = useIsAuthLapsed();
  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["deen-feed"],
    queryFn: withAuthFallback<any>(() => feedFn() as any),
    retry: 1,
  });

  const settings = data?.settings as DeenSettings | undefined;
  useDailyReminders(settings);

  // Keep the shared haptic util in sync with the user's preference.
  useEffect(() => {
    setHapticEnabled(settings?.haptic_enabled ?? true);
  }, [settings?.haptic_enabled]);

  const toggle = useMutation({
    mutationFn: (input: { prayer: string; done: boolean }) => toggleFn({ data: input } as any),
    onMutate: async (input) => {
      await qc.cancelQueries({ queryKey: ["deen-feed"] });
      const prev = qc.getQueryData<any>(["deen-feed"]);
      if (prev) {
        qc.setQueryData(["deen-feed"], {
          ...prev,
          prayers: prev.prayers.map((p: any) =>
            p.key === input.prayer ? { ...p, done: input.done } : p,
          ),
        });
      }
      return { prev };
    },
    onError: (e, _i, ctx) => {
      if (ctx?.prev) qc.setQueryData(["deen-feed"], ctx.prev);
      const f = getFriendlyDataError(e);
      console.error("[deen.togglePrayer]", { code: f.code, raw: f.rawMessage });
      toast.error("Couldn't save prayer", { description: f.userMessage });
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ["deen-feed"] }),
  });

  const bookmarkMut = useMutation({
    mutationFn: (input: { duaId: string; bookmarked: boolean }) =>
      bookmarkFn({ data: input } as any),
    onMutate: async (input) => {
      await qc.cancelQueries({ queryKey: ["deen-feed"] });
      const prev = qc.getQueryData<any>(["deen-feed"]);
      if (prev) {
        const set = new Set<string>(prev.bookmarks ?? []);
        if (input.bookmarked) set.add(input.duaId);
        else set.delete(input.duaId);
        qc.setQueryData(["deen-feed"], { ...prev, bookmarks: Array.from(set) });
      }
      return { prev };
    },
    onError: (e, _i, ctx) => {
      if (ctx?.prev) qc.setQueryData(["deen-feed"], ctx.prev);
      const f = getFriendlyDataError(e);
      console.error("[deen.toggleDuaBookmark]", { code: f.code, raw: f.rawMessage });
      toast.error("Couldn't update bookmark", { description: f.userMessage });
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ["deen-feed"] }),
  });

  // Dhikr — server-persisted with debounced flush + optimistic UI.
  const settingsMut = useMutation({
    mutationFn: (patch: Partial<DeenSettings>) => settingsFn({ data: patch } as any),
    onMutate: async (patch) => {
      await qc.cancelQueries({ queryKey: ["deen-feed"] });
      const prev = qc.getQueryData<any>(["deen-feed"]);
      if (prev) {
        qc.setQueryData(["deen-feed"], {
          ...prev,
          settings: { ...prev.settings, ...patch },
        });
      }
      return { prev };
    },
    onError: (e, _i, ctx) => {
      if (ctx?.prev) qc.setQueryData(["deen-feed"], ctx.prev);
      const f = getFriendlyDataError(e);
      console.error("[deen.updateSettings]", { code: f.code, raw: f.rawMessage });
      toast.error("Couldn't save settings", { description: f.userMessage });
    },
  });

  // Local dhikr counter for instant feedback, flushed to server.
  const [dhikrLocal, setDhikrLocal] = useState<number | null>(null);
  useEffect(() => {
    if (settings && dhikrLocal === null) setDhikrLocal(settings.dhikr_count);
  }, [settings, dhikrLocal]);
  const flushTimer = useRef<number | null>(null);
  const scheduleFlush = (next: number) => {
    if (flushTimer.current) window.clearTimeout(flushTimer.current);
    flushTimer.current = window.setTimeout(() => {
      settingsMut.mutate({ dhikr_count: next });
    }, 600);
  };
  const dhikr = dhikrLocal ?? settings?.dhikr_count ?? 0;
  const dhikrTarget = settings?.dhikr_target ?? 33;

  const completed = data?.prayers.filter((p: any) => p.done).length ?? 0;
  const streak = data?.streak ?? 0;
  const cards = (data?.cards ?? []) as Card[];
  const duas = (data?.duas ?? []) as Dua[];
  const bookmarks = new Set<string>(data?.bookmarks ?? []);

  // Canonical prayer service — same entry point as PremiumSessionMap /
  // PrayerContextPanel / RSVP. Do NOT reintroduce a Deen-only prayer
  // resolver; the authority/method decision lives inside the composer.
  const { coords, request: requestLocation, clear: clearLocation } = usePrayerLocation();
  const PRAYER_MAX_RETRIES = 4;
  const prayerRetryDelay = (attempt: number) => Math.min(8_000, 500 * 2 ** attempt);
  const localDateKey = new Date().toISOString().slice(0, 10);
  const prayerQuery = useQuery({
    queryKey: coords
      ? buildCanonicalPrayerCacheKey({ lat: coords.lat, lng: coords.lng, at: localDateKey })
      : (["prayer-canonical", "no-location"] as const),
    queryFn: ({ signal }) =>
      getCanonicalPrayerTimes({ lat: coords!.lat, lng: coords!.lng, at: localDateKey, signal }),
    enabled: !!coords,
    staleTime: 30 * 60 * 1000,
    retry: PRAYER_MAX_RETRIES,
    retryDelay: prayerRetryDelay,
  });

  const {
    data: prayerTimes,
    isLoading: prayerLoading,
    error: prayerError,
    refetch: refetchPrayer,
    isFetching: prayerFetching,
    failureCount: prayerFailureCount,
    errorUpdatedAt: prayerErrorUpdatedAt,
  } = prayerQuery;

  // Celebrate streak milestone changes with a stronger pulse (bypasses cooldown).
  const lastStreakRef = useRef<number | null>(null);
  useEffect(() => {
    if (lastStreakRef.current === null) {
      lastStreakRef.current = streak;
      return;
    }
    if (streak > lastStreakRef.current) {
      milestoneHaptic([14, 50, 20, 50, 28]);
    }
    lastStreakRef.current = streak;
  }, [streak]);

  // Celebrate hitting the dhikr target.
  const lastDhikrTargetHit = useRef(false);
  useEffect(() => {
    const hit = dhikrTarget > 0 && dhikr >= dhikrTarget;
    if (hit && !lastDhikrTargetHit.current) {
      milestoneHaptic([12, 40, 18, 40, 24]);
    }
    lastDhikrTargetHit.current = hit;
  }, [dhikr, dhikrTarget]);

  const [cardIdx, setCardIdx] = useState(0);
  const activeCard = cards[cardIdx % Math.max(1, cards.length)];

  const [duaOpen, setDuaOpen] = useState(false);
  const [duaInitialCategory, setDuaInitialCategory] = useState<DuaCategoryKey>(
    (settings?.last_dua_category as DuaCategoryKey) ?? "all",
  );
  const [duaInitialIndex, setDuaInitialIndex] = useState<number>(settings?.last_dua_index ?? 0);
  // Sync resume state once when settings first land.
  const resumeHydrated = useRef(false);
  useEffect(() => {
    if (resumeHydrated.current) return;
    if (!settings) return;
    resumeHydrated.current = true;
    setDuaInitialCategory((settings.last_dua_category as DuaCategoryKey) ?? "all");
    setDuaInitialIndex(settings.last_dua_index ?? 0);
  }, [settings]);

  const featuredDua = duas[0];
  const openDuas = (category: DuaCategoryKey) => {
    setDuaInitialCategory(category);
    // Resume index only when reopening the same category we left off in.
    if (settings && category === (settings.last_dua_category as DuaCategoryKey)) {
      setDuaInitialIndex(settings.last_dua_index ?? 0);
    } else {
      setDuaInitialIndex(0);
    }
    setDuaOpen(true);
  };

  // Debounced persistence of the last opened dua position.
  const duaPersistTimer = useRef<number | null>(null);
  const persistDuaPosition = (patch: Partial<DeenSettings>) => {
    if (duaPersistTimer.current) window.clearTimeout(duaPersistTimer.current);
    duaPersistTimer.current = window.setTimeout(() => {
      settingsMut.mutate(patch);
    }, 500);
  };

  const [settingsOpen, setSettingsOpen] = useState(false);

  const weekly = data?.weekly ?? [];
  const weekMax = useMemo(() => Math.max(5, ...weekly.map((w: any) => w.count)), [weekly]);

  if (isLoading) return <DeenSkeleton />;
  if (lapsed && !data) return <AuthLapseEmpty />;

  if (isError) {
    return (
      <EmptyState
        icon={AlertTriangle}
        title="Couldn't load your Deen feed"
        description={(error as Error)?.message ?? "Please check your connection and try again."}
        action={
          <button
            onClick={() => refetch()}
            className="rounded-full bg-gradient-emerald px-5 py-2 text-[11px] font-bold uppercase tracking-[0.22em] text-primary-foreground shadow-emerald-soft"
          >
            Retry
          </button>
        }
      />
    );
  }

  return (
    <div className="pb-10">
      <section className="relative px-5 pt-6">
        <GoldDrift />
        <div className="relative flex items-start justify-between gap-3">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-gold">
              Bismillāh
            </p>
            <h1 className="mt-1 font-display text-3xl font-bold text-pearl">Deen</h1>
            <p className="mt-1 text-sm text-mist">
              Discipline of the soul before discipline of the body.
            </p>
            <span aria-hidden className="mt-3 block h-px w-14 rounded-full bg-gradient-gold" />
          </div>
          <div className="relative flex items-center gap-2">
            <motion.button
              whileTap={{ scale: 0.94 }}
              transition={{ type: "spring", stiffness: 380, damping: 28 }}
              onClick={() => setSettingsOpen(true)}
              className="grid h-9 w-9 place-items-center rounded-2xl border border-border bg-card/70 text-mist backdrop-blur-xl transition-colors hover:text-pearl hover:border-[var(--hairline-strong)]"
              aria-label="Deen settings"
            >
              <SettingsIcon className="h-4 w-4" />
            </motion.button>
            <motion.button
              whileTap={{ scale: 0.94 }}
              transition={{ type: "spring", stiffness: 380, damping: 28 }}
              onClick={() => setBarakah(!barakah)}
              className={cn(
                "flex flex-col items-center gap-1 rounded-2xl border px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.18em] transition-[border-color,box-shadow,color] duration-[var(--dur-base)] ease-[var(--ease-spring)]",
                barakah
                  ? "border-[var(--border-active-gold)] bg-gold/10 text-gold glow-gold-sm premium-shine"
                  : "border-border bg-card/70 text-mist backdrop-blur-xl hover:text-pearl",
              )}
              aria-pressed={barakah}
            >
              {barakah ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              Barakah
            </motion.button>
          </div>
        </div>
      </section>

      <section className="mx-5 mt-5 overflow-hidden rounded-[var(--radius-card)] border border-gold/30 bg-gradient-onyx p-5 shadow-depth-2">
        <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-gold">
          Built on Iman · Driven by Purpose
        </p>
        <p className="mt-2 font-display text-lg font-bold text-pearl">
          Iman · Leadership · Workrate · Ikhlas · Respect
        </p>
        <p className="mt-2 text-[12px] leading-relaxed text-mist">
          Every Deen feature here — prayer times, dhikr, duas, premium audio, insights, prayer-aware
          scheduling — is <span className="text-pearl">free for every tier, forever</span>. ILWIR
          honors its pillars before its product.
        </p>
        <div className="mt-3 rounded-2xl border border-gold/20 bg-onyx/40 p-3">
          <p className="text-[11px] leading-relaxed text-mist">
            <span className="text-gold">A note on Ikhlas:</span> these nudges are for your
            consistency — the real reward is with Allah. Keep your intention for Him alone.
          </p>
        </div>
      </section>

      <CommunityPrayerCounter />

      {!barakah && (
        <section className="relative mx-5 mt-5 overflow-hidden rounded-[var(--radius-card)] border border-[var(--border-active-gold)] bg-gradient-onyx p-5 text-center shadow-depth-2 glow-gold-sm">
          <div
            aria-hidden
            className="pointer-events-none absolute -top-16 left-1/2 h-40 w-72 -translate-x-1/2 rounded-full blur-3xl"
            style={{ background: "oklch(0.78 0.12 82 / 0.18)" }}
          />
          <p className="relative text-[10px] font-semibold uppercase tracking-[0.3em] text-gold">
            Barakah Mode
          </p>
          <p className="relative mt-2 font-display text-base font-bold text-pearl">
            Activate Barakah to unlock your Prayer Tracker, Quran reflections, and dhikr counter.
          </p>
          <motion.button
            whileTap={{ scale: 0.96 }}
            transition={{ type: "spring", stiffness: 380, damping: 28 }}
            onClick={() => setBarakah(true)}
            className="relative mt-4 inline-flex rounded-full bg-gradient-gold px-5 py-2 text-[11px] font-bold uppercase tracking-[0.22em] text-onyx glow-gold-md premium-shine"
          >
            Turn on Barakah
          </motion.button>
        </section>
      )}

      {barakah && (
        <>
          <motion.section
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
            className="relative mx-5 mt-5 flex flex-col items-center overflow-hidden rounded-3xl border border-gold/30 bg-gradient-onyx p-6 shadow-elegant"
          >
            <div
              aria-hidden
              className="pointer-events-none absolute -top-20 left-1/2 h-48 w-72 -translate-x-1/2 rounded-full bg-emerald-core/15 blur-3xl animate-pulse"
            />
            <PrayerRing done={completed} />
            <PrayerTimesGrid
              prayers={prayerTimes?.prayers}
              done={data?.prayers ?? []}
              loading={prayerLoading}
              error={prayerError}
              isFetching={prayerFetching}
              failureCount={prayerFailureCount}
              errorUpdatedAt={prayerErrorUpdatedAt}
              maxRetries={PRAYER_MAX_RETRIES}
              retryDelay={prayerRetryDelay}
              onRetry={() => refetchPrayer()}
              onRequestLocation={() => requestLocation({ notify: true } as any)}
              hasLocation={!!coords}
              onToggle={(key, isDone) => toggle.mutate({ prayer: key, done: !isDone })}
              canToggle={!!data}
            />
            {coords && (
              <p className="mt-2 text-[10px] uppercase tracking-[0.2em] text-mist">
                Location saved ·{" "}
                <button
                  type="button"
                  onClick={() => {
                    clearLocation();
                    (requestLocation as any)({ notify: true });
                  }}
                  className="underline underline-offset-2 hover:text-pearl"
                >
                  Change
                </button>
              </p>
            )}
            {prayerTimes?.authority && (
              <p className="mt-1 text-[10px] text-mist/80" data-testid="deen-prayer-authority">
                {(prayerTimes as any).estimated
                  ? `Estimated — official ${prayerTimes.authority.kind === "official" ? prayerTimes.authority.label : "JAKIM"} time temporarily unavailable`
                  : prayerTimes.authority.kind === "official"
                    ? `${prayerTimes.authority.label} · ${prayerTimes.authority.sublabel}`
                    : `Calculation reference · ${prayerTimes.authority.method.name}`}
              </p>
            )}
            {(prayerTimes as any)?.estimated && (
              <button
                type="button"
                disabled={prayerFetching}
                onClick={() => {
                  toast.info("Retrying official times…");
                  void refetchPrayer().then((r) => {
                    if (!(r.data as any)?.estimated) toast.success("Official times restored.");
                    else
                      toast.error("Official source still unavailable — still showing estimated.");
                  });
                }}
                className="mt-2 inline-flex items-center gap-2 rounded-full border border-gold/40 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-gold transition hover:bg-gold/10 disabled:cursor-wait disabled:opacity-60"
                aria-busy={prayerFetching}
              >
                {prayerFetching && (
                  <span
                    className="inline-block h-3 w-3 animate-spin rounded-full border border-gold/60 border-t-transparent motion-reduce:animate-none"
                    aria-hidden
                  />
                )}
                {prayerFetching ? "Retrying…" : "Try official times again"}
              </button>
            )}
            <StaffPrayerDebugPanelSlot
              coords={coords}
              prayerTimes={prayerTimes}
              fetching={prayerFetching}
            />
          </motion.section>

          <motion.section
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.08 }}
            className="mx-5 mt-4 rounded-3xl border border-gold/25 bg-card p-4 shadow-gold-soft"
          >
            <div className="flex items-center gap-3">
              <div className="grid h-12 w-12 place-items-center rounded-2xl bg-gradient-gold">
                <Flame className="h-5 w-5 text-onyx" />
              </div>
              <div className="flex-1">
                <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-gold">
                  Spiritual streak
                </p>
                <p className="font-display text-lg font-bold text-pearl">
                  {streak} day{streak === 1 ? "" : "s"} · all 5 prayers
                </p>
              </div>
              <p className="font-display text-2xl">{streak > 0 ? "🔥" : "·"}</p>
            </div>

            <div className="mt-4 flex h-16 items-end gap-1.5">
              {weekly.map((w: any) => {
                const h = Math.max(4, (w.count / weekMax) * 100);
                const full = w.count === 5;
                const label = new Date(w.date + "T00:00:00").toLocaleDateString(undefined, {
                  weekday: "narrow",
                });
                return (
                  <div key={w.date} className="flex flex-1 flex-col items-center gap-1">
                    <div
                      className={cn(
                        "w-full rounded-md transition-all",
                        full
                          ? "bg-gradient-to-t from-emerald-core/60 to-emerald-glow"
                          : w.count > 0
                            ? "bg-emerald-core/30"
                            : "bg-border/40",
                      )}
                      style={{ height: `${h}%` }}
                      title={`${w.count}/5`}
                    />
                    <span className="text-[9px] uppercase tracking-widest text-mist">{label}</span>
                  </div>
                );
              })}
            </div>
          </motion.section>

          {/* Quran cards */}
          {cards.length === 0 ? (
            <div className="mx-5 mt-4">
              <EmptyState
                icon={BookOpen}
                title="No Quran reflections yet"
                description="Daily ayah cards will appear here once content is published."
              />
            </div>
          ) : (
            activeCard && (
              <motion.section
                key={activeCard.id}
                initial={{ opacity: 0, x: 16 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.4 }}
                className="relative mx-5 mt-4 overflow-hidden rounded-3xl border border-emerald-core/40 bg-gradient-emerald p-5 shadow-emerald-soft"
              >
                <div
                  aria-hidden
                  className="pointer-events-none absolute -bottom-16 -left-12 h-40 w-40 rounded-full bg-emerald-glow/20 blur-3xl"
                />
                <div className="flex items-center justify-between">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-pearl/70">
                    Quran reflection {activeCard.theme ? `· ${activeCard.theme}` : ""}
                  </p>
                  <div className="flex gap-1">
                    <button
                      onClick={() => setCardIdx((i) => (i - 1 + cards.length) % cards.length)}
                      className="grid h-7 w-7 place-items-center rounded-full border border-pearl/20 text-pearl/80"
                      aria-label="Previous reflection"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => setCardIdx((i) => (i + 1) % cards.length)}
                      className="grid h-7 w-7 place-items-center rounded-full border border-pearl/20 text-pearl/80"
                      aria-label="Next reflection"
                    >
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                <p
                  dir="rtl"
                  lang="ar"
                  className="mt-3 text-right font-arabic text-2xl leading-loose text-pearl"
                >
                  {activeCard.arabic}
                </p>
                <p className="mt-2 text-[13px] italic text-pearl/90">"{activeCard.translation}"</p>
                {activeCard.reflection && (
                  <p className="mt-2 text-[12px] text-pearl/80">{activeCard.reflection}</p>
                )}
                <p className="mt-1 text-[11px] text-pearl/70">— {activeCard.ayah_ref}</p>
              </motion.section>
            )
          )}

          {/* Dhikr */}
          <motion.section
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.12 }}
            className="relative mx-5 mt-4 overflow-hidden rounded-3xl border border-emerald-core/30 bg-card p-5 shadow-elegant"
          >
            <div
              aria-hidden
              className="pointer-events-none absolute -bottom-16 right-0 h-40 w-40 rounded-full bg-emerald-core/10 blur-3xl"
            />
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-emerald-glow">
                  Dhikr counter
                </p>
                <p className="mt-1 font-display text-base font-bold text-pearl">
                  Subhanallah · Alhamdulillah · Allahu Akbar
                </p>
              </div>
              <button
                onClick={() => {
                  haptic(8);
                  setDhikrLocal(0);
                  scheduleFlush(0);
                }}
                className="grid h-9 w-9 place-items-center rounded-full border border-border bg-onyx text-mist"
                aria-label="Reset dhikr"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
            </div>
            <button
              onClick={() => {
                const next = dhikr + 1;
                // Subtle pulse on every tick (rate-limited by haptic cooldown).
                haptic(8);
                // Light celebration at every 33 — traditional dhikr cycle.
                if (next > 0 && next % 33 === 0) milestoneHaptic([10, 30, 14]);
                setDhikrLocal(next);
                scheduleFlush(next);
              }}
              className="mt-4 grid w-full place-items-center rounded-2xl bg-gradient-emerald py-8 shadow-emerald-soft transition active:scale-[0.98]"
              aria-label="Tap to count dhikr"
            >
              <p className="font-display text-5xl font-bold text-primary-foreground">{dhikr}</p>
              <p className="mt-1 text-[10px] font-bold uppercase tracking-[0.3em] text-primary-foreground/80">
                Tap to count · target {dhikrTarget}
              </p>
            </button>
            <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-onyx">
              <div
                className="h-full bg-gradient-to-r from-emerald-core to-emerald-glow transition-all"
                style={{ width: `${Math.min(100, (dhikr / dhikrTarget) * 100)}%` }}
              />
            </div>
            <div className="mt-3 flex items-center justify-between gap-2 text-[11px] text-mist">
              <span>Target</span>
              <div className="flex items-center gap-1">
                {[33, 100, 500].map((t) => (
                  <button
                    key={t}
                    onClick={() => settingsMut.mutate({ dhikr_target: t })}
                    className={cn(
                      "rounded-full border px-2 py-1 text-[10px] font-semibold",
                      dhikrTarget === t
                        ? "border-emerald-core/50 bg-emerald-core/15 text-emerald-glow"
                        : "border-border bg-onyx text-mist",
                    )}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>
          </motion.section>

          {/* Weekly Momentum — relocated from Profile when Barakah is ON */}
          <AiPlanCard whyDeen={null} profile={null} />
        </>
      )}

      {/* Featured Daily Dua — Barakah Mode only */}
      {barakah && featuredDua && (
        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.05 }}
          className="relative mx-5 mt-5 overflow-hidden rounded-3xl border border-emerald-core/30 bg-card/70 p-5 shadow-elegant"
        >
          <div
            aria-hidden
            className="pointer-events-none absolute -top-16 -right-12 h-44 w-44 rounded-full bg-emerald-core/20 blur-3xl"
          />
          <div className="relative flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-emerald-glow">
              <DiamondIcon className="h-4 w-4 animate-pulse" />
              <span className="text-[10px] font-bold uppercase tracking-[0.3em]">
                Dua of the day · {featuredDua.title}
              </span>
            </div>
            <button
              onClick={() => openDuas("all")}
              className="text-[10px] font-bold uppercase tracking-[0.22em] text-mist hover:text-emerald-glow"
            >
              Open →
            </button>
          </div>
          <p
            dir="rtl"
            lang="ar"
            className="relative mt-4 line-clamp-2 text-right font-arabic text-2xl leading-loose text-pearl"
          >
            {featuredDua.arabic}
          </p>
          {featuredDua.meaning && (
            <p className="relative mt-2 line-clamp-2 text-[12px] text-mist">
              {featuredDua.meaning}
            </p>
          )}
          <button
            onClick={() => openDuas("all")}
            className="relative mt-4 inline-flex w-full items-center justify-center rounded-full bg-gradient-emerald py-2.5 text-[11px] font-bold uppercase tracking-[0.22em] text-primary-foreground shadow-emerald-soft transition active:scale-[0.98]"
          >
            Open Sports Duas
          </button>
        </motion.section>
      )}

      <motion.section
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, delay: 0.1 }}
        className="mx-5 mt-4 grid grid-cols-2 gap-3"
      >
        <button
          onClick={() => openDuas("all")}
          className="rounded-2xl border border-border bg-card p-4 text-left shadow-elegant transition hover:-translate-y-0.5 hover:border-emerald-core/40"
        >
          <BookOpen className="h-5 w-5 text-emerald-glow" />
          <p className="mt-3 font-display text-sm font-bold text-pearl">Sports Duas</p>
          <p className="text-[11px] text-mist">{duas.length} available</p>
        </button>
        <button
          onClick={() => openDuas("saved")}
          className="rounded-2xl border border-border bg-card p-4 text-left shadow-elegant transition hover:-translate-y-0.5 hover:border-emerald-core/40"
        >
          <BookmarkCheck className="h-5 w-5 text-emerald-glow" />
          <p className="mt-3 font-display text-sm font-bold text-pearl">Bookmarked</p>
          <p className="text-[11px] text-mist">{bookmarks.size} duas</p>
        </button>
        <button
          onClick={() => setBarakah(true)}
          className="rounded-2xl border border-border bg-card p-4 text-left shadow-elegant transition hover:-translate-y-0.5"
        >
          <Heart className="h-5 w-5 text-emerald-glow" />
          <p className="mt-3 font-display text-sm font-bold text-pearl">Dhikr Counter</p>
          <p className="text-[11px] text-mist">{dhikr} today</p>
        </button>
        <button
          onClick={() => setSettingsOpen(true)}
          className="rounded-2xl border border-border bg-card p-4 text-left shadow-elegant transition hover:-translate-y-0.5"
        >
          {settings?.reminders_enabled ? (
            <Bell className="h-5 w-5 text-emerald-glow" />
          ) : (
            <BellOff className="h-5 w-5 text-mist" />
          )}
          <p className="mt-3 font-display text-sm font-bold text-pearl">Reminders</p>
          <p className="text-[11px] text-mist">
            {settings?.reminders_enabled ? "On · customize times" : "Off"}
          </p>
        </button>
      </motion.section>

      {/* Dua bottom sheet */}
      <DuaSheet
        open={duaOpen}
        onClose={() => setDuaOpen(false)}
        duas={duas}
        bookmarks={bookmarks}
        initialCategory={duaInitialCategory}
        initialIndex={duaInitialIndex}
        swipeSensitivity={(settings?.dua_swipe_sensitivity as SwipeSensitivity) ?? "medium"}
        onToggleBookmark={(id, next) => bookmarkMut.mutate({ duaId: id, bookmarked: next })}
        onIndexChange={(i) => persistDuaPosition({ last_dua_index: i })}
        onCategoryChange={(c) => persistDuaPosition({ last_dua_category: c, last_dua_index: 0 })}
      />

      {/* Settings modal */}
      {settingsOpen && settings && (
        <SettingsModal
          settings={settings}
          onClose={() => setSettingsOpen(false)}
          onSave={(patch) => settingsMut.mutate(patch)}
        />
      )}

      {/* Dev-only: verifies coords rehydrate + prayer grid reloads cleanly. */}
      <PrayerSyncHealthPanel
        query={prayerQuery}
        onSimulateReload={() => {
          void refetchPrayer();
        }}
      />
    </div>
  );
}

function SettingsModal({
  settings,
  onClose,
  onSave,
}: {
  settings: DeenSettings;
  onClose: () => void;
  onSave: (patch: Partial<DeenSettings>) => void;
}) {
  const [enabled, setEnabled] = useState(settings.reminders_enabled);
  const [prayer, setPrayer] = useState(settings.prayer_reminder_time);
  const [dhikr, setDhikr] = useState(settings.dhikr_reminder_time);
  const [dua, setDua] = useState(settings.dua_reminder_time);
  const [prayerOn, setPrayerOn] = useState(settings.prayer_reminder_enabled);
  const [dhikrOn, setDhikrOn] = useState(settings.dhikr_reminder_enabled);
  const [duaOn, setDuaOn] = useState(settings.dua_reminder_enabled);
  const [target, setTarget] = useState(settings.dhikr_target);
  const [hapticOn, setHapticOn] = useState(settings.haptic_enabled);
  const [sensitivity, setSensitivity] = useState<SwipeSensitivity>(
    (settings.dua_swipe_sensitivity as SwipeSensitivity) ?? "medium",
  );
  const [permission, setPermission] = useState<NotificationPermission | "unsupported">(() =>
    typeof window !== "undefined" && "Notification" in window
      ? Notification.permission
      : "unsupported",
  );
  const [testStatus, setTestStatus] = useState<string | null>(null);

  const requestPerm = async () => {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    const p = await Notification.requestPermission();
    setPermission(p);
  };

  const testReminders = () => {
    if (permission !== "granted") {
      setTestStatus("Allow notifications first to test.");
      return;
    }
    const items = [
      prayerOn && { title: "Prayer Tracker", body: "Test · log your prayers today." },
      dhikrOn && { title: "Dhikr Reminder", body: "Test · time for dhikr." },
      duaOn && { title: "Sports Dua", body: "Test · open today's dua." },
    ].filter(Boolean) as { title: string; body: string }[];
    if (items.length === 0) {
      setTestStatus("Turn on at least one reminder to test.");
      return;
    }
    items.forEach((item, idx) => {
      setTimeout(() => {
        try {
          new Notification(`ILWIR · ${item.title}`, { body: item.body });
        } catch {}
      }, idx * 400);
    });
    setTestStatus(`Sent ${items.length} test notification${items.length === 1 ? "" : "s"}.`);
  };

  const save = () => {
    onSave({
      reminders_enabled: enabled,
      prayer_reminder_time: prayer,
      dhikr_reminder_time: dhikr,
      dua_reminder_time: dua,
      prayer_reminder_enabled: prayerOn,
      dhikr_reminder_enabled: dhikrOn,
      dua_reminder_enabled: duaOn,
      dhikr_target: target,
      haptic_enabled: hapticOn,
      dua_swipe_sensitivity: sensitivity,
    });
    // Apply haptic preference immediately so the confirmation tap respects it.
    setHapticEnabled(hapticOn);
    if (hapticOn) haptic(12);
    onClose();
  };

  return (
    <PremiumSheet
      open
      onClose={onClose}
      tone="emerald"
      eyebrow={
        <>
          <SettingsIcon className="h-3.5 w-3.5" />
          Deen reminders
        </>
      }
      title="Customize your day"
      className="max-h-[90vh] overflow-y-auto"
    >
      <label className="mt-5 flex items-center justify-between rounded-2xl border border-border bg-card px-4 py-3">
        <span className="text-sm text-pearl">Enable daily reminders</span>
        <input
          type="checkbox"
          checked={enabled}
          onChange={(e) => setEnabled(e.target.checked)}
          className="h-5 w-5 accent-emerald-500"
        />
      </label>

      {permission === "default" && (
        <div className="mt-3 rounded-2xl border border-gold/40 bg-gold/10 p-3">
          <p className="text-[11px] text-gold">
            Browser notifications are off. Allow them to receive reminders even when ILWIR is in the
            background.
          </p>
          <button
            onClick={requestPerm}
            className="mt-2 w-full rounded-full bg-gradient-gold px-4 py-2 text-[11px] font-bold uppercase tracking-[0.22em] text-onyx"
          >
            Allow browser notifications
          </button>
        </div>
      )}
      {permission === "denied" && (
        <div className="mt-3 rounded-2xl border border-destructive/40 bg-destructive/10 p-3">
          <p className="text-[11px] font-semibold text-destructive">Notifications are blocked</p>
          <p className="mt-1 text-[11px] text-mist">
            To receive reminders, open your browser site settings for ILWIR and set Notifications to
            "Allow", then reload this page.
          </p>
        </div>
      )}
      {permission === "unsupported" && (
        <p className="mt-3 text-[11px] text-mist">
          Your browser doesn't support notifications — reminders will still surface in-app.
        </p>
      )}

      <div className="mt-5 grid grid-cols-1 gap-3">
        <ReminderRow
          label="Prayer tracker"
          time={prayer}
          onTime={setPrayer}
          on={prayerOn}
          onToggle={setPrayerOn}
          disabled={!enabled}
        />
        <ReminderRow
          label="Dhikr prompt"
          time={dhikr}
          onTime={setDhikr}
          on={dhikrOn}
          onToggle={setDhikrOn}
          disabled={!enabled}
        />
        <ReminderRow
          label="Sports dua"
          time={dua}
          onTime={setDua}
          on={duaOn}
          onToggle={setDuaOn}
          disabled={!enabled}
        />
      </div>

      <button
        onClick={testReminders}
        disabled={!enabled}
        className="mt-4 w-full rounded-full border border-emerald-core/40 bg-emerald-core/10 px-4 py-2 text-[11px] font-bold uppercase tracking-[0.22em] text-emerald-glow disabled:opacity-50"
      >
        Test reminders
      </button>
      {testStatus && <p className="mt-2 text-center text-[11px] text-mist">{testStatus}</p>}

      <div className="mt-5 rounded-2xl border border-border bg-card p-4">
        <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-mist">Dhikr target</p>
        <input
          type="number"
          min={1}
          max={10000}
          value={target}
          onChange={(e) => setTarget(Math.max(1, Number(e.target.value) || 1))}
          className="mt-2 w-full rounded-xl border border-border bg-onyx px-3 py-2 font-display text-lg text-pearl outline-none focus:border-emerald-core/50"
        />
      </div>

      <label className="mt-4 flex items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-3">
        <span className="min-w-0">
          <span className="block text-sm text-pearl">Haptic feedback</span>
          <span className="block text-[11px] text-mist">
            Gentle vibrations for taps, swipes, streaks &amp; reminders.
          </span>
        </span>
        <input
          type="checkbox"
          checked={hapticOn}
          onChange={(e) => {
            setHapticOn(e.target.checked);
            setHapticEnabled(e.target.checked);
            if (e.target.checked) haptic(14, { force: true });
          }}
          className="h-5 w-5 accent-emerald-500"
          aria-label="Toggle haptic feedback"
        />
      </label>

      <div className="mt-4 rounded-2xl border border-border bg-card p-4">
        <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-mist">
          Dua swipe sensitivity
        </p>
        <p className="mt-1 text-[11px] text-mist">
          How easily a flick advances to the next dua card.
        </p>
        <div
          className="mt-3 grid grid-cols-3 gap-2"
          role="radiogroup"
          aria-label="Dua swipe sensitivity"
        >
          {(["low", "medium", "high"] as const).map((s) => {
            const active = sensitivity === s;
            return (
              <button
                key={s}
                role="radio"
                aria-checked={active}
                onClick={() => {
                  setSensitivity(s);
                  haptic(8);
                }}
                className={cn(
                  "rounded-xl border px-2 py-2 text-[10px] font-bold uppercase tracking-[0.2em] transition",
                  active
                    ? "border-emerald-core/50 bg-emerald-core/15 text-emerald-glow shadow-emerald-soft"
                    : "border-border bg-onyx text-mist",
                )}
              >
                {s}
              </button>
            );
          })}
        </div>
      </div>

      <PremiumButton
        variant="primary"
        size="lg"
        onClick={save}
        className="mt-6 w-full uppercase tracking-[0.22em]"
      >
        Save reminders
      </PremiumButton>
    </PremiumSheet>
  );
}

function ReminderRow({
  label,
  time,
  onTime,
  on,
  onToggle,
  disabled,
}: {
  label: string;
  time: string;
  onTime: (v: string) => void;
  on: boolean;
  onToggle: (v: boolean) => void;
  disabled?: boolean;
}) {
  const off = disabled || !on;
  return (
    <div
      className={cn(
        "rounded-2xl border border-border bg-card px-4 py-3 transition",
        disabled && "opacity-50",
      )}
    >
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm text-pearl">{label}</span>
        <label className="flex items-center gap-2">
          <span className="text-[10px] uppercase tracking-[0.22em] text-mist">
            {on ? "On" : "Off"}
          </span>
          <input
            type="checkbox"
            checked={on}
            disabled={disabled}
            onChange={(e) => onToggle(e.target.checked)}
            className="h-5 w-5 accent-emerald-500"
          />
        </label>
      </div>
      <div className="mt-2 flex items-center justify-between">
        <span className="text-[10px] uppercase tracking-[0.22em] text-mist">Time</span>
        <input
          type="time"
          value={time}
          disabled={off}
          onChange={(e) => onTime(e.target.value)}
          className="rounded-lg border border-border bg-onyx px-2 py-1 font-mono text-sm text-pearl outline-none focus:border-emerald-core/50 disabled:opacity-50"
        />
      </div>
    </div>
  );
}

function StaffPrayerDebugPanelSlot({
  coords,
  prayerTimes,
  fetching,
}: {
  coords: { lat: number; lng: number } | null;
  prayerTimes: any;
  fetching: boolean;
}) {
  const { isStaff, isAdmin } = useStaffLens() as any;
  const canSee = !!(isStaff || isAdmin);
  if (!canSee || !coords) return null;
  if (typeof window === "undefined") return null;
  if (!new URLSearchParams(window.location.search).has("debug")) return null;
  return <PrayerDebugPanel coords={coords} prayerTimes={prayerTimes} fetching={fetching} />;
}

function PrayerDebugPanel({
  coords,
  prayerTimes,
  fetching,
}: {
  coords: { lat: number; lng: number };
  prayerTimes: any;
  fetching: boolean;
}) {
  const detail = resolveJakimZoneDetailed(coords.lat, coords.lng);
  const auth = prayerTimes?.authority;
  const authStr = auth
    ? auth.kind === "official"
      ? `${auth.label} · ${auth.sublabel}`
      : `calculated · ${auth.method?.name}`
    : "—";
  const estimated = !!prayerTimes?.estimated;
  const zoneNull = !detail.zone;
  const inMY = detail.inMalaysia;
  const fallbackReason = zoneNull
    ? inMY
      ? "Inside Malaysia but no nearest-centroid match — using AlAdhan calculated."
      : "Outside Malaysia/Singapore — using AlAdhan calculated (no official authority)."
    : estimated
      ? "JAKIM/MUIS unreachable — showing AlAdhan calculated as estimated."
      : null;
  // JAKIM ihtiyati (precaution) minutes commonly applied on top of raw
  // astronomical calculation. AlAdhan does NOT apply these, which is why
  // estimated times can be 1–5 min earlier than official JAKIM.
  const IHTIYATI: Record<string, number> = {
    Subuh: 0,
    Syuruk: -1,
    Zohor: 2,
    Asar: 2,
    Maghrib: 1,
    Isyak: 2,
  };
  const ihtiyatiStr = Object.entries(IHTIYATI)
    .map(([k, v]) => `${k} ${v >= 0 ? "+" : ""}${v}`)
    .join(" · ");
  const nowIso = new Date().toISOString();
  const lines = [
    `coords: ${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)}`,
    `in Malaysia: ${detail.inMalaysia} · in Singapore: ${detail.inSingapore}`,
    `JAKIM zone: ${detail.zone?.code ?? "—"}${detail.zone?.name ? ` (${detail.zone.name})` : ""}`,
    `centroid distance: ${detail.distanceKm != null ? `${detail.distanceKm.toFixed(2)} km` : "—"}`,
    `authority: ${authStr}`,
    `estimated: ${estimated}`,
    `tz: ${prayerTimes?.timezone ?? "—"} · date: ${prayerTimes?.date ?? "—"}`,
    `fetchedAt: ${prayerTimes?.fetchedAt ? new Date(prayerTimes.fetchedAt).toISOString() : "—"}`,
    `now: ${nowIso}`,
    ...(fallbackReason ? [`fallback: ${fallbackReason}`] : []),
    ...(estimated ? [`ihtiyati (JAKIM, minutes): ${ihtiyatiStr}`] : []),
  ];
  const onCopy = async () => {
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      toast.success("Debug details copied.");
    } catch {
      toast.error("Couldn't copy — clipboard blocked.");
    }
  };
  const onDownload = () => {
    try {
      const payload = {
        coords,
        inMalaysia: detail.inMalaysia,
        inSingapore: detail.inSingapore,
        zone: detail.zone ?? null,
        centroidDistanceKm: detail.distanceKm ?? null,
        authority: auth ?? null,
        estimated,
        fallbackReason,
        ihtiyatiMinutes: estimated ? IHTIYATI : null,
        timezone: prayerTimes?.timezone ?? null,
        date: prayerTimes?.date ?? null,
        fetchedAt: prayerTimes?.fetchedAt ? new Date(prayerTimes.fetchedAt).toISOString() : null,
        exportedAt: nowIso,
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `prayer-debug-${Date.now()}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      toast.error("Couldn't download debug JSON.");
    }
  };
  return (
    <div
      className="mt-2 rounded-xl border border-mist/20 bg-onyx/60 p-2 font-mono text-[10px] text-mist"
      data-testid="deen-prayer-debug"
      aria-busy={fetching}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="font-semibold text-pearl">
          Prayer debug{fetching ? " · refreshing…" : ""}
        </div>
        <div className="flex gap-1">
          <button
            type="button"
            onClick={onCopy}
            className="rounded border border-mist/30 px-2 py-0.5 text-[9px] uppercase tracking-wider text-mist hover:border-gold hover:text-gold"
          >
            Copy
          </button>
          <button
            type="button"
            onClick={onDownload}
            className="rounded border border-mist/30 px-2 py-0.5 text-[9px] uppercase tracking-wider text-mist hover:border-gold hover:text-gold"
          >
            Download JSON
          </button>
        </div>
      </div>
      {fallbackReason && (
        <div className="mt-1 rounded border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-[10px] text-amber-200">
          ⚠ Fallback: {fallbackReason}
        </div>
      )}
      {estimated && (
        <div className="mt-1 rounded border border-sky-500/30 bg-sky-500/10 px-2 py-1 text-[10px] text-sky-200">
          ℹ Estimated — JAKIM ihtiyati not applied. Typical offsets: {ihtiyatiStr} min. This
          explains the 1–5 min difference vs official.
        </div>
      )}
      {lines.map((l, i) => (
        <div key={i}>{l}</div>
      ))}
    </div>
  );
}
