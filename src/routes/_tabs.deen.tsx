import { readDuaResume, writePendingDuaResume, acknowledgeDuaResume, type DuaResume } from "@/lib/dua-resume";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import {
  getDeenFeed,
  getPublicDeenContent,
  togglePrayer,
  toggleDuaBookmark,
  updateDeenSettings,
} from "@/lib/deen.functions";
import { withDeadline, SSR_LOADER_DEADLINE_MS } from "@/lib/ssr-deadline";
import { type PrayerTime } from "@/lib/prayer-times.functions";
import { formatPrayerTime12h, pickDailySalahQuote } from "@/lib/salah-quotes";
import { sendTestPushToSelf } from "@/lib/push-test.functions";
import { getCanonicalPrayerTimes, buildCanonicalPrayerCacheKey } from "@/lib/prayer-canonical";
import { browserLocalDateKey } from "@/lib/time-zone";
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
import { QiblaCompass } from "@/components/deen/QiblaCompass";
import { QiblaFullScreen } from "@/components/deen/QiblaFullScreen";
import { withAuthFallback } from "@/lib/query-client";
import { useIsAuthLapsed } from "@/lib/auth-lapse";
import { AuthLapseEmpty } from "@/components/AuthLapseEmpty";
import { BookOpen, Heart, Flame, Moon, Sun, RotateCcw, ChevronLeft, ChevronRight, X, Check, BookmarkCheck, Bell, BellOff, AlertTriangle, Info, Settings as SettingsIcon, Maximize2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { getFriendlyDataError } from "@/lib/data-errors";

import { PremiumSheet, PremiumButton } from "@/components/ui/ilwir";
import { AiPlanCard } from "@/routes/_tabs.profile";
import { CommunityPrayerCounter } from "@/components/deen/CommunityPrayerCounter";
import { PrayerSyncHealthPanel } from "@/components/deen/PrayerSyncHealthPanel";
import { AdhkarSection } from "@/components/deen/AdhkarSection";
import { DeenConsistencyStats } from "@/components/deen/DeenConsistencyStats";
import { APPROVED_FALLBACK_QURAN_CARDS } from "@/lib/adhkar-catalog";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";
import { useI18n } from "@/lib/i18n";
import { useAuth } from "@/lib/auth";
import { authBoot } from "@/lib/auth-boot";
import { createMediaActorScope } from "@/lib/store/media-actor-scope";
import { PublicDeenView } from "@/components/deen/PublicDeenView";
import { buildBreadcrumbJsonLd, buildFaqJsonLd, jsonLdScript } from "@/lib/seo-jsonld";

// Spec 016 FR-016-33: English FAQ source for JSON-LD (crawlers read the
// default locale). The visible FAQ is rendered from the same i18n keys.
const DEEN_URL = "https://ilwirsports.app/deen";
const DEEN_FAQ_EN = [
  {
    question: "Is my prayer tracking on ILWIR private?",
    answer:
      "Yes. Your prayer log, streak, bookmarks, dhikr count and Deen settings are visible only to you. They are never shown on public pages or to other members.",
  },
  {
    question: "Where do ILWIR prayer times come from?",
    answer:
      "In Malaysia, ILWIR uses the official JAKIM zone times for your location. You set a city or allow location so the times match where you are.",
  },
  {
    question: "How does ILWIR help me pray when I play sport?",
    answer:
      "Session pages show the prayer times that fall around kick-off so hosts and players can plan a proper prayer break. The guide to match-day prayer scheduling explains how to plan evening games around Maghrib and Isha.",
  },
  {
    question: "Does the Deen tab cost anything?",
    answer: "No. Worship features on ILWIR are free for every member.",
  },
];

export const Route = createFileRoute("/_tabs/deen")({
  loader: async () => {
    const publicDeen = await withDeadline(
      getPublicDeenContent(),
      SSR_LOADER_DEADLINE_MS,
      { duas: [], cards: [] },
      "deen public content",
    );
    return { publicDeen };
  },
  head: () => ({
    meta: [
      { title: "Deen — prayer times, sports duas & Quran reflections | ILWIR" },
      {
        name: "description",
        content:
          "Prayer-aware sport for Muslim athletes in Malaysia: JAKIM prayer times, sports duas and Quran reflections. Your prayer tracking stays private.",
      },
      { property: "og:title", content: "Deen — ILWIR" },
      {
        property: "og:description",
        content:
          "Sports duas, Quran reflections and prayer-aware play. Discipline of the soul before discipline of the body.",
      },
      { property: "og:url", content: DEEN_URL },
      { property: "og:type", content: "website" },
      { property: "og:image", content: "https://ilwirsports.app/og-default.jpg?v=3" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: "Deen — ILWIR" },
      {
        name: "twitter:description",
        content: "Sports duas, Quran reflections and prayer-aware play for Muslim athletes.",
      },
      { name: "twitter:image", content: "https://ilwirsports.app/og-default.jpg?v=3" },
    ],
    links: [{ rel: "canonical", href: DEEN_URL }],
    scripts: [
      jsonLdScript({ "@context": "https://schema.org", ...buildFaqJsonLd(DEEN_FAQ_EN, DEEN_URL) }),
      jsonLdScript(
        buildBreadcrumbJsonLd([
          { name: "ILWIR SPORTS", url: "https://ilwirsports.app/" },
          { name: "Deen", url: DEEN_URL },
        ]),
      ),
    ],
  }),
  component: DeenRoute,
});

/**
 * Guests (and crawlers) get the public library + FAQ; members get the full
 * private Deen experience. The private feed is never requested for guests.
 */
function DeenRoute() {
  const { user, session, loading, authConfirmed, actorRevision } = useAuth();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const { publicDeen } = Route.useLoaderData();
  if (!mounted || loading || !authConfirmed || !user || session?.user.id !== user.id) return <PublicDeenView initialData={publicDeen} />;
  return <DeenPage key={user.id + ":" + actorRevision} actor={user.id} actorRevision={actorRevision} />;
}

type Card = {
  id: string;
  ayah_ref: string;
  arabic: string;
  translation: string;
  reflection: string | null;
  theme: string | null;
};
type DeenSettings = {
  prayer_closing_alert_minutes?: number | null;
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
  const { t } = useI18n();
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
        <p className="text-[10px] uppercase tracking-[0.3em] text-emerald-glow">{t("deen.prayer.todaysPrayers")}</p>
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

function useDailyReminders(settings: DeenSettings | undefined, actor: string, isCurrent: () => boolean) {
  const { t } = useI18n();
  useEffect(() => {
    if (!settings || !settings.reminders_enabled) return;
    if (typeof window === "undefined" || !("Notification" in window)) return;
    if (Notification.permission !== "granted") return;

    const fire = () => {
      if (!isCurrent()) return;
      // DEF-07: the once-per-day latch must flip at LOCAL midnight, not at
      // 08:00 MYT (UTC date). Otherwise a 06:30 Fajr reminder can fire twice.
      const today = browserLocalDateKey();
      let fired: Record<string, string> = {};
      try {
        const stored = JSON.parse(localStorage.getItem(REMINDER_STORAGE_KEY + ":" + actor) || "{}");
        if (stored && typeof stored === "object" && !Array.isArray(stored)) fired = stored;
      } catch {}
      const checks: { key: string; time: string; title: string; body: string; on: boolean }[] = [
        {
          key: "prayer",
          time: settings.prayer_reminder_time,
           title: t("deen.reminder.prayerTracker"),
           body: t("deen.reminder.loggedPrayers"),
          on: settings.prayer_reminder_enabled,
        },
        {
          key: "dhikr",
          time: settings.dhikr_reminder_time,
           title: t("deen.reminder.dhikrReminder"),
           body: t("deen.reminder.dhikrBody"),
          on: settings.dhikr_reminder_enabled,
        },
        {
          key: "dua",
          time: settings.dua_reminder_time,
           title: t("deen.reminder.sportsDua"),
           body: t("deen.reminder.duaBody"),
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
      try { localStorage.setItem(REMINDER_STORAGE_KEY + ":" + actor, JSON.stringify(fired)); } catch { /* Storage can be disabled. */ }
    };

    fire();
    const id = window.setInterval(fire, 60_000);
    return () => window.clearInterval(id);
  }, [
    actor, isCurrent,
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
function announce(message: string, isCurrent: () => boolean) {
  if (!isCurrent()) return;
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
    if (el && isCurrent()) el.textContent = message;
  }, 50);
}

function usePrayerLocation(actor: string, isCurrent: () => boolean): {
  coords: Coords | null;
  request: (opts?: { notify?: boolean }) => void;
  clear: () => void;
  denied: boolean;
} {
  const { t } = useI18n();
  const [coords, setCoords] = useState<Coords | null>(() => {
    if (typeof window === "undefined") return null;
    try {
      const raw = window.localStorage.getItem(COORDS_STORAGE_KEY + ":" + actor);
      if (!raw) return null;
      const v = JSON.parse(raw);
      if (typeof v?.lat === "number" && typeof v?.lng === "number") return v;
    } catch {}
    return null;
  });
  const [denied, setDenied] = useState(false);
  const locationRequest = useRef(0);

  const request = (opts: { notify?: boolean } = {}) => {
    if (!isCurrent()) return;
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setDenied(true);
       if (opts.notify) toast.error(t("deen.location.unavailable"));
      return;
    }
    const requestId = ++locationRequest.current;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (!isCurrent() || locationRequest.current !== requestId) return;
        const next = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        const hadPrev = !!coords;
        setCoords(next);
        setDenied(false);
        try {
          window.localStorage.setItem(COORDS_STORAGE_KEY + ":" + actor, JSON.stringify(next));
        } catch {}
        if (opts.notify) {
           const title = hadPrev ? t("deen.location.updated") : t("deen.location.saved");
          toast.success(title, {
             description: t("deen.location.accurateTimes"),
            // Sonner exposes role=status by default; bump priority + duration
            // so assistive tech announces the change reliably.
            duration: 5000,
            closeButton: true,
          });
          // Belt-and-braces a11y: assertive announcement. No analytics ping —
          // worship activity is never instrumented (021 FR-042).
           announce(`${title}. ${t("deen.location.updatedTimesSoon")}`, isCurrent);
        }
      },
      () => {
        if (!isCurrent() || locationRequest.current !== requestId) return;
        setDenied(true);
        if (opts.notify)
           toast.error(t("deen.location.couldNotGet"), {
             description: t("deen.location.checkPermissions"),
          });
      },
      { enableHighAccuracy: false, timeout: 8_000, maximumAge: 60 * 60 * 1000 },
    );
  };

  const clear = () => {
    if (!isCurrent()) return;
    locationRequest.current += 1;
    setCoords(null);
    setDenied(false);
    try {
      window.localStorage.removeItem(COORDS_STORAGE_KEY + ":" + actor);
    } catch {}
    toast.message(t("deen.location.cleared"), { duration: 4000, closeButton: true });
    announce(`${t("deen.location.cleared")}.`, isCurrent);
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
  const { t } = useI18n();
  if (!hasLocation) {
    return (
      <div className="mt-5 w-full rounded-2xl border border-gold/25 bg-card/60 p-4 text-center">
        <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-gold">
          {t("deen.location.setLocation")}
        </p>
        <p className="mt-1 text-xs text-mist">{t("deen.location.needCity")}</p>
        <button
          type="button"
          onClick={onRequestLocation}
          className="mt-3 rounded-full bg-gradient-emerald px-4 py-2 text-[11px] font-bold uppercase tracking-[0.22em] text-primary-foreground"
        >
          {t("deen.location.useMyLocation")}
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
          {t("deen.prayer.unavailable")}
        </p>
        <p className="mt-1 text-[10px] text-mist">
          {t("deen.prayer.retryCount", { count: failureCount, total: maxRetries + 1 })}
        </p>
        <button
          type="button"
          onClick={onRetry}
          className="mt-2 inline-flex items-center gap-1 rounded-full border border-destructive/40 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-destructive"
        >
          <RotateCcw className="h-3 w-3" /> {t("deen.action.retry")}
        </button>
      </div>
    );
  }
  const dailyQuote = pickDailySalahQuote(browserLocalDateKey());
  return (
    <div className="mt-5 w-full space-y-3">
      <div className="grid w-full grid-cols-5 gap-1.5">
        {prayers.map((p) => {
          const isDone = done.find((x) => x.key === p.key)?.done ?? false;
          const displayTime = formatPrayerTime12h(p.time);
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
              aria-label={t(isDone ? "deen.prayer.completedAria" : "deen.prayer.notCompletedAria", { name: p.label, time: displayTime })}
            >
              {p.label}
              <span className="text-[9px] tabular-nums text-mist">{displayTime}</span>
              {isDone && <Check className="h-3 w-3" />}
            </button>
          );
        })}
      </div>

      <aside
        data-testid="deen-daily-salah-quote"
        className="rounded-2xl border border-gold/30 bg-gold/5 px-3.5 py-2.5 text-center"
      >
        <p dir="rtl" lang="ar" className="font-serif text-[13px] leading-relaxed text-gold-ink">
          {dailyQuote.arabic}
        </p>
        <p className="mt-1 text-[11px] leading-snug text-pearl/90">
          {dailyQuote.translation}
        </p>
        <p className="mt-1 text-[9px] font-semibold uppercase tracking-[0.18em] text-mist">
          {dailyQuote.source}
        </p>
      </aside>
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
  const { t } = useI18n();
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
        {t("deen.prayer.refetching")}
      </p>
      <p className="mt-1 text-[10px] text-mist">
         {t("deen.prayer.attempt", { count: failureCount, total: maxRetries })} ·{" "}
         {remainingMs > 0 ? t("deen.prayer.nextTry", { seconds: remainingSec }) : t("deen.prayer.tryingNow")}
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
        <RotateCcw className="h-3 w-3" /> {t("deen.prayer.retryNow")}
      </button>
    </div>
  );
}

function DeenPage({ actor, actorRevision }: { actor: string; actorRevision: number }) {
  const { t } = useI18n();
  const { barakah, setBarakah } = useApp();

  const scopeRef = useRef<ReturnType<typeof createMediaActorScope> | null>(null);
  if (!scopeRef.current) scopeRef.current = createMediaActorScope(actor, actorRevision);
  const actorScope = scopeRef.current;
  const feedFn = actorScope.wrap(useServerFn(getDeenFeed));
  const toggleFn = actorScope.wrap(useServerFn(togglePrayer));
  const bookmarkFn = actorScope.wrap(useServerFn(toggleDuaBookmark));
  const settingsFn = actorScope.wrap(useServerFn(updateDeenSettings));
  const qc = useQueryClient();
  const feedKey = useMemo(() => ["deen-feed", actor, actorRevision] as const, [actor, actorRevision]);
  const prayerPrefix = useMemo(() => ["deen-prayer-reference", actor, actorRevision] as const, [actor, actorRevision]);
  const flushTimer = useRef<number | null>(null);
  const duaPersistTimer = useRef<number | null>(null);
  const [scopeReady, setScopeReady] = useState(false);
  useLayoutEffect(() => {
    actorScope.activate();
    setScopeReady(true);
    const invalidate = () => {
      actorScope.dispose();
      if (flushTimer.current !== null) window.clearTimeout(flushTimer.current);
      if (duaPersistTimer.current !== null) window.clearTimeout(duaPersistTimer.current);
      flushTimer.current = null; duaPersistTimer.current = null;
      void qc.cancelQueries({ queryKey: feedKey });
      void qc.cancelQueries({ queryKey: prayerPrefix });
      qc.removeQueries({ queryKey: feedKey });
      qc.removeQueries({ queryKey: prayerPrefix });
    };
    const unsubscribe = authBoot.subscribe(() => { if (!actorScope.isCurrent()) invalidate(); });
    return () => { unsubscribe(); invalidate(); };
  }, [actorScope, qc, feedKey, prayerPrefix]);

  const lapsed = useIsAuthLapsed();
  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: feedKey,
    enabled: scopeReady && actorScope.isCurrent(),
    // The prayer "day" follows the user's own timezone (Istanbul at 23:00
    // must not see Kuala Lumpur's date for their feed and streak).
    queryFn: withAuthFallback<any>(async () => {
      const feed = await feedFn({
        data: { timezone: Intl.DateTimeFormat().resolvedOptions().timeZone },
      } as any);
      if (!feed || !Array.isArray(feed.prayers) || !Array.isArray(feed.weekly) ||
          !Array.isArray(feed.bookmarks) || !Array.isArray(feed.cards) || !Array.isArray(feed.duas)) {
        throw new Error("Deen feed unavailable: invalid response");
      }
      return feed;
    }),
    retry: 1,
    throwOnError: false,
    meta: { errorHandledLocally: true },
  });

  const settings = data?.settings as DeenSettings | undefined;
  useDailyReminders(settings, actor, actorScope.isCurrent);

  // Keep the shared haptic util in sync with the user's preference.
  useEffect(() => {
    setHapticEnabled(settings?.haptic_enabled ?? true);
  }, [settings?.haptic_enabled]);

  const toggle = useMutation({
    mutationFn: (input: { prayer: string; done: boolean }) =>
      toggleFn({
        data: {
          ...input,
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        },
      } as any),
    onMutate: async (input) => {
      actorScope.assertCurrent();
      await qc.cancelQueries({ queryKey: feedKey });
      actorScope.assertCurrent();
      const prev = qc.getQueryData<any>(feedKey);
      if (prev) {
        qc.setQueryData(feedKey, {
          ...prev,
          prayers: prev.prayers.map((p: any) =>
            p.key === input.prayer ? { ...p, done: input.done } : p,
          ),
        });
      }
      return { prev };
    },
    onError: (e, _i, ctx) => {
      if (!actorScope.isCurrent()) return;
      if (ctx?.prev) qc.setQueryData(feedKey, ctx.prev);
      const f = getFriendlyDataError(e);
      console.error("[deen.togglePrayer]", { code: f.code, raw: f.rawMessage });
       toast.error(t("deen.toast.savePrayerFailed"), { description: f.userMessage });
    },
    onSettled: () => actorScope.isCurrent() ? qc.invalidateQueries({ queryKey: feedKey }) : undefined,
  });

  const bookmarkMut = useMutation({
    mutationFn: (input: { duaId: string; bookmarked: boolean }) =>
      bookmarkFn({ data: input } as any),
    onMutate: async (input) => {
      actorScope.assertCurrent();
      await qc.cancelQueries({ queryKey: feedKey });
      actorScope.assertCurrent();
      const prev = qc.getQueryData<any>(feedKey);
      if (prev) {
        const set = new Set<string>(prev.bookmarks ?? []);
        if (input.bookmarked) set.add(input.duaId);
        else set.delete(input.duaId);
        qc.setQueryData(feedKey, { ...prev, bookmarks: Array.from(set) });
      }
      return { prev };
    },
    onError: (e, _i, ctx) => {
      if (!actorScope.isCurrent()) return;
      if (ctx?.prev) qc.setQueryData(feedKey, ctx.prev);
      const f = getFriendlyDataError(e);
      console.error("[deen.toggleDuaBookmark]", { code: f.code, raw: f.rawMessage });
       toast.error(t("deen.toast.bookmarkFailed"), { description: f.userMessage });
    },
    onSettled: () => actorScope.isCurrent() ? qc.invalidateQueries({ queryKey: feedKey }) : undefined,
  });

  // Dhikr — server-persisted with debounced flush + optimistic UI.
  const settingsMut = useMutation({
    scope: { id: "deen-settings:" + actor + ":" + actorRevision },
    mutationFn: (patch: Partial<DeenSettings>) => settingsFn({ data: patch } as any),
    onSuccess: (saved, patch) => {
      if (!actorScope.isCurrent() || !saved) return;
      if (typeof patch.last_dua_category === "string" && typeof patch.last_dua_index === "number" && saved.last_dua_category === patch.last_dua_category && saved.last_dua_index === patch.last_dua_index) {
        acknowledgeDuaResume(actor, patch.last_dua_category, patch.last_dua_index);
      }
      qc.setQueryData<any>(feedKey, (previous: any) =>
        previous ? { ...previous, settings: saved } : previous,
      );
    },
    onError: (e) => {
      if (!actorScope.isCurrent()) return;
      const f = getFriendlyDataError(e);
      console.error("[deen.updateSettings]", { code: f.code, raw: f.rawMessage });
      toast.error(t("deen.toast.settingsFailed"), { description: f.userMessage });
    },
  });
  // Local dhikr counter for instant feedback, flushed to server.
  const [dhikrLocal, setDhikrLocal] = useState<number | null>(null);
  useEffect(() => {
    if (settings && dhikrLocal === null) setDhikrLocal(settings.dhikr_count);
  }, [settings, dhikrLocal]);
  const scheduleFlush = (next: number) => {
    if (flushTimer.current) window.clearTimeout(flushTimer.current);
    if (!actorScope.isCurrent()) return;
    const ticket = actorScope.capture();
    flushTimer.current = window.setTimeout(() => {
      flushTimer.current = null;
      if (actorScope.isCurrent(ticket)) settingsMut.mutate({ dhikr_count: next });
    }, 600);
  };
  const dhikr = dhikrLocal ?? settings?.dhikr_count ?? 0;
  const dhikrTarget = settings?.dhikr_target ?? 33;
  const [qiblaFull, setQiblaFull] = useState(false);

  const completed = data?.prayers.filter((p: any) => p.done).length ?? 0;
  const streak = data?.streak ?? 0;
  const cards = (
    data?.cards && data.cards.length > 0 ? data.cards : APPROVED_FALLBACK_QURAN_CARDS
  ) as Card[];
  const duas = (data?.duas ?? []) as Dua[];
  const bookmarks = new Set<string>(data?.bookmarks ?? []);

  // Canonical prayer service — same entry point as PremiumSessionMap /
  // PrayerContextPanel / RSVP. Do NOT reintroduce a Deen-only prayer
  // resolver; the authority/method decision lives inside the composer.
  const { coords, request: requestLocation, clear: clearLocation } = usePrayerLocation(actor, actorScope.isCurrent);
   const PRAYER_MAX_RETRIES = 1;
  const prayerRetryDelay = (attempt: number) => Math.min(8_000, 500 * 2 ** attempt);
  // DEF-07: the schedule anchor is the browser-LOCAL calendar date, not the
  // UTC date. At 00:05 MYT the UTC slice is still yesterday, which fetched
  // yesterday's timetable and keyed the cache on it for the whole morning.
  const localDateKey = browserLocalDateKey();
  const prayerQuery = useQuery({
    queryKey: coords
      ? [...prayerPrefix, ...buildCanonicalPrayerCacheKey({ lat: coords.lat, lng: coords.lng, at: localDateKey })]
      : [...prayerPrefix, "no-location"],
    queryFn: ({ signal }) =>
      actorScope.call(() => getCanonicalPrayerTimes({ lat: coords!.lat, lng: coords!.lng, at: localDateKey, signal })),
    enabled: !!coords && scopeReady && actorScope.isCurrent(),
    staleTime: 30 * 60 * 1000,
    retry: PRAYER_MAX_RETRIES,
    retryDelay: prayerRetryDelay,
    throwOnError: false,
    meta: { errorHandledLocally: true },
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
  const [duaSession, setDuaSession] = useState(0);
  const [duaInitialCategory, setDuaInitialCategory] = useState<DuaCategoryKey>("all");
  const [duaInitialIndex, setDuaInitialIndex] = useState(0);
  const [duaInitialId, setDuaInitialId] = useState<string | undefined>();
  const resumeRef = useRef<DuaResume | null>(null);
  const featuredDua = duas[0];
  const openDuas = (category: DuaCategoryKey, duaId?: string) => {
    if (!actorScope.isCurrent()) return;
    const resume = resumeRef.current ?? readDuaResume(actor, settings?.last_dua_category, settings?.last_dua_index);
    const preferredId = duaId ?? (category === resume.category ? resume.id ?? undefined : undefined);
    setDuaInitialCategory(category);
    // A known ID wins; if it was removed, start at a safe first item. Only older
    // index-only preferences use the positional fallback.
    setDuaInitialIndex(preferredId ? 0 : category === resume.category ? resume.index : 0);
    setDuaInitialId(preferredId);
    setDuaSession(previous => previous + 1);
    setDuaOpen(true);
  };
  const persistDuaPosition = (category: DuaCategoryKey, index: number, id: string | null) => {
    if (!actorScope.isCurrent()) return;
    resumeRef.current = { category, index, id };
    writePendingDuaResume(actor, resumeRef.current, settings?.last_dua_category, settings?.last_dua_index);
    if (duaPersistTimer.current !== null) window.clearTimeout(duaPersistTimer.current);
    const ticket = actorScope.capture();
    duaPersistTimer.current = window.setTimeout(() => {
      duaPersistTimer.current = null;
      if (actorScope.isCurrent(ticket)) settingsMut.mutate({ last_dua_category: category, last_dua_index: index });
    }, 500);
  };
  const [settingsOpen, setSettingsOpen] = useState(false);

  const weekly = data?.weekly ?? [];
  const weekMax = useMemo(() => Math.max(5, ...weekly.map((w: any) => w.count)), [weekly]);
  const fallbackHeading = <h1 className="sr-only">{t("deen.title")}</h1>;

  if (isLoading) return <>{fallbackHeading}<DeenSkeleton /></>;
  if (lapsed && !data) return <>{fallbackHeading}<AuthLapseEmpty /></>;

  if (isError) {
    return (
      <>
        {fallbackHeading}
        <EmptyState
          icon={AlertTriangle}
          title={t("deen.error.loadTitle")}
          description={(error as Error)?.message ?? t("deen.error.loadDescription")}
          action={
            <button
              onClick={() => refetch()}
              className="rounded-full bg-gradient-emerald px-5 py-2 text-[11px] font-bold uppercase tracking-[0.22em] text-primary-foreground shadow-emerald-soft"
            >
              {t("deen.action.retry")}
            </button>
          }
        />
      </>
    );
  }

  return (
    <div className="pb-10">
      <section className="relative px-5 pt-6">
        <GoldDrift />
        <div className="relative flex items-start justify-between gap-3">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-gold">
               {t("tabs.deen.bismillah")}
            </p>
             <h1 className="mt-1 font-display text-3xl font-bold text-pearl">{t("deen.title")}</h1>
            <p className="mt-1 text-sm text-mist">
              {t("deen.subtitle")}
            </p>
            <span aria-hidden className="mt-3 block h-px w-14 rounded-full bg-gradient-gold" />
          </div>
          <div className="relative flex items-center gap-2">
            <motion.button
              whileTap={{ scale: 0.94 }}
              transition={{ type: "spring", stiffness: 380, damping: 28 }}
              onClick={() => setSettingsOpen(true)}
              className="grid h-9 w-9 place-items-center rounded-2xl border border-border bg-card/70 text-mist backdrop-blur-xl transition-colors hover:text-pearl hover:border-[var(--hairline-strong)]"
               aria-label={t("deen.settings")}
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
               {t("deen.barakah")}
            </motion.button>
          </div>
        </div>
      </section>

      <section className="mx-5 mt-5 overflow-hidden rounded-[var(--radius-card)] border border-gold/30 bg-gradient-onyx p-5 shadow-depth-2">
        <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-gold">
           {t("deen.eyebrow")}
        </p>
        <p className="mt-2 font-display text-lg font-bold text-pearl">
          {t("tabs.deen.values")}
        </p>
        <p className="mt-2 text-[12px] leading-relaxed text-mist">
           {t("deen.promise.before")} <span className="text-pearl">{t("deen.promise.freeForever")}</span>{t("deen.promise.after")}
        </p>
        <div className="mt-3 rounded-2xl border border-gold/20 bg-onyx/40 p-3">
          <p className="text-[11px] leading-relaxed text-mist">
             <span className="text-gold">{t("deen.ikhlas.note")}</span> {t("deen.ikhlas.body")}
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
             {t("deen.barakahMode")}
          </p>
          <p className="relative mt-2 font-display text-base font-bold text-pearl">
             {t("deen.barakahPrompt")}
          </p>
          <motion.button
            whileTap={{ scale: 0.96 }}
            transition={{ type: "spring", stiffness: 380, damping: 28 }}
            onClick={() => setBarakah(true)}
            className="relative mt-4 inline-flex rounded-full bg-gradient-gold px-5 py-2 text-[11px] font-bold uppercase tracking-[0.22em] text-onyx glow-gold-md premium-shine"
          >
             {t("deen.turnOnBarakah")}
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
                 {t("deen.location.savedLabel")} ·{" "}
                <button
                  type="button"
                  onClick={() => {
                    clearLocation();
                    (requestLocation as any)({ notify: true });
                  }}
                  className="underline underline-offset-2 hover:text-pearl"
                >
                   {t("deen.action.change")}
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
                   toast.info(t("deen.prayer.retryOfficial"));
                  void refetchPrayer().then((r) => {
                     if (!(r.data as any)?.estimated) toast.success(t("deen.prayer.officialRestored"));
                    else
                       toast.error(t("deen.prayer.officialUnavailable"));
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
                 {prayerFetching ? t("deen.action.retrying") : t("deen.prayer.tryOfficial")}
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
            transition={{ duration: 0.4, delay: 0.05 }}
            className="mt-5"
          >
            <div className="mb-2 flex justify-end px-5">
              <button
                type="button"
                onClick={() => setQiblaFull(true)}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-gold/40 bg-gold/15 px-4 text-[10px] font-bold uppercase tracking-[0.22em] text-gold-ink shadow-xs transition hover:border-gold/70 active:scale-95"
              >
                <Maximize2 className="h-3.5 w-3.5" aria-hidden />
                {t("tabs.deen.fullScreen")}
              </button>
            </div>
            <QiblaCompass
              coords={coords}
              onRequestLocation={() => requestLocation({ notify: true } as any)}
            />
            <QiblaFullScreen
              open={qiblaFull}
              onClose={() => setQiblaFull(false)}
              coords={coords}
              onRequestLocation={() => requestLocation({ notify: true } as any)}
            />
          </motion.section>

          <motion.section
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.08 }}
            data-testid="deen-spiritual-streak-card"
            className="mx-5 mt-5 rounded-3xl border border-gold/25 bg-card p-4 shadow-gold-soft"
          >
            <div className="flex items-center gap-3">
              <div className="grid h-12 w-12 place-items-center rounded-2xl bg-gradient-gold">
                <Flame className="h-5 w-5 text-onyx" />
              </div>
              <div className="flex-1">
                <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-gold-ink">
                   {t("deen.streak.title")}
                </p>
                <p className="font-display text-lg font-bold text-pearl">
                   {t("deen.streak.days", { count: streak })} · {t("deen.streak.allPrayers")}
                </p>
              </div>
            </div>

            {/* R157: 5-segment daily prayer pillars with visible ghost tracks even at 0/5 */}
            <div className="mt-4 grid grid-cols-7 gap-2">
              {weekly.map((w: any) => {
                const count = Math.max(0, Math.min(5, Number(w.count ?? 0)));
                const full = count === 5;
                const label = new Date(w.date + "T00:00:00").toLocaleDateString(undefined, {
                  weekday: "narrow",
                });
                return (
                  <div key={w.date} className="flex flex-col items-center gap-1.5" title={`${count}/5 prayers logged`}>
                    <div className="flex w-full flex-col-reverse gap-1 rounded-xl border border-border/50 bg-obsidian/45 p-1">
                      {[1, 2, 3, 4, 5].map((seg) => (
                        <span
                          key={seg}
                          className={cn(
                            "h-2 w-full rounded-sm transition-colors",
                            seg <= count
                              ? full
                                ? "bg-gold"
                                : "bg-emerald-glow"
                              : "bg-border/35",
                          )}
                        />
                      ))}
                    </div>
                    <span className="font-mono text-[9px] font-semibold uppercase tracking-widest text-mist">
                      {label}
                    </span>
                  </div>
                );
              })}
            </div>
            <p className="mt-3 text-[11px] text-mist">
              {streak > 0
                ? "Steady rhythm — keep your 5 daily prayers logged before midnight."
                : "Log your first prayer above to light up today's pillar and start Day 1."}
            </p>
          </motion.section>

          {/* Quran cards */}
          {cards.length === 0 ? (
            <div className="mx-5 mt-4">
              <EmptyState
                icon={BookOpen}
                 title={t("deen.quran.emptyTitle")}
                 description={t("deen.quran.emptyDescription")}
              />
            </div>
          ) : (
            activeCard && (
              <motion.section
                key={activeCard.id}
                initial={{ opacity: 0, x: 16 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.4 }}
                data-testid="deen-quran-reflection-card"
                className="ilwir-emerald-crystal relative mx-5 mt-4 overflow-hidden rounded-3xl border p-5"
              >
                <div
                  aria-hidden
                  className="pointer-events-none absolute -bottom-16 -left-12 h-40 w-40 rounded-full bg-emerald-glow/15 blur-3xl"
                />
                <div className="flex items-center justify-between">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-emerald-ink">
                     {t("deen.quran.reflection")} {activeCard.theme ? `· ${activeCard.theme}` : ""}
                  </p>
                  <div className="flex gap-1">
                    <button
                      onClick={() => setCardIdx((i) => (i - 1 + cards.length) % cards.length)}
                      className="grid h-7 w-7 place-items-center rounded-full border border-pearl/20 text-pearl/80"
                       aria-label={t("deen.quran.previous")}
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => setCardIdx((i) => (i + 1) % cards.length)}
                      className="grid h-7 w-7 place-items-center rounded-full border border-pearl/20 text-pearl/80"
                       aria-label={t("deen.quran.next")}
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
                   {t("deen.dhikr.counter")}
                </p>
                <p className="mt-1 font-display text-base font-bold text-pearl">
                  {t("tabs.deen.tasbih")}
                </p>
              </div>
              <button
                onClick={() => {
                  haptic(8);
                  setDhikrLocal(0);
                  scheduleFlush(0);
                }}
                className="grid h-9 w-9 place-items-center rounded-full border border-border bg-onyx text-mist"
                 aria-label={t("deen.dhikr.reset")}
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
               aria-label={t("deen.dhikr.tapToCount")}
            >
              <p className="font-display text-5xl font-bold text-primary-foreground">{dhikr}</p>
              <p className="mt-1 text-[10px] font-bold uppercase tracking-[0.3em] text-primary-foreground/80">
                 {t("deen.dhikr.tapTarget", { target: dhikrTarget })}
              </p>
            </button>
            <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-onyx">
              <div
                className="h-full bg-gradient-to-r from-emerald-core to-emerald-glow transition-all"
                style={{ width: `${Math.min(100, (dhikr / dhikrTarget) * 100)}%` }}
              />
            </div>
            <div className="mt-3 flex items-center justify-between gap-2 text-[11px] text-mist">
               <span>{t("deen.dhikr.target")}</span>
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

          {/* DEEN-09 — Morning & Evening Adhkar folded inside Barakah Mode */}
          <div className="mx-5 mt-5">
            <AdhkarSection actorId={actor} localDateKey={localDateKey} />
          </div>

          {/* Weekly Momentum — relocated from Profile when Barakah is ON */}
          <AiPlanCard whyDeen={null} profile={null} />
        </>
      )}

      {/* DEEN-05 — Recharts Consistency Stats (7d / 30d local-TZ private log) */}
      <div className="mx-5 mt-5">
        <DeenConsistencyStats
          streak={streak}
          weekly={data?.weekly ?? []}
          monthly={(data as any)?.monthly}
        />
      </div>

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
                 {t("deen.dua.ofTheDay")} · {featuredDua.title}
              </span>
            </div>
            <button
              onClick={() => openDuas("all", featuredDua.id)}
              className="text-[10px] font-bold uppercase tracking-[0.22em] text-mist hover:text-emerald-glow"
            >
               {t("deen.action.open")} →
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
             {t("deen.dua.openSportsDuas")}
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
           <p className="mt-3 font-display text-sm font-bold text-pearl">{t("deen.dua.sportsDuas")}</p>
           <p className="text-[11px] text-mist">{t("deen.dua.available", { count: duas.length })}</p>
        </button>
        <button
          onClick={() => openDuas("saved")}
          className="rounded-2xl border border-border bg-card p-4 text-left shadow-elegant transition hover:-translate-y-0.5 hover:border-emerald-core/40"
        >
          <BookmarkCheck className="h-5 w-5 text-emerald-glow" />
           <p className="mt-3 font-display text-sm font-bold text-pearl">{t("deen.dua.bookmarked")}</p>
           <p className="text-[11px] text-mist">{t("deen.dua.count", { count: bookmarks.size })}</p>
        </button>
        <button
          onClick={() => setBarakah(true)}
          className="rounded-2xl border border-border bg-card p-4 text-left shadow-elegant transition hover:-translate-y-0.5"
        >
          <Heart className="h-5 w-5 text-emerald-glow" />
           <p className="mt-3 font-display text-sm font-bold text-pearl">{t("deen.dhikr.counter")}</p>
           <p className="text-[11px] text-mist">{t("deen.dhikr.today", { count: dhikr })}</p>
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
           <p className="mt-3 font-display text-sm font-bold text-pearl">{t("deen.reminders.title")}</p>
          <p className="text-[11px] text-mist">
             {settings?.reminders_enabled ? t("deen.reminders.on") : t("deen.reminders.off")}
          </p>
        </button>
      </motion.section>

      {/* Dua bottom sheet */}
      <DuaSheet
        key={duaSession}
        open={duaOpen}
        onClose={() => setDuaOpen(false)}
        duas={duas}
        bookmarks={bookmarks}
        initialCategory={duaInitialCategory}
        initialIndex={duaInitialIndex}
        initialDuaId={duaInitialId}
        swipeSensitivity={(settings?.dua_swipe_sensitivity as SwipeSensitivity) ?? "medium"}
        onToggleBookmark={(id, next) => bookmarkMut.mutate({ duaId: id, bookmarked: next })}
        onPositionChange={persistDuaPosition}
      />

      {/* Settings modal */}
      {settingsOpen && settings && (
        <SettingsModal
          settings={settings}
          onClose={() => setSettingsOpen(false)}
          onSave={(patch) => { if (actorScope.isCurrent()) settingsMut.mutate(patch); }}
          isCurrent={actorScope.isCurrent}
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
  isCurrent,
}: {
  settings: DeenSettings;
  isCurrent: () => boolean;
  onClose: () => void;
  onSave: (patch: Partial<DeenSettings>) => void;
}) {
  const { t } = useI18n();
  const [enabled, setEnabled] = useState(settings.reminders_enabled);
  const [prayer, setPrayer] = useState(settings.prayer_reminder_time);
  const [dhikr, setDhikr] = useState(settings.dhikr_reminder_time);
  const [dua, setDua] = useState(settings.dua_reminder_time);
  const [prayerOn, setPrayerOn] = useState(settings.prayer_reminder_enabled);
  const [dhikrOn, setDhikrOn] = useState(settings.dhikr_reminder_enabled);
  const [duaOn, setDuaOn] = useState(settings.dua_reminder_enabled);
  const [target, setTarget] = useState(settings.dhikr_target);
  const [hapticOn, setHapticOn] = useState(settings.haptic_enabled);
  const [closingAlertMin, setClosingAlertMin] = useState<number>(
    Number((settings as { prayer_closing_alert_minutes?: number }).prayer_closing_alert_minutes ?? 15),
  );
  const [sensitivity, setSensitivity] = useState<SwipeSensitivity>(
    (settings.dua_swipe_sensitivity as SwipeSensitivity) ?? "medium",
  );
  const [permission, setPermission] = useState<NotificationPermission | "unsupported">(() =>
    typeof window !== "undefined" && "Notification" in window
      ? Notification.permission
      : "unsupported",
  );
  const [testStatus, setTestStatus] = useState<string | null>(null);
  const [testingPush, setTestingPush] = useState(false);
  const sendTestPushFn = useServerFn(sendTestPushToSelf);

  const requestPerm = async () => {
    if (!isCurrent()) return;
    if (typeof window === "undefined" || !("Notification" in window)) return;
    const p = await Notification.requestPermission();
    if (isCurrent()) setPermission(p);
    if (p === "granted") {
      try {
        const fcm = await import("@/lib/fcm");
        await fcm.bootFcmAfterAuth();
      } catch {
        /* best effort */
      }
    }
  };

  const testReminders = async () => {
    if (!isCurrent() || testingPush) return;
    if (permission !== "granted") {
      setTestStatus(t("deen.settings.allowNotificationsFirst"));
      return;
    }
    setTestingPush(true);
    setTestStatus("Sending real out-of-app FCM push…");
    try {
      const res = await sendTestPushFn();
      if (!isCurrent()) return;
      if (res.ok && res.pushed > 0) {
        setTestStatus(`Delivered real FCM push to ${res.pushed} device${res.pushed === 1 ? "" : "s"} (works even with app closed).`);
      } else if (res.reason === "no_devices_registered") {
        setTestStatus("Browser allowed, but no FCM device token registered yet. Tap Enable Out-of-App Push or visit Settings → Notifications.");
      } else {
        setTestStatus(`Server push unavailable (${res.reason ?? "check FCM config"}). Firing local preview instead.`);
        try {
          new Notification("ILWIR · Deen Reminder", { body: t("deen.reminder.testPrayers") });
        } catch {}
      }
    } catch {
      if (isCurrent()) setTestStatus("Could not reach push server. Check your connection and try again.");
    } finally {
      if (isCurrent()) setTestingPush(false);
    }
  };

  const save = () => {
    if (!isCurrent()) return;
    onSave({
      reminders_enabled: enabled,
      prayer_reminder_time: prayer,
      dhikr_reminder_time: dhikr,
      dua_reminder_time: dua,
      prayer_reminder_enabled: prayerOn,
      dhikr_reminder_enabled: dhikrOn,
      dua_reminder_enabled: duaOn,
      prayer_closing_alert_minutes: closingAlertMin,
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
           {t("deen.settings.deenReminders")}
        </>
      }
       title={t("deen.settings.customizeDay")}
      className="max-h-[90vh] overflow-y-auto"
    >
      <label className="mt-5 flex items-center justify-between rounded-2xl border border-border bg-card px-4 py-3">
         <span className="text-sm text-pearl">{t("deen.settings.enableReminders")}</span>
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
             {t("deen.settings.browserNotificationsOff")}
          </p>
          <button
            onClick={requestPerm}
            className="mt-2 w-full rounded-full bg-gradient-gold px-4 py-2 text-[11px] font-bold uppercase tracking-[0.22em] text-onyx"
          >
             {t("deen.settings.allowNotifications")}
          </button>
        </div>
      )}
      {permission === "denied" && (
        <div className="mt-3 rounded-2xl border border-destructive/40 bg-destructive/10 p-3">
           <p className="text-[11px] font-semibold text-destructive">{t("deen.settings.notificationsBlocked")}</p>
          <p className="mt-1 text-[11px] text-mist">
             {t("deen.settings.notificationsBlockedDescription")}
          </p>
        </div>
      )}
      {permission === "unsupported" && (
        <p className="mt-3 text-[11px] text-mist">
           {t("deen.settings.notificationsUnsupported")}
        </p>
      )}

      <div className="mt-5 grid grid-cols-1 gap-3">
        <ReminderRow
           label={t("deen.reminder.prayerTracker")}
          time={prayer}
          onTime={setPrayer}
          on={prayerOn}
          onToggle={setPrayerOn}
          disabled={!enabled}
        />
        <ReminderRow
           label={t("deen.reminder.dhikrPrompt")}
          time={dhikr}
          onTime={setDhikr}
          on={dhikrOn}
          onToggle={setDhikrOn}
          disabled={!enabled}
        />
        <ReminderRow
           label={t("deen.reminder.sportsDua")}
          time={dua}
          onTime={setDua}
          on={duaOn}
          onToggle={setDuaOn}
          disabled={!enabled}
        />
      </div>

      <div className="mt-5 rounded-2xl border border-gold/30 bg-gold/5 p-4">
        <p className="text-[10px] font-bold uppercase tracking-[0.25em] text-gold-ink">
          Prayer Closing-Soon Alert (Closed-App Push)
        </p>
        <p className="mt-1 text-[11px] text-mist">
          Get a lock-screen reminder before a prayer window (or Syuruk) closes.
        </p>
        <div className="mt-2.5 grid grid-cols-5 gap-1.5" role="radiogroup" aria-label="Prayer closing alert lead time">
          {[0, 10, 15, 20, 30].map((mins) => {
            const active = closingAlertMin === mins;
            return (
              <button
                key={mins}
                type="button"
                role="radio"
                aria-checked={active}
                data-testid={`deen-closing-alert-${mins}`}
                onClick={() => {
                  setClosingAlertMin(mins);
                  haptic(8);
                }}
                className={cn(
                  "min-h-[38px] rounded-xl border px-2 py-1.5 text-[10px] font-bold uppercase tracking-wider transition",
                  active
                    ? "border-gold/60 bg-gold/20 text-gold-ink"
                    : "border-border bg-onyx text-mist hover:text-pearl",
                )}
              >
                {mins === 0 ? "Off" : `${mins}m`}
              </button>
            );
          })}
        </div>
      </div>

      <button
        onClick={testReminders}
        disabled={!enabled || testingPush}
        data-testid="deen-test-push-btn"
        className="mt-4 min-h-[44px] w-full rounded-full border border-emerald-core/40 bg-emerald-core/10 px-4 py-2 text-[11px] font-bold uppercase tracking-[0.22em] text-emerald-glow disabled:opacity-50"
      >
         {testingPush ? "Sending FCM Test…" : t("deen.settings.testReminders")}
      </button>
      {testStatus && <p className="mt-2 text-center text-[11px] text-mist">{testStatus}</p>}

      <div className="mt-5 rounded-2xl border border-border bg-card p-4">
         <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-mist">{t("deen.dhikr.targetLabel")}</p>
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
           <span className="block text-sm text-pearl">{t("deen.settings.hapticFeedback")}</span>
          <span className="block text-[11px] text-mist">
             {t("deen.settings.hapticDescription")}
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
           aria-label={t("deen.settings.toggleHaptic")}
        />
      </label>

      <div className="mt-4 rounded-2xl border border-border bg-card p-4">
        <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-mist">
          {t("deen.settings.duaSensitivity")}
        </p>
        <p className="mt-1 text-[11px] text-mist">
          {t("deen.settings.duaSensitivityDescription")}
        </p>
        <div
          className="mt-3 grid grid-cols-3 gap-2"
          role="radiogroup"
           aria-label={t("deen.settings.duaSensitivity")}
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

      <div className="h-4" aria-hidden />
      <div
        data-testid="deen-save-reminders-footer"
        className="sticky bottom-0 z-10 -mx-6 mt-4 border-t border-border/80 bg-card/95 px-6 pt-3 pb-[max(env(safe-area-inset-bottom),16px)] backdrop-blur-md"
      >
        <PremiumButton
          variant="primary"
          size="lg"
          onClick={save}
          className="w-full uppercase tracking-[0.22em]"
        >
          {t("deen.settings.saveReminders")}
        </PremiumButton>
      </div>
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
  const { t } = useI18n();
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
             {on ? t("deen.reminders.onShort") : t("deen.reminders.off")}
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
         <span className="text-[10px] uppercase tracking-[0.22em] text-mist">{t("deen.settings.time")}</span>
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
  const { t } = useI18n();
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
    ...(estimated ? [t("deen.debug.estimated")] : []),
  ];
  const onCopy = async () => {
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
       toast.success(t("deen.debug.copied"));
    } catch {
      toast.error(t("deen.debug.copyFailed"));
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
      toast.error(t("deen.debug.downloadFailed"));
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
          {t("deen.debug.title")}{fetching ? ` · ${t("deen.debug.refreshing")}` : ""}
        </div>
        <div className="flex gap-1">
          <button
            type="button"
            onClick={onCopy}
            className="rounded border border-mist/30 px-2 py-0.5 text-[9px] uppercase tracking-wider text-mist hover:border-gold hover:text-gold"
          >
            {t("deen.debug.copy")}
          </button>
          <button
            type="button"
            onClick={onDownload}
            className="rounded border border-mist/30 px-2 py-0.5 text-[9px] uppercase tracking-wider text-mist hover:border-gold hover:text-gold"
          >
            {t("deen.debug.downloadJson")}
          </button>
        </div>
      </div>
      {fallbackReason && (
        <div className="mt-1 flex items-start gap-1.5 rounded border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-[10px] text-amber-200">
          <AlertTriangle aria-hidden className="mt-px h-3 w-3 shrink-0" />
          <span>
            {t("deen.debug.fallback")}: {fallbackReason}
          </span>
        </div>
      )}
      {estimated && (
        <div className="mt-1 flex items-start gap-1.5 rounded border border-sky-500/30 bg-sky-500/10 px-2 py-1 text-[10px] text-sky-200">
          <Info aria-hidden className="mt-px h-3 w-3 shrink-0" />
          <span>{t("deen.debug.estimated")}</span>
        </div>
      )}
      {lines.map((l, i) => (
        <div key={i}>{l}</div>
      ))}
    </div>
  );
}
