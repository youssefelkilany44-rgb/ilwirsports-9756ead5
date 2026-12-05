/**
 * ILWIR ARENA — full-screen iPad/TV timer + scoreboard.
 *
 * Route prefix `sessions_` (underscore) escapes the bottom-nav layout so this
 * is truly edge-to-edge full-screen.
 *
 * Sync model: STATE TRANSITIONS only hit the DB. Local 250ms tick computes
 * remaining time from `started_at_ms` + `accumulated_paused_ms`. Realtime
 * row-change events re-anchor every mirror the instant a transition lands.
 */
import { createFileRoute, Link } from "@tanstack/react-router";
import { useI18n } from "@/lib/i18n";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Maximize2, Minimize2, Volume2, VolumeX, X, Crown, QrCode, RotateCcw, Loader2, Minus, Plus, Wifi, WifiOff, RefreshCw, Trophy, Share2, ListChecks, Info, Megaphone, MicOff, MoreHorizontal, ChevronLeft, Flag, AlertTriangle, Pencil, Bell, Zap, Users } from "lucide-react";
import { TeamSheetDrawer } from "@/components/sessions/TeamSheetDrawer";
import { ArenaLoadError } from "@/components/sessions/ArenaLoadError";
import { ArenaScoreUnavailable } from "@/components/sessions/ArenaScoreUnavailable";
import {
  useArenaAnnouncer,
  announcerScoreWord,
  loadAnnouncerEnabled,
  saveAnnouncerEnabled,
} from "@/hooks/use-arena-announcer";
import { ArenaAuditList } from "@/components/sessions/ArenaAuditList";
import { AdminSurfaceGuide } from "@/components/admin/AdminSurfaceGuide";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import QRCode from "qrcode";
import { supabase } from "@/integrations/supabase/client";
import { safeSubscribe, safeRemoveChannel } from "@/integrations/supabase/safe-channel";
import { haptic, milestoneHaptic } from "@/lib/haptics";
import { useMotionPreference } from "@/hooks/use-motion-preference";
import { AnimatePresence, motion } from "framer-motion";
import { transitions } from "@/lib/motion";
import {
  getArenaState,
  startClock,
  pauseClock,
  resumeClock,
  resetClock,
  adjustScore,
  endGameAndRotate,
  setArenaConfig,
  recordGoal,
  undoLastGoal,
  setGameMvp,
  finalizeSessionArena,
  getArenaMatchRecords,
  editGameRecord,
  reopenGame,
} from "@/lib/session-arena.functions";
import { getArenaSportConfig, type ArenaSportConfig } from "@/lib/arena-sport-config";
import { ArenaPlayMark } from "@/components/sessions/ArenaPlayMark";
import { PlayerAvatar } from "@/components/identity/PlayerAvatar";
import { resolveMembershipTiers, type DisplayTier } from "@/lib/membership-tiers";
import { brandedUrl } from "@/lib/routes";
import { ShareLinkPreviewModal } from "@/components/share/ShareLinkPreviewModal";
import {
  fmt,
  ensureAC,
  fireBuzzer,
  fireFullTimeBuzzer,
  FULL_TIME_BUZZER_DURATION_MS,
  fireCountdownBeep,
  ArenaDigits,
  ArenaCountdown,
  ArenaTeamName,
  ArenaScoreNumber,
  ArenaMotionStyles,
  ArenaMeshBackdrop,
  ArenaMonogram,
  ArenaAccentBar,
  ArenaScoreGlow,
  ArenaTeamEntrance,
  ArenaVsFlourish,
  ArenaShineText,
  ArenaIgnitionWipe,
  ArenaFinalEngraving,
  ArenaPillarQuote,
} from "@/lib/arena-engine";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";

/** Short relative label ("3s ago" / "2m ago" / "1h ago") for offline UX. */
function relativeShort(ms: number, tx: (key: string, vars?: Record<string, string | number>) => string): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return tx("sar.ago.s", { n: s });
  const m = Math.floor(s / 60);
  if (m < 60) return tx("sar.ago.m", { n: m });
  const h = Math.floor(m / 60);
  return tx("sar.ago.h", { n: h });
}

export const Route = createFileRoute("/sessions_/$sessionId/arena")({
  component: ArenaPage,
});

type ArenaState = Awaited<ReturnType<typeof getArenaState>>;

/** Tennis/Padel point display: 0/15/30/40/Ad/Game from raw point taps. */
function renderTennisPoint(mine: number, theirs: number): string {
  const ladder = ["0", "15", "30", "40"];
  if (mine <= 3 && theirs <= 3) return ladder[mine] ?? "40";
  // both at 3+ → deuce/advantage logic
  if (mine === theirs) return "40"; // deuce
  if (mine === theirs + 1) return "Ad";
  if (mine >= theirs + 2) return "Game";
  return "40";
}

/* Web Audio buzzer + AudioContext lazy singleton live in @/lib/arena-engine
   so the standalone /staff/arena reuses the exact same code path. */

const PRESTIGE_KEYS = [
  "sar.prestige.0",
  "sar.prestige.1",
  "sar.prestige.2",
  "sar.prestige.3",
  "sar.prestige.4",
] as const;
function speakPrestige(line: string, soundOn: boolean) {
  if (!soundOn) return;
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  try {
    const u = new SpeechSynthesisUtterance(line);
    u.rate = 0.96;
    u.pitch = 1;
    u.volume = 0.95;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(u);
  } catch {
    /* */
  }
}

/* ────────────────────────────── component ────────────────────────────── */
function ArenaPage() {
  const { t } = useI18n();
  const { sessionId } = Route.useParams();
  const qc = useQueryClient();
  const fnGet = useServerFn(getArenaState);
  const fnStart = useServerFn(startClock);
  const fnPause = useServerFn(pauseClock);
  const fnResume = useServerFn(resumeClock);
  const fnReset = useServerFn(resetClock);
  const fnScore = useServerFn(adjustScore);
  const fnEnd = useServerFn(endGameAndRotate);
  const fnCfg = useServerFn(setArenaConfig);

  const { data, error, isError, isLoading, isFetching, refetch } = useQuery({
    queryKey: ["arena-state", sessionId],
    queryFn: () => fnGet({ data: { session_id: sessionId } }),
    throwOnError: false,
  });

  if (!data || isError) {
    return (
      <div className="grid min-h-dvh place-items-center bg-background text-pearl">
        {isLoading || isFetching ? (
          t("sar.loading")
        ) : (
          <ArenaLoadError error={error} onRetry={() => { void refetch(); }} />
        )}
      </div>
    );
  }

  // Availability gate — hosts can only open Arena from 30 min before start_at
  // through session end. Authorized staff bypass the time gate via has_role.
  // Authorized non-host viewers can see the
  // participant/scorekeeper mirror.
  const d = data as ArenaState & {
    arenaAvailable?: boolean;
    arenaOpensAtMs?: number | null;
    arenaLockReason?: "not_open_yet" | "closed" | null;
    isHost?: boolean;
    isStaff?: boolean;
  };
  if (d.arenaAvailable === false && d.isHost && !d.isStaff) {
    return (
      <ArenaLockedCard
        sessionId={sessionId}
        opensAtMs={d.arenaOpensAtMs ?? null}
        reason={d.arenaLockReason ?? "not_open_yet"}
      />
    );
  }

  if (data.state === null) {
    return (
      <ArenaScoreUnavailable
        sessionId={sessionId}
        canControl={data.canControl}
        isHost={data.isHost}
        onStart={() => fnStart({ data: { session_id: sessionId, clientNowMs: Date.now() } })}
        onStarted={() => qc.invalidateQueries({ queryKey: ["arena-state", sessionId] })}
        onRetry={() => { void refetch(); }}
      />
    );
  }

  return (
    <ArenaInner
      sessionId={sessionId}
      data={data as ArenaState}
      mutators={{ fnStart, fnPause, fnResume, fnReset, fnScore, fnEnd, fnCfg }}
    />
  );
}

/**
 * Friendly guidance card shown when a host opens Arena earlier than 30 min
 * before kickoff. Premium obsidian / emerald / gold, mobile-first,
 * reduced-motion safe (no looping animation).
 */
function ArenaLockedCard({
  sessionId,
  opensAtMs,
  reason,
}: {
  sessionId: string;
  opensAtMs: number | null;
  reason: "not_open_yet" | "closed";
}) {
  const { t } = useI18n();
  const opensAtLabel = opensAtMs
    ? new Date(opensAtMs).toLocaleTimeString(undefined, {
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
      })
    : null;
  const opensAtDayLabel = opensAtMs
    ? new Date(opensAtMs).toLocaleDateString(undefined, {
        weekday: "short",
        month: "short",
        day: "numeric",
      })
    : null;
  const isClosed = reason === "closed";
  const heading = isClosed
    ? t("sar.lock.closedTitle")
    : t("sar.lock.openTitle");
  const body = isClosed
    ? t("sar.lock.closedBody")
    : t("sar.lock.openBody");
  return (
    <div className="grid min-h-dvh place-items-center bg-background px-5 py-10 text-pearl">
      <div className="w-full max-w-md rounded-3xl border border-emerald-glow/40 bg-gradient-to-b from-black/70 via-black/60 to-black/80 p-6 shadow-emerald-soft">
        <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-gold">{t("sar.lock.brand")}</p>
        <h1 className="mt-3 font-display text-2xl font-bold leading-tight text-pearl">{heading}</h1>
        <p className="mt-3 text-sm leading-relaxed text-mist">{body}</p>
        {!isClosed && opensAtLabel && (
          <p className="mt-4 rounded-2xl border border-border/60 bg-black/40 px-4 py-3 text-sm text-pearl">
            <span className="text-mist">{t("sar.lock.comeBack")}</span>
            <span className="font-mono font-bold text-emerald-glow">{opensAtLabel}</span>
            {opensAtDayLabel && <span className="text-mist"> · {opensAtDayLabel}</span>}
            <span className="text-mist">{t("sar.lock.localTime")}</span>
          </p>
        )}
        <Link
          to="/sessions/$sessionId/host"
          params={{ sessionId }}
          className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-full border border-[var(--border-active-emerald)] bg-gradient-emerald px-4 py-2.5 text-xs font-bold uppercase tracking-[0.24em] text-onyx shadow-emerald-soft"
        >
          {t("sar.lock.back")}
        </Link>
      </div>
    </div>
  );
}

function ArenaInner({
  sessionId,
  data,
  mutators,
}: {
  sessionId: string;
  data: ArenaState;
  mutators: {
    fnStart: ReturnType<typeof useServerFn<typeof startClock>>;
    fnPause: ReturnType<typeof useServerFn<typeof pauseClock>>;
    fnResume: ReturnType<typeof useServerFn<typeof resumeClock>>;
    fnReset: ReturnType<typeof useServerFn<typeof resetClock>>;
    fnScore: ReturnType<typeof useServerFn<typeof adjustScore>>;
    fnEnd: ReturnType<typeof useServerFn<typeof endGameAndRotate>>;
    fnCfg: ReturnType<typeof useServerFn<typeof setArenaConfig>>;
  };
}) {
  const { t: tx } = useI18n();
  const qc = useQueryClient();
  const state = (data as any).state;
  const canControl = !!data.canControl;
  const hasProArena = !!data.hasProArena;
  const isGolden = !!data.session?.is_golden;
  // Sport-aware Arena config (one component, three engines).
  const arenaCfg: ArenaSportConfig = useMemo(
    () => (data as any).arenaConfig ?? getArenaSportConfig((data as any).session?.sport ?? null),
    [data],
  );
  const effectiveTheme: "obsidian" | "gold" | "emerald" = isGolden
    ? "gold"
    : (state?.theme ?? "obsidian");

  // Reduced-motion: disables haptics + flash/pulse animations.
  // Clock + controls + buzzer SOUND remain fully functional.
  const { reduced: reducedMotion } = useMotionPreference();
  const safeHaptic = useCallback(
    (p?: number | number[]) => {
      if (reducedMotion) return;
      haptic(p ?? 15);
    },
    [reducedMotion],
  );

  // Local tick.
  const [now, setNow] = useState(() => Date.now());
  const tickRef = useRef<number | null>(null);
  useEffect(() => {
    if (state?.status !== "running") {
      if (tickRef.current) window.clearInterval(tickRef.current);
      tickRef.current = null;
      return;
    }
    tickRef.current = window.setInterval(() => setNow(Date.now()), 250);
    return () => {
      if (tickRef.current) window.clearInterval(tickRef.current);
      tickRef.current = null;
    };
  }, [state?.status]);

  // CLIENT REMAINING-TIME TICK COMPUTATION (state-transition sync, no per-tick writes).
  const remaining = useMemo(() => {
    if (!state) return 0;
    const duration = Number(state.duration_seconds ?? 0);
    if (state.status === "idle") return duration;
    if (state.status === "ended") return 0;
    if (state.status === "paused") {
      // accumulated_paused_ms holds the frozen elapsed.
      return Math.max(0, duration - Math.floor(Number(state.accumulated_paused_ms ?? 0) / 1000));
    }
    // running:
    const startedAt = Number(state.started_at_ms ?? now);
    const elapsedMs = now - startedAt - Number(state.accumulated_paused_ms ?? 0);
    return Math.max(0, duration - Math.floor(elapsedMs / 1000));
  }, [state, now]);

  // Buzzer at 0:00 (fires once per zero-crossing). Per-device mute + volume.
  const [soundOn, setSoundOn] = useState(() => {
    if (typeof window === "undefined") return true;
    return window.localStorage.getItem("arena:soundOn") !== "0";
  });
  const [volume, setVolume] = useState(() => {
    if (typeof window === "undefined") return 0.6;
    const v = Number(window.localStorage.getItem("arena:volume"));
    return Number.isFinite(v) && v >= 0 && v <= 1 ? v : 0.6;
  });
  useEffect(() => {
    try {
      window.localStorage.setItem("arena:soundOn", soundOn ? "1" : "0");
    } catch {
      /* */
    }
  }, [soundOn]);
  useEffect(() => {
    try {
      window.localStorage.setItem("arena:volume", String(volume));
    } catch {
      /* */
    }
  }, [volume]);

  // ── ILWIR Announcer voice (Web Speech API, local voices only) ───────────
  // Presentation-only enhancement. Silent if the toggle is off, if the buzzer
  // is muted, or if the OS has no local voice. Never blocks the arena.
  const [announcerOn, setAnnouncerOn] = useState<boolean>(() => loadAnnouncerEnabled());
  useEffect(() => {
    saveAnnouncerEnabled(announcerOn);
  }, [announcerOn]);
  const announcer = useArenaAnnouncer({ enabled: announcerOn, muted: !soundOn });
  const sportName = (data as any).session?.sport ?? null;
  const sessionTitle: string | null = (data as any).session?.title ?? null;
  // Welcome beat — fires once per mount when announcer is on & a voice loaded.
  const welcomedRef = useRef(false);
  useEffect(() => {
    if (!announcer.ready || !announcerOn || !soundOn) return;
    if (welcomedRef.current) return;
    welcomedRef.current = true;
    const welcome = sessionTitle
      ? tx("sar.speech.welcomeTitled", { title: sessionTitle })
      : tx("sar.speech.welcomeArena");
    announcer.speak(welcome, {
      priority: "low",
      dedupeKey: "welcome",
    });
  }, [announcer, announcerOn, soundOn, sessionTitle, tx]);

  const lastBuzzedGame = useRef<number | null>(null);
  const [prestigeLine, setPrestigeLine] = useState<string | null>(null);
  useEffect(() => {
    if (!state || state.status !== "running") return;
    if (remaining === 0 && lastBuzzedGame.current !== state.game_number) {
      lastBuzzedGame.current = state.game_number;
      // Three long, separated full-time signals; never rely on maximum hardware SPL.
      if (soundOn) {
        try {
          fireFullTimeBuzzer((state.buzzer as any) ?? "siren", volume);
        } catch {
          /* */
        }
      }
      setFlashUntil(Date.now() + FULL_TIME_BUZZER_DURATION_MS + 600);
      const line = tx(PRESTIGE_KEYS[Math.floor(Math.random() * PRESTIGE_KEYS.length)]);
      setPrestigeLine(line);
      speakPrestige(line, soundOn);
      // Auto-clear the prestige caption after ~7s.
      window.setTimeout(() => setPrestigeLine(null), 7000);
    }
  }, [remaining, state, soundOn, volume, tx]);

  // ── TARGET / SET engine: auto-buzz when a side hits the target (with win-by).
  // Replaces the clock-hits-zero trigger for non-clock sports.
  const lastTargetBuzzGame = useRef<number | null>(null);
  useEffect(() => {
    if (arenaCfg.engine !== "target_set") return;
    if (!state || !arenaCfg.targetScore) return;
    const L = Number(state.left_score ?? 0);
    const R = Number(state.right_score ?? 0);
    const winBy = arenaCfg.winBy ?? 1;
    const target = arenaCfg.targetScore;
    const reached = (L >= target && L - R >= winBy) || (R >= target && R - L >= winBy);
    if (reached && lastTargetBuzzGame.current !== state.game_number) {
      lastTargetBuzzGame.current = state.game_number;
      if (soundOn) {
        try {
          fireBuzzer((state.buzzer as any) ?? "siren", volume);
        } catch {
          /* */
        }
      }
      setFlashUntil(Date.now() + 4500);
    }
  }, [arenaCfg, state, soundOn, volume]);

  /* ── Final-10-seconds countdown drama.
     Trigger window: running && 1 <= remaining <= 10. Reuses the computed
     `remaining` so pause/reset are automatically correct — we only ever
     fire on a change to a NEW integer second, guarded by lastBeepSecond +
     lastCountdownGame (so a reset-to-idle or a game_number change never
     replays a stray beep). Buzzer at 0 stays with the existing full-time
     effect above; countdown never fires at 0. */
  const lastCountdownGame = useRef<number | null>(null);
  const lastBeepSecond = useRef<number | null>(null);
  useEffect(() => {
    const gameNo = Number(state?.game_number ?? 0);
    // Reset per-game state whenever the game changes or status leaves running.
    if (state?.status !== "running") {
      lastBeepSecond.current = null;
      lastCountdownGame.current = null;
      return;
    }
    if (lastCountdownGame.current !== gameNo) {
      lastCountdownGame.current = gameNo;
      lastBeepSecond.current = null;
    }
    const s = Math.floor(remaining);
    if (s < 1 || s > 10) return;
    if (lastBeepSecond.current === s) return;
    lastBeepSecond.current = s;
    if (soundOn) {
      try {
        fireCountdownBeep(s, volume);
      } catch {
        /* */
      }
    }
    if (announcerOn && soundOn && announcer.ready) {
      announcer.speak(String(s), { priority: "high", dedupeKey: `cd-${gameNo}-${s}` });
    }
  }, [remaining, state?.status, state?.game_number, soundOn, volume, announcerOn, announcer]);

  // Persisted resync/queue state — survives backgrounding & app reopen.
  // FIX 4 — split "user-initiated" resync (shows the centered pill) from
  // silent focus/visibility/reconnect resyncs (never show the pill). The
  // pill has a min-visible duration so a fast success can't flash it.
  const RESYNC_KEY = `arena:resync:${sessionId}`;
  const [isResyncing, setIsResyncing] = useState(false);
  const resyncStartedAtRef = useRef(0);
  const [lastResyncAt, setLastResyncAt] = useState<number | null>(() => {
    if (typeof window === "undefined") return null;
    const v = Number(window.localStorage.getItem(`${RESYNC_KEY}:last`));
    return Number.isFinite(v) && v > 0 ? v : null;
  });
  useEffect(() => {
    if (typeof window === "undefined" || !lastResyncAt) return;
    try {
      window.localStorage.setItem(`${RESYNC_KEY}:last`, String(lastResyncAt));
    } catch {
      /* */
    }
  }, [lastResyncAt, RESYNC_KEY]);
  const silentResync = useCallback(async () => {
    try {
      await qc.invalidateQueries({ queryKey: ["arena-state", sessionId] });
    } catch {
      /* */
    }
  }, [qc, sessionId]);
  const resyncNow = useCallback(
    async (userInitiated = false) => {
      if (userInitiated) {
        resyncStartedAtRef.current = Date.now();
        setIsResyncing(true);
      }
      try {
        await qc.invalidateQueries({ queryKey: ["arena-state", sessionId] });
        const ts = Date.now();
        setLastResyncAt(ts);
        if (userInitiated) toast.success(tx("sar.toast.resynced"));
      } catch (e: any) {
        if (userInitiated) toast.error(e?.message ?? tx("sar.toast.resyncFailed"));
      } finally {
        if (userInitiated) {
          // Minimum-visible: 900ms so the pill never flashes on a fast success.
          const elapsed = Date.now() - resyncStartedAtRef.current;
          const wait = Math.max(0, 900 - elapsed);
          window.setTimeout(() => setIsResyncing(false), wait);
        }
      }
    },
    [qc, sessionId],
  );
  useEffect(() => {
    const onOnline = () => {
      void silentResync();
    };
    const onFocus = () => {
      void silentResync();
    };
    const onVis = () => {
      if (document.visibilityState === "visible") void silentResync();
    };
    window.addEventListener("online", onOnline);
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVis);
    // Safety poll: silent resync every 15s while tab is visible so a missed
    // realtime event (dropped socket, quick concurrent writes) cannot leave
    // scores/timer stale between staff devices.
    const pollId = window.setInterval(() => {
      if (document.visibilityState === "visible") void silentResync();
    }, 15000);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVis);
      window.clearInterval(pollId);
    };
  }, [silentResync]);

  // QR modal for live mirror / marketing.
  const [qrOpen, setQrOpen] = useState(false);
  const [previewLinkOpen, setPreviewLinkOpen] = useState(false);
  const [qrMode, setQrMode] = useState<"mirror" | "play">(() => {
    if (typeof window === "undefined") return "mirror";
    return (window.localStorage.getItem("arena:qrMode") as "mirror" | "play") ?? "mirror";
  });
  useEffect(() => {
    try {
      window.localStorage.setItem("arena:qrMode", qrMode);
    } catch {
      /* */
    }
  }, [qrMode]);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const mirrorUrl = useMemo(() => {
    return brandedUrl(`/sessions_/${sessionId}/arena`);
  }, [sessionId]);
  const playUrl = brandedUrl("/play");
  const qrTargetUrl = qrMode === "play" ? playUrl : mirrorUrl;
  useEffect(() => {
    if (!qrOpen || !qrTargetUrl) return;
    setQrDataUrl(null);
    let cancelled = false;
    QRCode.toDataURL(qrTargetUrl, {
      width: 512,
      margin: 1,
      color: { dark: "#0b0f10", light: "#ffffff" },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        /* */
      });
    return () => {
      cancelled = true;
    };
  }, [qrOpen, qrTargetUrl]);

  // In-arena audit panel (edit/reopen events).
  const [auditOpen, setAuditOpen] = useState(false);
  useEffect(() => {
    if (!auditOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setAuditOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [auditOpen]);
  // Escape to close QR modal
  useEffect(() => {
    if (!qrOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setQrOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [qrOpen]);

  // Flash overlay
  const [flashUntil, setFlashUntil] = useState(0);
  const flashing = flashUntil > now;

  // Wake Lock with safe acquire & cleanup on unmount (T067)
  useEffect(() => {
    let lock: any = null;
    let released = false;
    async function acquire() {
      try {
        if (typeof navigator !== "undefined" && "wakeLock" in navigator && (navigator as any).wakeLock?.request) {
          lock = await (navigator as any).wakeLock.request("screen");
          if (released && lock) {
            await lock.release?.().catch(() => {});
          }
        }
      } catch {
        /* unsupported or denied */
      }
    }
    acquire();
    return () => {
      released = true;
      try {
        lock?.release?.();
      } catch {
        /* cleanup */
      }
    };
  }, [state?.status]);

  // Fullscreen
  const containerRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  // Live orientation/height gate: hides the moment strip on very short
  // landscape phones (< 380px tall) where the clock+scores dominate the
  // canvas and any overlay risks overlap. Recomputes on resize + rotate.
  const [shortLandscape, setShortLandscape] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(orientation: landscape) and (max-height: 420px)");
    const on = () => setShortLandscape(mq.matches);
    on();
    mq.addEventListener?.("change", on);
    window.addEventListener("orientationchange", on);
    return () => {
      mq.removeEventListener?.("change", on);
      window.removeEventListener("orientationchange", on);
    };
  }, []);
  // Publish the live header height as a CSS var so the moments strip and
  // any future overlay can dodge the actual top bar rather than a magic
  // number that breaks at small breakpoints or when the header wraps.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const host = containerRef.current;
    const el = headerRef.current;
    if (!host || !el) return;
    const apply = () => {
      const h = Math.round(el.getBoundingClientRect().height);
      host.style.setProperty("--arena-header-h", `${h}px`);
    };
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(el);
    window.addEventListener("orientationchange", apply);
    return () => {
      ro.disconnect();
      window.removeEventListener("orientationchange", apply);
    };
  }, []);
  const [isFs, setIsFs] = useState(false);
  useEffect(() => {
    const on = () => setIsFs(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", on);
    return () => document.removeEventListener("fullscreenchange", on);
  }, []);
  const toggleFs = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    try {
      if (!document.fullscreenElement) el.requestFullscreen?.();
      else document.exitFullscreen?.();
    } catch {
      /* unsupported */
    }
  }, []);

  // Mutations
  // FIX 2 — ignore-our-own-echoes: local writes stamp `lastLocalWriteAt`;
  // realtime handlers skip refetches within 1200ms of a local write and
  // otherwise debounce cross-device invalidations to a single 500ms burst.
  const lastLocalWriteAt = useRef(0);
  const noteLocalWrite = useCallback(() => {
    lastLocalWriteAt.current = Date.now();
  }, []);
  const stateDebounceRef = useRef<number | null>(null);
  const recordsDebounceRef = useRef<number | null>(null);
  // Echo-suppress our own writes, but NEVER drop a remote event: if we're
  // inside the 1.2s echo window, defer the invalidation to just after the
  // window expires so cross-device changes still land.
  const ECHO_MS = 1200;
  const scheduleStateSync = useCallback(() => {
    if (stateDebounceRef.current) window.clearTimeout(stateDebounceRef.current);
    const sinceLocal = Date.now() - lastLocalWriteAt.current;
    const delay = sinceLocal < ECHO_MS ? ECHO_MS - sinceLocal + 100 : 500;
    stateDebounceRef.current = window.setTimeout(() => {
      stateDebounceRef.current = null;
      void qc.invalidateQueries({ queryKey: ["arena-state", sessionId] });
    }, delay);
  }, [qc, sessionId]);
  const scheduleRecordsSync = useCallback(() => {
    if (recordsDebounceRef.current) window.clearTimeout(recordsDebounceRef.current);
    const sinceLocal = Date.now() - lastLocalWriteAt.current;
    const delay = sinceLocal < ECHO_MS ? ECHO_MS - sinceLocal + 100 : 500;
    recordsDebounceRef.current = window.setTimeout(() => {
      recordsDebounceRef.current = null;
      void qc.invalidateQueries({ queryKey: ["arena-records", sessionId] });
    }, delay);
  }, [qc, sessionId]);

  // FIX 1 — cache-patch helpers: write server truth directly, never refetch.
  const patchArenaScore = useCallback(
    (side: "left" | "right", nextScore: number) => {
      qc.setQueryData(["arena-state", sessionId], (prev: any) => {
        if (!prev?.state) return prev;
        const col = side === "left" ? "left_score" : "right_score";
        return { ...prev, state: { ...prev.state, [col]: nextScore } };
      });
    },
    [qc, sessionId],
  );
  const patchArenaDuration = useCallback(
    (next: number) => {
      qc.setQueryData(["arena-state", sessionId], (prev: any) => {
        if (!prev?.state) return prev;
        return { ...prev, state: { ...prev.state, duration_seconds: next } };
      });
    },
    [qc, sessionId],
  );

  // Realtime — cross-device safety net for match state / game log. Local
  // writes are already applied via setQueryData above; this only catches
  // OTHER devices' changes, and even then only via debounced sync.
  useEffect(() => {
    const ch = supabase
      .channel(`arena-room:${sessionId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "session_match_state",
          filter: `session_id=eq.${sessionId}`,
        },
        () => scheduleStateSync(),
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "session_game_log",
          filter: `session_id=eq.${sessionId}`,
        },
        () => scheduleStateSync(),
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "sessions", filter: `id=eq.${sessionId}` },
        () => scheduleStateSync(),
      );
    safeSubscribe(ch);
    return () => {
      safeRemoveChannel(ch);
      if (stateDebounceRef.current) {
        window.clearTimeout(stateDebounceRef.current);
        stateDebounceRef.current = null;
      }
    };
  }, [sessionId, scheduleStateSync]);

  const invalidate = () => qc.invalidateQueries({ queryKey: ["arena-state", sessionId] });
  const onErr = (e: any) => {
    // Never white-screen on a transient socket / network drop.
    try {
      toast.error(e?.message ?? tx("sar.toast.actionFailed"));
    } catch {
      /* */
    }
  };

  const startM = useMutation({
    mutationFn: () => {
      noteLocalWrite();
      return mutators.fnStart({ data: { session_id: sessionId, clientNowMs: Date.now() } });
    },
    onSuccess: invalidate,
    onError: onErr,
  });
  const pauseM = useMutation({
    mutationFn: () => {
      noteLocalWrite();
      return mutators.fnPause({ data: { session_id: sessionId, clientNowMs: Date.now() } });
    },
    onSuccess: invalidate,
    onError: onErr,
  });
  const resumeM = useMutation({
    mutationFn: () => {
      noteLocalWrite();
      return mutators.fnResume({ data: { session_id: sessionId, clientNowMs: Date.now() } });
    },
    onSuccess: invalidate,
    onError: onErr,
  });
  const resetM = useMutation({
    mutationFn: () => {
      noteLocalWrite();
      return mutators.fnReset({ data: { session_id: sessionId } });
    },
    onSuccess: () => {
      invalidate();
      toast.success(tx("sar.toast.gameReset"));
    },
    onError: onErr,
  });
  // FIX 1 — score: no invalidate on success. Patch cache from server-returned score.
  const scoreM = useMutation({
    mutationFn: (v: { side: "left" | "right"; delta: number }) => {
      noteLocalWrite();
      return mutators.fnScore({ data: { session_id: sessionId, ...v } });
    },
    onSuccess: (r: any, v) => {
      if (typeof r?.score === "number") patchArenaScore(v.side, r.score);
    },
    onError: onErr,
  });
  const endM = useMutation({
    mutationFn: (winner_side: "left" | "right" | "draw") => {
      noteLocalWrite();
      return mutators.fnEnd({ data: { session_id: sessionId, winner_side } });
    },
    onSuccess: invalidate,
    onError: onErr,
  });
  // FIX 3 — duration writes are fire-and-forget: bump/preset already patched the cache.
  const durationM = useMutation({
    mutationFn: (duration_seconds: number) => {
      noteLocalWrite();
      return mutators.fnCfg({ data: { session_id: sessionId, duration_seconds } });
    },
    onSuccess: (_r, duration_seconds) => {
      patchArenaDuration(duration_seconds);
    },
    onError: onErr,
  });

  // Records — completed games, goals, MVPs, finalize state. Independent
  // realtime channel keeps it streaming without forcing arena re-renders.
  const fnRecords = useServerFn(getArenaMatchRecords);
  const { data: records } = useQuery({
    queryKey: ["arena-records", sessionId],
    queryFn: () => fnRecords({ data: { session_id: sessionId } }),
  });
  useEffect(() => {
    const ch = supabase
      .channel(`arena-records:${sessionId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "session_goals",
          filter: `session_id=eq.${sessionId}`,
        },
        () => scheduleRecordsSync(),
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "session_game_log",
          filter: `session_id=eq.${sessionId}`,
        },
        () => scheduleRecordsSync(),
      );
    safeSubscribe(ch);
    return () => {
      safeRemoveChannel(ch);
      if (recordsDebounceRef.current) {
        window.clearTimeout(recordsDebounceRef.current);
        recordsDebounceRef.current = null;
      }
    };
  }, [sessionId, scheduleRecordsSync]);

  const fnGoal = useServerFn(recordGoal);
  const fnUndo = useServerFn(undoLastGoal);
  const fnMvp = useServerFn(setGameMvp);
  const fnFinalize = useServerFn(finalizeSessionArena);
  // FIX 1 — goal/undo: no invalidate on success. Patch the arena-state cache
  // from the returned score; records are refreshed only via debounced realtime.
  const goalM = useMutation({
    mutationFn: (v: {
      side: "left" | "right";
      scorer_user_id?: string | null;
      assist_user_id?: string | null;
    }) => {
      noteLocalWrite();
      return fnGoal({ data: { session_id: sessionId, ...v } });
    },
    onSuccess: (r: any, v) => {
      if (typeof r?.score === "number") patchArenaScore(v.side, r.score);
    },
    onError: onErr,
  });
  const undoM = useMutation({
    mutationFn: (side: "left" | "right") => {
      noteLocalWrite();
      return fnUndo({ data: { session_id: sessionId, side } });
    },
    onSuccess: (r: any, side) => {
      if (typeof r?.score === "number") patchArenaScore(side, r.score);
    },
    onError: onErr,
  });
  const mvpM = useMutation({
    mutationFn: (v: { game_number: number; mvp_user_id: string | null }) =>
      fnMvp({ data: { session_id: sessionId, ...v } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["arena-records", sessionId] });
      toast.success(tx("sar.toast.mvpSaved"));
    },
    onError: onErr,
  });
  const [finalSummary, setFinalSummary] = useState<any | null>(null);
  const [finalizeOpen, setFinalizeOpen] = useState(false);
  const finalizeM = useMutation({
    mutationFn: () => fnFinalize({ data: { session_id: sessionId } }),
    onSuccess: (r: any) => {
      setFinalSummary(r?.summary ?? null);
      setFinalizeOpen(false);
      qc.invalidateQueries({ queryKey: ["arena-records", sessionId] });
      toast.success(tx("sar.toast.finalized"));
    },
    onError: onErr,
  });

  // Edit / Reopen (Phase C3.7)
  const fnEditGame = useServerFn(editGameRecord);
  const fnReopenGame = useServerFn(reopenGame);
  const editM = useMutation({
    mutationFn: (v: any) => fnEditGame({ data: v }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["arena-records", sessionId] });
      qc.invalidateQueries({ queryKey: ["arena-state", sessionId] });
      toast.success(tx("sar.toast.gameUpdated"));
    },
    onError: onErr,
  });
  const reopenM = useMutation({
    mutationFn: (v: { game_number: number; restore_scores: boolean }) =>
      fnReopenGame({ data: { session_id: sessionId, ...v } }),
    onSuccess: (_r, v) => {
      qc.invalidateQueries({ queryKey: ["arena-records", sessionId] });
      qc.invalidateQueries({ queryKey: ["arena-state", sessionId] });
      toast.success(tx("sar.toast.gameReopened", { n: v.game_number }));
    },
    onError: onErr,
  });

  // FIX 4 — "Syncing" pill debounce: only flip on after any network mutation
  // has actually been in-flight for >400ms. Fast round-trips never flash.
  const anyNetworkPending =
    scoreM.isPending ||
    durationM.isPending ||
    startM.isPending ||
    pauseM.isPending ||
    resumeM.isPending ||
    resetM.isPending ||
    endM.isPending ||
    goalM.isPending ||
    undoM.isPending;
  const [slowPending, setSlowPending] = useState(false);
  useEffect(() => {
    if (!anyNetworkPending) {
      setSlowPending(false);
      return;
    }
    const t = window.setTimeout(() => setSlowPending(true), 400);
    return () => window.clearTimeout(t);
  }, [anyNetworkPending]);

  // Goal-attribution sheet state
  const [goalSheet, setGoalSheet] = useState<{
    side: "left" | "right";
    scorer?: string | null;
  } | null>(null);
  const [mvpSheetGame, setMvpSheetGame] = useState<number | null>(null);
  const [gameDetailNum, setGameDetailNum] = useState<number | null>(null);
  const [arenaGuideOpen, setArenaGuideOpen] = useState(false);
  // FIX 5 — mobile overflow menu for secondary controls (Resync/Finalize/QR/audit/volume/announcer).
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const finalized = !!records?.finalized;

  // ── Offline awareness + optimistic-write queue ──────────────────────────
  // The local clock tick is fully autonomous (computed from started_at_ms),
  // so it keeps running with no network. Controller writes that fail while
  // offline are toasted, optimistic local state is preserved, and we re-
  // anchor on reconnect via the resync effect above.
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator === "undefined" ? true : navigator.onLine,
  );
  // Last time the DB `state` was successfully re-fetched (arena-state query).
  // Not counting local ticks — this is the "we heard from the server" clock.
  // Persisted per-session so "Synced Xs ago" survives page refresh / nav.
  const LAST_SYNC_KEY = `ilwir.arena.lastSyncAt:${sessionId}`;
  const [lastSyncAt, setLastSyncAt] = useState<number | null>(() => {
    if (typeof window === "undefined") return null;
    try {
      const raw = window.localStorage.getItem(LAST_SYNC_KEY);
      return raw ? Number(raw) || null : null;
    } catch {
      return null;
    }
  });
  useEffect(() => {
    if (!state) return;
    const ts = Date.now();
    setLastSyncAt(ts);
    try {
      window.localStorage.setItem(LAST_SYNC_KEY, String(ts));
    } catch {
      /* */
    }
  }, [state, LAST_SYNC_KEY]);
  // Transient "Sync restored" chip when the connection comes back.
  const [justRestored, setJustRestored] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined") return;
    const on = () => {
      setIsOnline(true);
      invalidate();
      setJustRestored(true);
      window.setTimeout(() => setJustRestored(false), 4000);
    };
    const off = () => setIsOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // "3s ago" / "2m ago" — refreshed once per 15s while the arena is open.
  const [, forceRelabel] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => forceRelabel((n) => n + 1), 15_000);
    return () => window.clearInterval(id);
  }, []);
  const lastSyncLabel = lastSyncAt ? relativeShort(Date.now() - lastSyncAt, tx) : tx("sar.sync.never");

  // FIX 1 — Local-optimistic score. Cleared ONLY when the server value matches
  // (reconciled) or after a defensive settle timeout — never mid-flight, so it
  // never flips back to a stale value.
  const [optimisticScore, setOptimisticScore] = useState<{ left: number; right: number } | null>(
    null,
  );
  const optimisticSettleRef = useRef<number | null>(null);
  useEffect(() => {
    if (!optimisticScore) return;
    const serverLeft = Number(state?.left_score ?? 0);
    const serverRight = Number(state?.right_score ?? 0);
    if (serverLeft === optimisticScore.left && serverRight === optimisticScore.right) {
      if (optimisticSettleRef.current) {
        window.clearTimeout(optimisticSettleRef.current);
        optimisticSettleRef.current = null;
      }
      setOptimisticScore(null);
    }
  }, [optimisticScore, state?.left_score, state?.right_score]);

  // FIX 3 — Local-optimistic duration. Same reconciliation contract.
  const [optimisticDuration, setOptimisticDuration] = useState<number | null>(null);
  const optDurationSettleRef = useRef<number | null>(null);
  useEffect(() => {
    if (optimisticDuration == null) return;
    if (Number(state?.duration_seconds ?? 0) === optimisticDuration) {
      if (optDurationSettleRef.current) {
        window.clearTimeout(optDurationSettleRef.current);
        optDurationSettleRef.current = null;
      }
      setOptimisticDuration(null);
    }
  }, [optimisticDuration, state?.duration_seconds]);

  // Presentation-only: detect which side just scored so we can pop that
  // column briefly. Does NOT touch scoring logic — reads the same values.
  const prevScoresRef = useRef<{ left: number; right: number }>({ left: 0, right: 0 });
  const [pulseSide, setPulseSide] = useState<null | "left" | "right">(null);
  type Moment = { id: string; kind: "score" | "buzzer"; text: string; color: string; at: number };
  const [moments, setMoments] = useState<Moment[]>([]);
  // Dedupe guard: identical moment payloads (same kind + text) within a
  // short window are collapsed to a single entry. Prevents the aria-live
  // announcer from re-speaking the same score/buzzer, and stops rapid
  // duplicate realtime pushes from double-firing the buzzer haptic
  // paired to a moment.
  const lastMomentSigRef = useRef<{ sig: string; at: number } | null>(null);
  const pushMoment = useCallback((m: Omit<Moment, "id" | "at">) => {
    const now = Date.now();
    const sig = `${m.kind}::${m.text}`;
    const prev = lastMomentSigRef.current;
    if (prev && prev.sig === sig && now - prev.at < 1200) return;
    lastMomentSigRef.current = { sig, at: now };
    const entry: Moment = { ...m, id: `${now}-${Math.random().toString(36).slice(2, 6)}`, at: now };
    setMoments((prevMoments) => [...prevMoments.slice(-4), entry]);
    window.setTimeout(() => {
      setMoments((prevMoments) => prevMoments.filter((x) => x.id !== entry.id));
    }, 5000);
  }, []);
  useEffect(() => {
    const L = optimisticScore?.left ?? Number(state?.left_score ?? 0);
    const R = optimisticScore?.right ?? Number(state?.right_score ?? 0);
    const prev = prevScoresRef.current;
    let side: "left" | "right" | null = null;
    if (L > prev.left) side = "left";
    else if (R > prev.right) side = "right";
    prevScoresRef.current = { left: L, right: R };
    if (!side) return;
    setPulseSide(side);
    const label =
      side === "left" ? (state?.left_label ?? tx("sar.team.a")) : (state?.right_label ?? tx("sar.team.b"));
    const color = (side === "left" ? state?.left_color : state?.right_color) ?? "#10b981";
    pushMoment({ kind: "score", text: tx("sar.moment.score", { label: label.toUpperCase(), l: L, r: R }), color });
    // Announcer beat — sport-appropriate word ("Goal"/"Point"/"Bucket"/"Run"…).
    const word = announcerScoreWord(arenaCfg, sportName);
    announcer.speak(tx("sar.speech.score", { label, word: word.toLowerCase(), l: L, r: R }), {
      priority: "high",
      dedupeKey: `score:${side}:${L}-${R}`,
    });
    const t = window.setTimeout(() => setPulseSide(null), 700);
    return () => window.clearTimeout(t);
  }, [
    optimisticScore,
    state?.left_score,
    state?.right_score,
    state?.left_label,
    state?.right_label,
    state?.left_color,
    state?.right_color,
    pushMoment,
    announcer,
    arenaCfg,
    sportName,
  ]);

  function bumpScore(side: "left" | "right", delta: number) {
    safeHaptic(15);
    const baseLeft = optimisticScore?.left ?? Number(state?.left_score ?? 0);
    const baseRight = optimisticScore?.right ?? Number(state?.right_score ?? 0);
    const nextLeft = Math.max(0, side === "left" ? baseLeft + delta : baseLeft);
    const nextRight = Math.max(0, side === "right" ? baseRight + delta : baseRight);
    setOptimisticScore({ left: nextLeft, right: nextRight });
    // Defensive settle: even if the server never reconciles (offline / dropped
    // realtime), release the optimistic overlay after 8s so a later true value
    // can surface. Never mid-flight — only long after the tap.
    if (optimisticSettleRef.current) window.clearTimeout(optimisticSettleRef.current);
    optimisticSettleRef.current = window.setTimeout(() => {
      optimisticSettleRef.current = null;
      setOptimisticScore(null);
    }, 8000);
    if (delta > 0) {
      // Pro host with a roster → open attribution sheet (1-tap "Skip" available).
      const roster = side === "left" ? (records?.leftRoster ?? []) : (records?.rightRoster ?? []);
      if (hasProArena && roster.length > 0) {
        setGoalSheet({ side });
        // Optimistic score is already applied; the sheet will record the goal
        // server-side (which also bumps the official score). Avoid double-bump:
        return;
      }
      // Free → anonymous goal (records to session_goals + bumps score).
      goalM.mutate({ side });
    } else {
      // −1 → undo last goal on this side and decrement.
      undoM.mutate(side);
    }
  }

  // FIX 3 — bumpDuration/setPresetDuration: instant local via optimisticDuration
  // AND a cache patch (so `state.duration_seconds` reads flip immediately for
  // clock/remaining/label). Server write is fire-and-forget.
  function bumpDuration(deltaSec: number) {
    safeHaptic(15);
    const current = optimisticDuration ?? Number(state?.duration_seconds ?? 420);
    const next = Math.min(3600, Math.max(30, current + deltaSec));
    setOptimisticDuration(next);
    patchArenaDuration(next);
    if (optDurationSettleRef.current) window.clearTimeout(optDurationSettleRef.current);
    optDurationSettleRef.current = window.setTimeout(() => {
      optDurationSettleRef.current = null;
      setOptimisticDuration(null);
    }, 8000);
    durationM.mutate(next);
  }
  function setPresetDuration(sec: number) {
    safeHaptic(15);
    const next = Math.min(3600, Math.max(30, sec));
    setOptimisticDuration(next);
    patchArenaDuration(next);
    if (optDurationSettleRef.current) window.clearTimeout(optDurationSettleRef.current);
    optDurationSettleRef.current = window.setTimeout(() => {
      optDurationSettleRef.current = null;
      setOptimisticDuration(null);
    }, 8000);
    durationM.mutate(next);
  }

  // First user gesture also unlocks AudioContext.
  const handleControl = (fn: () => void) => () => {
    ensureAC();
    fn();
  };

  // Theme color tokens — tuned for TV/hall readability. Higher-luminance
  // accents so scores/timer stay legible from >5m in dark, emerald, and
  // gold themes; darker backgrounds increase contrast against columns.
  const themeTokens = {
    obsidian: { bg: "#04070a", accent: "#34d399", accentSoft: "#a7f3d0" },
    emerald: { bg: "#02110a", accent: "#6ee7b7", accentSoft: "#d1fae5" },
    gold: { bg: "#0a0703", accent: "#fde047", accentSoft: "#fef9c3" },
  }[effectiveTheme];

  const timerColor = remaining <= 10 ? "#fda4af" : remaining <= 60 ? "#fde047" : themeTokens.accent;

  // Buzzer moment — push a visible "FULL TIME · GAME N" chip into the
  // moments strip whenever setFlashUntil fires. Reads existing state only.
  const lastBuzzMomentRef = useRef<number>(0);
  useEffect(() => {
    if (!flashUntil || flashUntil <= lastBuzzMomentRef.current) return;
    lastBuzzMomentRef.current = flashUntil;
    pushMoment({
      kind: "buzzer",
      text: tx("sar.moment.fullTime", { n: state?.game_number ?? 1 }),
      color: isGolden ? "#facc15" : themeTokens.accent,
    });
    // Announcer full-time beat with the current score.
    const lS = Number(state?.left_score ?? 0);
    const rS = Number(state?.right_score ?? 0);
    const lL = state?.left_label ?? tx("sar.team.a");
    const rL = state?.right_label ?? tx("sar.team.b");
    const result =
      lS === rS
        ? tx("sar.speech.draw", { l: lS, r: rS })
        : lS > rS
          ? tx("sar.speech.wins", { team: lL, a: lS, b: rS })
          : tx("sar.speech.wins", { team: rL, a: rS, b: lS });
    announcer.speak(tx("sar.speech.fullTime", { result }), {
      priority: "high",
      dedupeKey: `fulltime:${state?.game_number ?? 1}`,
    });
    // Single stronger haptic pulse paired with the buzzer flash.
    // milestoneHaptic already gates on reduced-motion / user prefs.
    try {
      milestoneHaptic([28, 60, 34]);
    } catch {
      /* ignore */
    }
  }, [
    flashUntil,
    state?.game_number,
    state?.left_score,
    state?.right_score,
    state?.left_label,
    state?.right_label,
    isGolden,
    themeTokens.accent,
    pushMoment,
    announcer,
  ]);

  // SR-only state announcement on transitions only.
  const srMessage =
    state?.status === "ended" || remaining === 0
      ? "Full time"
      : state?.status === "running"
        ? "Clock running"
        : state?.status === "paused"
          ? "Clock paused"
          : "Clock ready";

  // Free-tier non-controller mirror gate.
  const showProMirrorGate = !canControl && !hasProArena;

  return (
    <div
      ref={containerRef}
      className="fixed inset-0 flex flex-col overflow-hidden"
      style={{ background: themeTokens.bg }}
    >
      {/* PASS 2 — global keyframe styles + luxe mesh backdrop. Backdrop
          is aria-hidden and z-0 so it never intercepts pointer events
          nor competes with score/clock. Ignition wipe is one-shot on
          transitions to running (deduped by game_number). */}
      <ArenaMotionStyles />
      <ArenaMeshBackdrop
        leftColor={state?.left_color ?? "#10b981"}
        rightColor={state?.right_color ?? "#f43f5e"}
        reducedMotion={reducedMotion}
        golden={isGolden}
      />
      <ArenaIgnitionWipe
        triggerKey={state?.status === "running" ? Number(state?.game_number ?? 0) : null}
        color={isGolden ? "#facc15" : themeTokens.accent}
        reducedMotion={reducedMotion}
        soundOn={soundOn}
        volume={volume}
      />
      <span className="sr-only" role="status" aria-live="polite">
        {isResyncing ? "Resyncing live state" : srMessage}
      </span>
      {/* Persistent corner brand mark — so every filmed clip/photo of the
          Arena carries the ILWIR /play watermark. */}
      <ArenaPlayMark
        variant="corner"
        reducedMotion={reducedMotion}
        className="pointer-events-none fixed bottom-3 right-3 z-40"
      />
      {/* Live announcer — score, buzzer, and minute-level timer changes. */}
      <ArenaLiveAnnouncer
        leftLabel={state?.left_label ?? tx("sar.team.a")}
        rightLabel={state?.right_label ?? tx("sar.team.b")}
        leftScore={optimisticScore?.left ?? Number(state?.left_score ?? 0)}
        rightScore={optimisticScore?.right ?? Number(state?.right_score ?? 0)}
        remaining={remaining}
        status={state?.status ?? "idle"}
      />

      {/* Arena Operations guide — host/controller only. Participants see the
          scoring mirror but never host-only operational guidance, rollback
          details, or score-operation internals. Radix Dialog handles Escape,
          focus trap, focus restoration, and ARIA. */}
      {canControl && (
        <Dialog open={arenaGuideOpen} onOpenChange={setArenaGuideOpen}>
          <button
            type="button"
            onClick={() => setArenaGuideOpen(true)}
            aria-label={tx("sar.guide.open")}
            aria-haspopup="dialog"
            aria-expanded={arenaGuideOpen}
            className="fixed right-3 top-3 z-[70] grid h-11 w-11 place-items-center rounded-full border border-emerald-500/40 bg-black/50 text-emerald-200 backdrop-blur transition hover:border-emerald-300/70 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
          >
            <Info className="h-4 w-4" />
          </button>
          <DialogContent className="z-[110] max-h-[85vh] max-w-2xl overflow-y-auto border-emerald-900/40 bg-background p-4">
            <DialogHeader>
              <DialogTitle>{tx("sar.guide.title")}</DialogTitle>
              <DialogDescription>{tx("sar.guide.desc")}</DialogDescription>
            </DialogHeader>
            <AdminSurfaceGuide routePattern="/sessions/$sessionId/arena" />
          </DialogContent>
        </Dialog>
      )}

      {/* Resync indicator */}
      {isResyncing && (
        <div
          className="pointer-events-none absolute left-1/2 top-2 z-30 -translate-x-1/2 rounded-full border border-white/20 bg-black/70 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.22em] text-white/90 shadow-lg"
          role="status"
          aria-live="polite"
        >
          <span className="inline-flex items-center gap-2">
            <Loader2 className="h-3 w-3 animate-spin" aria-hidden />
            {tx("sar.banner.resyncing")}
          </span>
        </div>
      )}
      {!isResyncing && lastResyncAt && Date.now() - lastResyncAt < 2500 && (
        <div
          className="pointer-events-none absolute left-1/2 top-2 z-30 -translate-x-1/2 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.22em] text-emerald-200 shadow-lg"
          role="status"
          aria-live="polite"
        >
          {tx("sar.banner.recovered")}
        </div>
      )}

      {/* Offline / reconnect banner — visible on ALL screens so users know
          why realtime pauses; reconnect message auto-dismisses in ~4s. */}
      {!isOnline && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none absolute inset-x-0 z-30 flex justify-center"
          style={{ top: "calc(env(safe-area-inset-top, 0px) + 4px)" }}
        >
          <div className="pointer-events-auto mx-3 flex items-center gap-2 rounded-full border border-amber-400/40 bg-amber-500/20 px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.2em] text-amber-100 shadow-lg backdrop-blur-md">
            <WifiOff className="h-3.5 w-3.5" aria-hidden />
            {tx("sar.banner.offline")}
            <span className="ml-1 hidden sm:inline normal-case tracking-normal text-amber-200/80">
              {tx("sar.banner.lastSynced", { x: lastSyncLabel })}
            </span>
          </div>
        </div>
      )}
      {isOnline && justRestored && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none absolute inset-x-0 z-30 flex justify-center"
          style={{ top: "calc(env(safe-area-inset-top, 0px) + 4px)" }}
        >
          <div className="pointer-events-auto mx-3 flex items-center gap-2 rounded-full border border-emerald-400/40 bg-emerald-500/20 px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.2em] text-emerald-100 shadow-lg backdrop-blur-md">
            <Wifi className="h-3.5 w-3.5" aria-hidden />
            {tx("sar.banner.backOnline")}
          </div>
        </div>
      )}
      {/* Mobile-only "Last synced" chip — so phone users always see when
          realtime updates were last applied (desktop pill covers md+). */}
      {isOnline && !justRestored && (
        <div
          className="pointer-events-none absolute inset-x-0 z-20 flex justify-center sm:hidden"
          style={{ top: "calc(env(safe-area-inset-top, 0px) + 4px)" }}
          aria-hidden
        >
          <span className="rounded-full border border-white/15 bg-black/50 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.22em] text-white/70 backdrop-blur">
            {tx("sar.banner.synced", { x: lastSyncLabel })}
          </span>
        </div>
      )}

      {/* Top bar */}
      <header ref={headerRef} className="relative z-10 flex items-center gap-3 px-4 py-3">
        <img src="/icon-192.display.png" alt="" aria-hidden className="h-9 w-9 rounded-xl" />
        <div className="flex items-center gap-2">
          <span
            className="font-display text-lg font-bold tracking-tight"
            style={{ color: themeTokens.accent }}
          >
            ILWIR ARENA
          </span>
          {data.hostIsElite && (
            <Crown className="h-4 w-4 text-yellow-400" aria-label="Elite host" />
          )}
          {isGolden && (
            <span className="rounded-full border border-yellow-400/60 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.22em] text-yellow-300">
              Golden Session
            </span>
          )}
        </div>
        <div className="ml-auto flex items-center gap-2">
          {/* Online / offline indicator — aria-live polite so screen readers
              announce sync state without spam. Local clock keeps ticking
              offline; controller writes optimistic + retry on reconnect. */}
          {(() => {
            // FIX 4 — do NOT count optimisticScore as "pending" (that made
            // every normal tap flash "Syncing"). Only count real in-flight
            // network writes, and only mark the pill "Syncing" once a write
            // has been in-flight >400ms (slowPending) so fast round-trips
            // never flicker.
            const pendingCount =
              (scoreM.isPending ? 1 : 0) +
              (durationM.isPending ? 1 : 0) +
              (startM.isPending ? 1 : 0) +
              (pauseM.isPending ? 1 : 0) +
              (resumeM.isPending ? 1 : 0) +
              (resetM.isPending ? 1 : 0) +
              (endM.isPending ? 1 : 0) +
              (goalM.isPending ? 1 : 0) +
              (undoM.isPending ? 1 : 0);
            const queued = pendingCount > 0 && slowPending;
            const showResync = !isOnline || queued;
            return (
              <>
                <span
                  role="status"
                  aria-live="polite"
                  className={`hidden sm:inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.22em] ring-1 ${
                    isOnline
                      ? queued
                        ? "bg-amber-500/15 text-amber-200 ring-amber-400/40"
                        : "bg-emerald-500/15 text-emerald-200 ring-emerald-400/40"
                      : "bg-amber-500/15 text-amber-200 ring-amber-400/40"
                  }`}
                  title={
                    !isOnline
                      ? `Offline — running locally · last synced ${lastSyncLabel} · ${pendingCount} queued, will catch up`
                      : queued
                        ? `${pendingCount} queued change${pendingCount === 1 ? "" : "s"} — syncing · last synced ${lastSyncLabel}`
                        : `Live sync active · last synced ${lastSyncLabel}`
                  }
                >
                  {isResyncing ? (
                    <Loader2 className="h-3 w-3 animate-spin" aria-hidden />
                  ) : isOnline && !queued ? (
                    <Wifi className="h-3 w-3" aria-hidden />
                  ) : (
                    <WifiOff className="h-3 w-3" aria-hidden />
                  )}
                  {!isOnline
                    ? "Offline — running locally"
                    : isResyncing
                      ? "Updating…"
                      : queued
                        ? "Syncing"
                        : "Live sync"}
                  <span className="ml-1 hidden md:inline text-white/60 normal-case tracking-normal">
                    · {lastSyncLabel}
                  </span>
                  {queued && (
                    <span
                      className="ml-0.5 inline-flex min-w-[1.25rem] items-center justify-center rounded-full bg-amber-400/30 px-1 text-[10px] font-extrabold text-amber-50 tabular-nums"
                      aria-label={`${pendingCount} queued writes`}
                    >
                      {pendingCount}
                    </span>
                  )}
                </span>
                {justRestored && isOnline && (
                  <span
                    role="status"
                    aria-live="polite"
                    className="hidden sm:inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.22em] text-emerald-100 ring-1 ring-emerald-300/50"
                    title="Connection returned — resynced with other devices"
                  >
                    <Wifi className="h-3 w-3" aria-hidden /> Sync restored
                  </span>
                )}

                {showResync && (
                  <button
                    type="button"
                    onClick={() => {
                      safeHaptic(15);
                      void resyncNow(true);
                    }}
                    disabled={isResyncing}
                    className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-500/15 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.22em] text-amber-100 hover:bg-amber-500/25 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
                    aria-label={tx("sar.resync.now")}
                    title={tx("sar.resync.now")}
                  >
                    {isResyncing ? (
                      <Loader2
                        className={`h-3 w-3 ${reducedMotion ? "" : "animate-spin"}`}
                        aria-hidden
                      />
                    ) : (
                      <RefreshCw className="h-3 w-3" aria-hidden />
                    )}
                    {tx("sar.resync.now")}
                  </button>
                )}
              </>
            );
          })()}
          <span
            className="inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-display text-[11px] font-black uppercase tracking-[0.32em] tabular-nums shadow-sm"
            style={{
              borderColor: `${themeTokens.accent}66`,
              background: `linear-gradient(180deg, ${themeTokens.accent}22, rgba(0,0,0,0.6))`,
              color: themeTokens.accentSoft,
            }}
            aria-label={tx("sar.period.game", { n: state?.game_number ?? 1 })}
          >
            <span
              aria-hidden
              className={`h-1.5 w-1.5 rounded-full ${reducedMotion ? "" : "motion-safe:animate-pulse"}`}
              style={{ background: themeTokens.accent, boxShadow: `0 0 8px ${themeTokens.accent}` }}
            />
            GAME {state?.game_number ?? 1}
          </span>

          <div
            className="hidden sm:flex items-center gap-2 rounded-full border border-white/15 px-2 py-1"
            role="group"
            aria-label={tx("sar.buzzer.controls")}
          >
            <button
              type="button"
              onClick={() => {
                const next = !soundOn;
                setSoundOn(next);
                toast.success(next ? tx("sar.toast.buzzerUnmuted") : tx("sar.toast.buzzerMuted"));
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  const next = !soundOn;
                  setSoundOn(next);
                  toast.success(next ? tx("sar.toast.buzzerUnmuted") : tx("sar.toast.buzzerMuted"));
                }
              }}
              className="grid h-11 w-11 place-items-center rounded-full text-white focus-visible:outline-none focus-visible:ring-2"
              style={{ ["--tw-ring-color" as any]: themeTokens.accent }}
              aria-label={soundOn ? tx("sar.buzzer.muteDevice") : tx("sar.buzzer.unmuteDevice")}
              aria-pressed={!soundOn}
              title={soundOn ? tx("sar.buzzer.mute") : tx("sar.buzzer.unmute")}
            >
              {soundOn && volume > 0 ? (
                <Volume2 className="h-5 w-5" aria-hidden />
              ) : (
                <VolumeX className="h-5 w-5" aria-hidden />
              )}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={soundOn ? volume : 0}
              onChange={(e) => {
                const v = Number(e.target.value);
                setVolume(v);
                if (v > 0 && !soundOn) setSoundOn(true);
              }}
              aria-label={tx("sar.buzzer.volume")}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round((soundOn ? volume : 0) * 100)}
              aria-valuetext={tx("sar.percent", { n: Math.round((soundOn ? volume : 0) * 100) })}
              className="h-2 w-24 cursor-pointer accent-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            />
          </div>
          {announcer.supported && (
            <button
              type="button"
              onClick={() => {
                const next = !announcerOn;
                setAnnouncerOn(next);
                if (!next) announcer.cancel();
                toast.success(
                  next
                    ? announcer.ready
                      ? tx("sar.announcer.onVoice")
                      : tx("sar.announcer.onNoVoice")
                    : tx("sar.announcer.off"),
                );
              }}
              className="hidden sm:grid h-11 w-11 place-items-center rounded-full border border-white/15 text-white focus-visible:outline-none focus-visible:ring-2"
              style={{ ["--tw-ring-color" as any]: themeTokens.accent }}
              aria-label={
                announcerOn ? tx("sar.announcer.turnOff") : tx("sar.announcer.turnOn")
              }
              aria-pressed={announcerOn}
              title={
                announcerOn
                  ? announcer.ready
                    ? tx("sar.announcer.titleOn")
                    : tx("sar.announcer.titleOnNoVoice")
                  : tx("sar.announcer.off")
              }
            >
              {announcerOn ? (
                <Megaphone className="h-5 w-5" aria-hidden />
              ) : (
                <MicOff className="h-5 w-5" aria-hidden />
              )}
            </button>
          )}
          {canControl && !finalized && (
            <button
              onClick={() => setFinalizeOpen(true)}
              className="hidden h-11 items-center gap-1.5 rounded-full border px-3 text-xs font-bold uppercase tracking-[0.18em] text-yellow-200 sm:inline-flex"
              style={{
                borderColor: "#facc1566",
                background: "linear-gradient(180deg,#3a2e07,#1a1404)",
              }}
              aria-label={tx("sar.finalize.aria")}
              title={tx("sar.finalize.title")}
            >
              <Flag aria-hidden className="h-3.5 w-3.5" /> {tx("sar.finalize.label")}
            </button>
          )}
          {canControl && (
            <button
              onClick={() => setQrOpen(true)}
              className="hidden sm:grid h-11 w-11 place-items-center rounded-full border border-white/15 text-white"
              aria-label={tx("sar.qr.show.aria")}
              title={tx("sar.qr.show.title")}
            >
              <QrCode className="h-5 w-5" />
            </button>
          )}
          {canControl && (
            <button
              onClick={() => setAuditOpen(true)}
              className="hidden sm:grid h-11 w-11 place-items-center rounded-full border border-white/15 text-white"
              aria-label={tx("sar.audit.show.aria")}
              title={tx("sar.audit.title")}
            >
              <ListChecks className="h-5 w-5" />
            </button>
          )}
          {/* FIX 5 — mobile overflow menu: collapses secondary controls
              (Resync/Finalize/QR/audit/volume/announcer) behind "⋯" on narrow
              screens so GAME + fullscreen + exit stay accessible. */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="grid h-11 w-11 place-items-center rounded-full border border-white/15 text-white sm:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
            aria-label={tx("sar.more.aria")}
            aria-haspopup="dialog"
            aria-expanded={mobileMenuOpen}
            aria-controls="arena-mobile-controls"
            title={tx("sar.more.title")}
          >
            <MoreHorizontal className="h-5 w-5" aria-hidden />
          </button>
          <TeamSheetDrawer
            sessionId={sessionId}
            isSpectator={!canControl}
            trigger={
              <button
                type="button"
                className="grid h-11 w-11 place-items-center rounded-full border border-white/15 text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
                aria-label={tx("sar.teamSheets.view.aria")}
                title={tx("sar.teamSheets.title")}
              >
                <Users className="h-5 w-5" aria-hidden />
              </button>
            }
          />
          <button
            onClick={toggleFs}
            className="grid h-11 w-11 place-items-center rounded-full border border-white/15 text-white"
            aria-label={tx("sar.fullscreen.toggle")}
          >
            {isFs ? <Minimize2 className="h-5 w-5" /> : <Maximize2 className="h-5 w-5" />}
          </button>
          <Link
            to="/sessions/$sessionId"
            params={{ sessionId }}
            className="grid h-11 w-11 place-items-center rounded-full border border-white/15 text-white"
            aria-label={tx("sar.exit.aria")}
          >
            <X className="h-5 w-5" />
          </Link>
        </div>
      </header>

      {/* FIX 5 — mobile overflow sheet: everything hidden from the top bar on
          narrow screens (Resync/Finalize/QR/audit/announcer/volume). */}
      <Dialog open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
        <DialogContent
          id="arena-mobile-controls"
          className="z-[110] max-w-[92vw] border-white/10 bg-background p-4 sm:hidden"
        >
          <DialogHeader>
            <DialogTitle>{tx("sar.controls.title")}</DialogTitle>
<DialogDescription>{tx("sar.controls.desc")}</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-2 pt-2">
            {(!isOnline ||
              (slowPending &&
                (scoreM.isPending ||
                  durationM.isPending ||
                  startM.isPending ||
                  pauseM.isPending ||
                  resumeM.isPending ||
                  resetM.isPending ||
                  endM.isPending ||
                  goalM.isPending ||
                  undoM.isPending))) && (
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  safeHaptic(15);
                  void resyncNow(true);
                }}
                className="col-span-2 inline-flex items-center justify-center gap-2 rounded-xl border border-amber-400/40 bg-amber-500/15 px-3 py-3 text-sm font-bold uppercase tracking-[0.18em] text-amber-100"
              >
                <RefreshCw className="h-4 w-4" /> {tx("sar.resync.now")}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                const next = !soundOn;
                setSoundOn(next);
                toast.success(next ? tx("sar.toast.buzzerUnmuted") : tx("sar.toast.buzzerMuted"));
              }}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.04] px-3 py-3 text-sm font-bold text-white"
              aria-pressed={!soundOn}
            >
              {soundOn && volume > 0 ? (
                <Volume2 className="h-4 w-4" />
              ) : (
                <VolumeX className="h-4 w-4" />
              )}
              {soundOn ? tx("sar.buzzer.muteShort") : tx("sar.buzzer.unmuteShort")}
            </button>
            {announcer.supported && (
              <button
                type="button"
                onClick={() => {
                  const next = !announcerOn;
                  setAnnouncerOn(next);
                  if (!next) announcer.cancel();
                }}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.04] px-3 py-3 text-sm font-bold text-white"
                aria-pressed={announcerOn}
              >
                {announcerOn ? <Megaphone className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
                {tx("sar.announcer.label")}
              </button>
            )}
            {canControl && (
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setQrOpen(true);
                }}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.04] px-3 py-3 text-sm font-bold text-white"
              >
                <QrCode className="h-4 w-4" /> {tx("sar.qr.label")}
              </button>
            )}
            {canControl && (
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setAuditOpen(true);
                }}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.04] px-3 py-3 text-sm font-bold text-white"
              >
                <ListChecks className="h-4 w-4" /> {tx("sar.audit.label")}
              </button>
            )}
            {canControl && !finalized && (
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setFinalizeOpen(true);
                }}
                className="col-span-2 inline-flex items-center justify-center gap-2 rounded-xl border px-3 py-3 text-sm font-bold uppercase tracking-[0.18em] text-yellow-200"
                style={{
                  borderColor: "#facc1566",
                  background: "linear-gradient(180deg,#3a2e07,#1a1404)",
                }}
              >
                <Flag aria-hidden className="h-3.5 w-3.5" /> {tx("sar.finalize.label")}
              </button>
            )}
            <label className="col-span-2 flex items-center gap-3 rounded-xl border border-white/15 bg-white/[0.04] px-3 py-3">
              <span className="text-xs font-bold uppercase tracking-[0.18em] text-white/70">
                {tx("sar.volume.label")}
              </span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={soundOn ? volume : 0}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setVolume(v);
                  if (v > 0 && !soundOn) setSoundOn(true);
                }}
                aria-label={tx("sar.buzzer.volume")}
                className="h-2 flex-1 cursor-pointer accent-white"
              />
            </label>
          </div>
        </DialogContent>
      </Dialog>

      {/* FIX 5 — always-visible "Back" affordance for portrait phones. Sits
          bottom-left, out of the score column. The tiny top-right X remains
          for landscape / desktop. */}
      <Link
        to="/sessions/$sessionId"
        params={{ sessionId }}
        aria-label={tx("sar.back.session")}
        className="fixed bottom-3 left-3 z-40 inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-black/60 px-3 py-2 text-xs font-bold uppercase tracking-[0.18em] text-white backdrop-blur-md shadow-lg sm:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
      >
        <ChevronLeft className="h-4 w-4" aria-hidden /> {tx("sar.back.label")}
      </Link>

      {/* /play corner mark removed — Arena is a pro tool, not an ad surface. */}

      {/* Live "moments" strip — score changes + buzzer moments. Renders as
          a single-row horizontal marquee under the top bar so it can never
          cover the clock or scores. Entries auto-clear after 5s.
          Reduced-motion: instant appearance, no slide. */}
      <div
        // Position under the *measured* header (--arena-header-h), with a
        // safe-area top inset and an 8px gap. Falls back to 64px pre-mount.
        className="pointer-events-none absolute inset-x-0 z-20 flex justify-center px-3"
        style={{
          top: "calc(env(safe-area-inset-top, 0px) + var(--arena-header-h, 64px) + 8px)",
        }}
      >
        {/* Visible marquee row (aria-hidden — the sr announcer below speaks it).
            Hidden entirely on very-short landscape where a top overlay would
            crowd the giant scores; SR announcer still fires below. */}
        <div
          aria-hidden
          className={`w-full max-w-[min(92vw,860px)] overflow-hidden transition-opacity ${
            shortLandscape ? "pointer-events-none max-h-0 opacity-0" : "max-h-8 opacity-100"
          }`}
        >
          <AnimatePresence initial={false}>
            {moments.length > 0 && (
              <motion.div
                key="moments-wrap"
                initial={reducedMotion ? { opacity: 1 } : { opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
                transition={reducedMotion ? { duration: 0.12 } : transitions.spring}
                className="flex items-center justify-center gap-1.5 whitespace-nowrap"
              >
                {moments.map((m) => (
                  <motion.span
                    key={m.id}
                    layout={!reducedMotion}
                    initial={reducedMotion ? { opacity: 1 } : { opacity: 0, x: 24, scale: 0.92 }}
                    animate={{ opacity: 1, x: 0, scale: 1 }}
                    exit={reducedMotion ? { opacity: 0 } : { opacity: 0, x: -24, scale: 0.95 }}
                    transition={reducedMotion ? { duration: 0.12 } : transitions.spring}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 font-display text-[10px] font-bold uppercase tracking-[0.24em] backdrop-blur-md sm:text-[11px]"
                    style={{
                      borderColor: `${m.color}66`,
                      background: `linear-gradient(180deg, ${m.color}22, rgba(0,0,0,0.65))`,
                      color: "#ffffff",
                      textShadow: "0 1px 2px rgba(0,0,0,0.7)",
                    }}
                  >
                    <span
                      aria-hidden
                      className="h-1.5 w-1.5 rounded-full"
                      style={{ background: m.color, boxShadow: `0 0 8px ${m.color}` }}
                    />
                    {m.kind === "buzzer" ? <Bell aria-hidden className="mr-0.5 inline h-3 w-3 align-[-1px]" /> : <Zap aria-hidden className="mr-0.5 inline h-3 w-3 align-[-1px]" />}
                    {m.text}
                  </motion.span>
                ))}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
        {/* SR-only live region — announces the freshest moment in sync with
            the visible strip. Buzzer is assertive so it interrupts; scores
            are polite so they queue without cutting off other speech. */}
        <span
          className="sr-only"
          role="status"
          aria-live={moments[moments.length - 1]?.kind === "buzzer" ? "assertive" : "polite"}
          aria-atomic="true"
        >
          {moments.length > 0
            ? moments[moments.length - 1].kind === "buzzer"
              ? `Buzzer: ${moments[moments.length - 1].text}`
              : moments[moments.length - 1].text
            : ""}
        </span>
      </div>

      {/* Pre-match lower-third — teams + match title + ILWIR brand. Only
          appears before the clock has ever started (game 1 + idle) and
          fades out the instant status flips to running. Positioned near
          the bottom, above the /play mark and watermark. */}
      <AnimatePresence>
        {state?.status === "idle" && Number(state?.game_number ?? 1) === 1 && (
          <motion.div
            key="lower-third"
            initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            // Fade out a fraction earlier as the clock starts so the strip
            // is fully cleared before the first visible tick (~260ms exit).
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 12 }}
            transition={
              reducedMotion ? { duration: 0.12 } : { duration: 0.26, ease: [0.4, 0, 0.2, 1] }
            }
            className="pointer-events-none absolute inset-x-0 bottom-16 z-10 flex justify-center px-4 sm:bottom-20"
            aria-hidden
          >
            <div
              className="flex max-w-[min(94vw,720px)] items-center gap-3 rounded-2xl border px-4 py-2.5 backdrop-blur-md sm:gap-4 sm:px-5 sm:py-3"
              style={{
                borderColor: `${themeTokens.accent}55`,
                background: "linear-gradient(180deg, rgba(0,0,0,0.55), rgba(0,0,0,0.75))",
              }}
            >
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <span
                  className="h-6 w-1 rounded-full sm:h-7"
                  style={{ background: state?.left_color ?? themeTokens.accent }}
                />
                <span className="truncate font-display text-sm font-black uppercase tracking-[0.14em] text-white sm:text-base">
                  {state?.left_label ?? tx("sar.team.a")}
                </span>
              </div>
              <div className="flex shrink-0 flex-col items-center">
                <span className="font-display text-[9px] font-bold uppercase tracking-[0.32em] text-white/60 sm:text-[10px]">
                  {(data as any)?.session?.title ?? "ILWIR Arena"}
                </span>
                <span
                  className="mt-0.5 font-display text-[10px] font-black uppercase tracking-[0.3em] sm:text-[11px]"
                  style={{ color: isGolden ? "#facc15" : themeTokens.accent }}
                >
                  ilwirsports.app / play
                </span>
              </div>
              <div className="flex min-w-0 flex-1 items-center justify-end gap-2">
                <span className="truncate text-right font-display text-sm font-black uppercase tracking-[0.14em] text-white sm:text-base">
                  {state?.right_label ?? tx("sar.team.b")}
                </span>
                <span
                  className="h-6 w-1 rounded-full sm:h-7"
                  style={{ background: state?.right_color ?? "#f43f5e" }}
                />
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {showProMirrorGate ? (
        <div className="flex flex-1 items-center justify-center p-8">
          <div className="max-w-md rounded-3xl border border-emerald-400/30 bg-black/40 p-8 text-center">
            <p className="text-xs font-bold uppercase tracking-[0.3em] text-emerald-300">
              {tx("sar.proGate.eyebrow")}
            </p>
            <h2 className="mt-2 font-display text-2xl font-bold text-white">
              {tx("sar.proGate.title")}
            </h2>
            <p className="mt-3 text-sm text-white/70">
              {tx("sar.proGate.body")}
            </p>
          </div>
        </div>
      ) : (
        <>
          {/* RESPONSIVE GRID
              ─────────────────
              100dvh, no scroll/overflow.
              top bar (auto) / timer (1fr) / scores (auto) / stepper (auto).
              Portrait phone → stacked. Landscape/tablet/TV → wider timer +
              side-by-side scores via fluid clamp() — never clips. */}
          <main
            aria-label={tx("sar.main.aria")}
            className="relative grid flex-1 grid-rows-[1fr_auto_auto] gap-2 px-2 pb-2 sm:gap-3 sm:px-6 sm:pb-4 xl:gap-6 xl:px-10 xl:pb-6 2xl:gap-8 2xl:px-14 [@media(max-width:360px)]:gap-1.5 [@media(max-width:360px)]:px-1.5 [@media(min-aspect-ratio:5/4)]:grid-rows-[1fr_auto] [@media(min-aspect-ratio:5/4)]:[grid-template-columns:minmax(0,1fr)_minmax(0,1.15fr)_minmax(0,1fr)] [@media(min-aspect-ratio:5/4)]:grid-flow-col [@media(min-aspect-ratio:5/4)]:items-center [@media(min-aspect-ratio:5/4)]:[column-gap:clamp(16px,3vw,64px)] [@media(orientation:landscape)]:[grid-template-columns:minmax(0,1fr)_minmax(0,1.15fr)_minmax(0,1fr)] [@media(orientation:landscape)]:grid-rows-[1fr_auto] [@media(orientation:landscape)]:grid-flow-col [@media(orientation:landscape)]:items-center [@media(orientation:landscape)]:[column-gap:clamp(16px,3vw,64px)]"
            style={{
              paddingLeft: "max(env(safe-area-inset-left), 0px)",
              paddingRight: "max(env(safe-area-inset-right), 0px)",
              paddingBottom: "max(env(safe-area-inset-bottom), 0px)",
            }}
          >
            {/* TIMER */}
            {/* Completed-games recap strip (banks history immediately) */}
            <RecapStrip
              games={records?.completedGames ?? []}
              onOpen={(n) => {
                safeHaptic(8);
                setGameDetailNum(n);
              }}
            />

            <div
              role="timer"
              tabIndex={0}
              aria-atomic="true"
              aria-live="off"
              aria-label={tx("sar.clock.aria", { m: Math.floor(Math.max(0, remaining) / 60), s: Math.max(0, remaining) % 60 })}
              className="relative flex select-none items-center justify-center rounded-2xl font-mono font-black tabular-nums leading-none outline-none focus-visible:ring-2 focus-visible:ring-white/60 [@media(min-aspect-ratio:5/4)]:row-span-2 [@media(orientation:landscape)]:col-start-2 [@media(orientation:landscape)]:row-span-2"
              style={{
                color: timerColor,
                textShadow: `0 0 60px ${timerColor}55`,
                transition: "color 220ms ease",
              }}
            >
              {/* Static ghosted ILWIR monogram behind the clock — brand
                  every screenshot without competing with the numerals. */}
              <ArenaMonogram tint={isGolden ? "#facc15" : "#ffffff"} />
              {/* Brief "vs" flourish in the moat on new game (one-shot,
                  ~900ms). Reduced-motion → not rendered. */}
              <ArenaVsFlourish
                gameKey={Number(state?.game_number ?? 1)}
                reducedMotion={reducedMotion}
              />
              {remaining === 0 && state?.status !== "idle" ? (
                <div className="relative flex flex-col items-center gap-3 text-center">
                  <ArenaShineText
                    reducedMotion={reducedMotion}
                    trigger={`ft-${state?.game_number ?? 0}`}
                  >
                    <span
                      className={`${reducedMotion ? "" : "motion-safe:animate-pulse"}`}
                      style={{ fontSize: "clamp(38px, 9vw, 140px)" }}
                    >
                      FULL TIME
                    </span>
                  </ArenaShineText>
                  {prestigeLine && (
                    <span
                      className="font-display text-white/85"
                      style={{ fontSize: "clamp(14px, 2.4vw, 26px)", maxWidth: "min(86vw, 720px)" }}
                    >
                      {prestigeLine}
                    </span>
                  )}
                  {/* Trophy-plate final engraving — static bevel card. */}
                  <ArenaFinalEngraving
                    leftLabel={state?.left_label ?? tx("sar.team.a")}
                    rightLabel={state?.right_label ?? tx("sar.team.b")}
                    leftScore={Number(state?.left_score ?? 0)}
                    rightScore={Number(state?.right_score ?? 0)}
                    prestige={prestigeLine ?? null}
                    isGolden={isGolden}
                  />
                  {canControl && !finalized && (
                    <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={handleControl(() => {
                          const ls = Number(state?.left_score ?? 0);
                          const rs = Number(state?.right_score ?? 0);
                          const winner: "left" | "right" | "draw" =
                            ls === rs ? "draw" : ls > rs ? "left" : "right";
                          endM.mutate(winner);
                        })}
                        className="min-h-[52px] rounded-full px-5 font-display text-sm font-bold uppercase tracking-[0.22em] text-black focus-visible:ring-2"
                        style={{ background: themeTokens.accent }}
                        aria-label={tx("sar.nextGame.aria")}
                        title={tx("sar.nextGame.title")}
                      >
                        {tx("sar.nextGame.label")}
                      </button>
                      {records?.leftRoster?.length || records?.rightRoster?.length ? (
                        <button
                          type="button"
                          onClick={() => {
                            safeHaptic(8);
                            setMvpSheetGame(Number(state?.game_number ?? 1));
                          }}
                          className="min-h-[52px] rounded-full border border-yellow-400/60 px-4 text-xs font-bold uppercase tracking-[0.22em] text-yellow-300"
                          aria-label={tx("sar.mvp.pickAria")}
                        >
                          <Trophy className="mr-1 inline h-4 w-4" aria-hidden /> {tx("sar.mvp.label")}
                        </button>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => {
                          if (window.confirm(tx("sar.ftFinalize.confirm")))
                            finalizeM.mutate();
                        }}
                        disabled={finalizeM.isPending}
                        className="min-h-[52px] rounded-full border border-emerald-400/60 px-4 text-xs font-bold uppercase tracking-[0.22em] text-emerald-200 disabled:opacity-60"
                        aria-label={tx("sar.ftFinalize.aria")}
                        title={tx("sar.ftFinalize.title")}
                      >
                        <DiamondIcon className="mr-1 inline h-4 w-4" aria-hidden /> {tx("sar.ftFinalize.label")}
                      </button>
                    </div>
                  )}
                </div>
              ) : state?.status === "running" && remaining >= 1 && remaining <= 10 ? (
                <>
                  <ArenaCountdown seconds={remaining} reducedMotion={reducedMotion} />
                  {/* Coarse SR cue at entry only — the visual numeral is
                      aria-hidden so screen readers aren't spammed once per
                      second. Buzzer at 0 is the audible punctuation. */}
                  <span className="sr-only" aria-live="polite" aria-atomic="true">
                    {remaining === 10 ? tx("sar.countdown.ten") : ""}
                  </span>
                </>
              ) : (
                <ArenaDigits seconds={remaining} />
              )}
            </div>

            {/* SCORES — always visible, on portrait stacked grid below timer,
                on landscape they flank the timer (left col / right col). */}
            <div
              role="group"
              aria-label="Team scores"
              className="grid w-full grid-cols-2 gap-2 sm:gap-5 xl:gap-8 [@media(max-width:360px)]:gap-1.5 [@media(min-aspect-ratio:5/4)]:contents [@media(orientation:landscape)]:contents"
            >
              {(["left", "right"] as const).map((side) => {
                const label = side === "left" ? state?.left_label : state?.right_label;
                const color = side === "left" ? state?.left_color : state?.right_color;
                const baseScore =
                  side === "left"
                    ? Number(state?.left_score ?? 0)
                    : Number(state?.right_score ?? 0);
                const score = optimisticScore
                  ? side === "left"
                    ? optimisticScore.left
                    : optimisticScore.right
                  : baseScore;
                const pulsing = pulseSide === side && !reducedMotion;
                const displayScore =
                  arenaCfg.engine === "target_set" && arenaCfg.tennisPoints
                    ? renderTennisPoint(
                        score,
                        side === "left"
                          ? Number(state?.right_score ?? 0)
                          : Number(state?.left_score ?? 0),
                      )
                    : score;
                return (
                  <div
                    key={side}
                    role="group"
                    aria-label={tx("sar.scoreboard.aria", { team: label ?? (side === "left" ? tx("sar.team.a") : tx("sar.team.b")) })}
                    className={`relative overflow-hidden rounded-3xl border p-2.5 sm:p-5 xl:p-7 flex flex-col transition-shadow duration-500 [@media(max-width:360px)]:p-2 [@media(min-aspect-ratio:5/4)]:${side === "left" ? "col-start-1" : "col-start-3"} [@media(min-aspect-ratio:5/4)]:row-start-1 [@media(min-aspect-ratio:5/4)]:row-span-2 [@media(min-aspect-ratio:5/4)]:justify-center [@media(orientation:landscape)]:${side === "left" ? "col-start-1" : "col-start-3"} [@media(orientation:landscape)]:row-start-1 [@media(orientation:landscape)]:row-span-2 [@media(orientation:landscape)]:justify-center`}
                    style={{
                      background: `linear-gradient(180deg, ${color ?? "#10b981"}22 0%, rgba(0,0,0,0.55) 55%, rgba(0,0,0,0.65) 100%)`,
                      borderColor: pulsing ? (color ?? "#10b981") : "rgba(255,255,255,0.10)",
                      boxShadow: pulsing
                        ? `0 0 0 2px ${color ?? "#10b981"}, 0 0 60px ${color ?? "#10b981"}66 inset`
                        : undefined,
                      // container-type gates the cqw score sizing so the
                      // number sizes against THIS column's width — a big
                      // 3-digit score can never exceed 42cqw of its own
                      // cell and can never collide with the center clock.
                      containerType: "inline-size",
                    }}
                  >
                    {/* Ambient breathing team-color accent bar. Reduced-
                        motion → static. Numerals stay untouched. */}
                    <ArenaAccentBar color={color} reducedMotion={reducedMotion} />
                    <div className="flex min-w-0 items-center justify-center gap-2">
                      <ArenaTeamName
                        name={label ?? (side === "left" ? tx("sar.team.a") : tx("sar.team.b"))}
                        short={
                          (state as any)?.[side === "left" ? "left_short" : "right_short"] ?? null
                        }
                        color={color}
                      />
                    </div>
                    <div
                      className="relative my-1 min-w-0"
                      role="status"
                      aria-live="polite"
                      aria-atomic="true"
                      aria-label={`${label ?? side} score: ${score}`}
                    >
                      {/* One-shot team-color glow on score change (~350ms).
                          Reduced-motion → not rendered. */}
                      <ArenaScoreGlow
                        color={color}
                        scoreKey={String(displayScore)}
                        reducedMotion={reducedMotion}
                      />
                      <ArenaScoreNumber>
                        {reducedMotion ? (
                          displayScore
                        ) : (
                          <AnimatePresence mode="popLayout" initial={false}>
                            <motion.span
                              key={String(displayScore)}
                              initial={{ scale: 0.72, opacity: 0.4 }}
                              animate={{ scale: 1, opacity: 1 }}
                              exit={{ scale: 0.9, opacity: 0 }}
                              transition={transitions.spring}
                              className="inline-block"
                            >
                              {displayScore}
                            </motion.span>
                          </AnimatePresence>
                        )}
                      </ArenaScoreNumber>
                    </div>
                    {canControl && (
                      <div
                        role="group"
                        aria-label={tx("sar.score.controlsAria", { team: label ?? side })}
                        className="mt-auto flex flex-wrap gap-2"
                      >
                        {arenaCfg.incrementOptions.map((inc) => (
                          <button
                            key={inc}
                            type="button"
                            onClick={handleControl(() => bumpScore(side, inc))}
                            className="flex min-h-[64px] flex-1 flex-col items-center justify-center gap-0.5 rounded-2xl bg-white text-black font-display font-extrabold ring-2 ring-white/20 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-4"
                            style={{ color: "#000", minWidth: 72 }}
                            aria-label={tx("sar.score.addAria", { inc, unit: arenaCfg.scoreUnitLabel.toLowerCase() + (inc > 1 ? "s" : ""), team: label ?? side })}
                          >
                            <Plus className="h-5 w-5" aria-hidden />
                            <span className="text-[11px] uppercase tracking-[0.18em]">
                              {arenaCfg.incrementOptions.length > 1
                                ? `+${inc}`
                                : `Add ${arenaCfg.scoreUnitLabel.toLowerCase()}`}
                            </span>
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={handleControl(() => bumpScore(side, -1))}
                          className="grid min-h-[64px] min-w-[64px] place-items-center rounded-2xl border border-white/15 text-white/80 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
                          aria-label={tx("sar.score.undoAria", { unit: arenaCfg.scoreUnitLabel.toLowerCase(), team: label ?? side })}
                          title={tx("sar.undo.title")}
                        >
                          <Minus className="h-6 w-6" aria-hidden />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* GAME-LENGTH CLUSTER — one tidy panel: current duration in
                the middle, coarse (±1:00) + fine (±0:10) steppers flanking
                it, and a single row of quick presets from 5 to 60 minutes.
                Presentation-only wrapper around bumpDuration/setPresetDuration;
                underlying 30s–3600s clamp is unchanged. */}
            {canControl &&
              (state?.status === "idle" || state?.status === "paused") &&
              (() => {
                const dur = Math.min(
                  3600,
                  Math.max(30, optimisticDuration ?? Number(state?.duration_seconds ?? 420)),
                );
                const mm = Math.floor(dur / 60);
                const ss = dur % 60;
                const durLabel = `${mm}:${String(ss).padStart(2, "0")}`;
                const stepBtn =
                  "grid h-14 w-14 place-items-center rounded-2xl border border-white/15 bg-white/[0.04] text-white tabular-nums font-display font-bold active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 hover:border-white/30";
                return (
                  <section
                    role="group"
                    aria-label={tx("sar.length.controlsAria")}
                    className="col-span-full mx-auto w-full max-w-3xl xl:max-w-5xl [@media(min-aspect-ratio:5/4)]:col-span-3"
                  >
                    <div
                      className="rounded-3xl border border-white/10 bg-black/40 p-3 backdrop-blur-md sm:p-5 xl:p-7"
                      style={{ boxShadow: `0 0 40px ${themeTokens.accent}18 inset` }}
                    >
                      <div className="mb-3 flex items-center justify-between gap-2">
                        <span className="text-[10px] font-bold uppercase tracking-[0.28em] text-white/60">
                          {tx("sar.length.header")}
                        </span>
                        <span className="text-[10px] font-medium uppercase tracking-[0.22em] text-white/35">
                          30s – 60:00
                        </span>
                      </div>

                      {/* Stepper row: [−1:00][−0:10]  MM:SS  [+0:10][+1:00] */}
                      <div
                        role="toolbar"
                        aria-label={tx("sar.length.adjustAria")}
                        className="flex flex-wrap items-center justify-center gap-1.5 overflow-x-auto sm:flex-nowrap sm:gap-3 xl:gap-4"
                      >
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => bumpDuration(-60)}
                            className={stepBtn}
                            aria-label={tx("sar.length.decMin")}
                            title="−1:00"
                          >
                            <span className="flex flex-col items-center leading-none">
                              <Minus className="h-4 w-4" aria-hidden />
                              <span className="mt-0.5 text-[10px] font-bold uppercase tracking-[0.18em] text-white/70">
                                1:00
                              </span>
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => bumpDuration(-10)}
                            className={stepBtn}
                            aria-label={tx("sar.length.decTen")}
                            title="−0:10"
                          >
                            <span className="flex flex-col items-center leading-none">
                              <Minus className="h-4 w-4" aria-hidden />
                              <span className="mt-0.5 text-[10px] font-bold uppercase tracking-[0.18em] text-white/70">
                                0:10
                              </span>
                            </span>
                          </button>
                        </div>

                        <div
                          className="mx-1 grid min-w-[8.5rem] flex-1 place-items-center rounded-2xl border border-white/10 bg-black/50 px-4 py-2 sm:min-w-[12rem]"
                          aria-live="polite"
                          aria-label={`Current game length ${durLabel}`}
                        >
                          <span
                            className="font-mono font-black tabular-nums leading-none text-white"
                            style={{
                              fontSize: "clamp(30px, 6vw, 56px)",
                              color: themeTokens.accent,
                              textShadow: `0 0 24px ${themeTokens.accent}55`,
                            }}
                          >
                            {durLabel}
                          </span>
                        </div>

                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => bumpDuration(+10)}
                            className={stepBtn}
                            aria-label={tx("sar.length.incTen")}
                            title="+0:10"
                          >
                            <span className="flex flex-col items-center leading-none">
                              <Plus className="h-4 w-4" aria-hidden />
                              <span className="mt-0.5 text-[10px] font-bold uppercase tracking-[0.18em] text-white/70">
                                0:10
                              </span>
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => bumpDuration(+60)}
                            className={stepBtn}
                            aria-label={tx("sar.length.incMin")}
                            title="+1:00"
                          >
                            <span className="flex flex-col items-center leading-none">
                              <Plus className="h-4 w-4" aria-hidden />
                              <span className="mt-0.5 text-[10px] font-bold uppercase tracking-[0.18em] text-white/70">
                                1:00
                              </span>
                            </span>
                          </button>
                        </div>
                      </div>

                      {/* Quick presets — 5 → 60 min. */}
                      <div
                        role="group"
                        aria-label={tx("sar.length.presetsAria")}
                        className="mt-4 flex flex-wrap justify-center gap-1.5 sm:gap-2"
                      >
                        {[5, 7, 10, 15, 20, 30, 45, 60].map((min) => {
                          const sec = min * 60;
                          const active = dur === sec;
                          return (
                            <button
                              key={min}
                              type="button"
                              onClick={() => setPresetDuration(sec)}
                              className={`min-h-[40px] rounded-full px-3.5 text-xs font-bold tabular-nums uppercase tracking-[0.16em] transition-colors active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 ${
                                active
                                  ? "text-black"
                                  : "border border-white/12 bg-white/[0.06] text-white/80 hover:border-white/25 hover:text-white"
                              }`}
                              style={
                                active
                                  ? {
                                      background: themeTokens.accent,
                                      boxShadow: `0 0 20px ${themeTokens.accent}66`,
                                    }
                                  : undefined
                              }
                              aria-label={tx("sar.length.setAria", { min })}
                              aria-pressed={active}
                            >
                              {min}m
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </section>
                );
              })()}

            {/* Next Up panel — teams + winner-stays rotation preview */}
            {hasProArena && (data.teams?.length ?? 0) >= 2 && (
              <div className="col-span-full [@media(min-aspect-ratio:5/4)]:col-span-3">
                <NextUpPanel
                  teams={data.teams as any[]}
                  leftLabel={state?.left_label ?? tx("sar.team.a")}
                  rightLabel={state?.right_label ?? tx("sar.team.b")}
                  leftColor={state?.left_color ?? "#10b981"}
                  rightColor={state?.right_color ?? "#f43f5e"}
                  leftScore={Number(state?.left_score ?? 0)}
                  rightScore={Number(state?.right_score ?? 0)}
                  gameNumber={Number(state?.game_number ?? 1)}
                  status={String(state?.status ?? "idle")}
                  rotation={String((state as any)?.rotation_mode ?? "winner_stays")}
                  remaining={remaining}
                />
              </div>
            )}
            {/* Pillar-tagged rotator — idle / paused / ended ONLY. Never
                during live play (HARD RULE). Seeded by game_number for
                mirrored-display sync; cross-fade only, no ticker. */}
            <ArenaPillarQuote
              gameNumber={Number(state?.game_number ?? 1)}
              status={String(state?.status ?? "idle")}
              reducedMotion={reducedMotion}
            />
          </main>

          {/* Control bar */}
          {canControl && (
            <>
              <p className="pointer-events-none px-4 pb-1 text-center text-[10px] uppercase tracking-[0.24em] text-white/40">
                {tx("sar.controlbar.hint")}
              </p>
              <ControlBar
                status={state?.status ?? "idle"}
                onStart={handleControl(() => startM.mutate())}
                onPause={handleControl(() => pauseM.mutate())}
                onResume={handleControl(() => resumeM.mutate())}
                onReset={handleControl(() => resetM.mutate())}
                onEnd={(w) => handleControl(() => endM.mutate(w))()}
                onAddGoal={handleControl(() => bumpScore("left", 1))}
                onUndoGoal={handleControl(() => bumpScore("left", -1))}
                accent={themeTokens.accent}
              />
            </>
          )}
        </>
      )}

      {/* Buzzer flash — fully suppressed in reduced-motion. No fade, no
          pulse, no overlay; the buzzer audio and score readout still
          convey state changes across idle/redo/finalize. */}
      <AnimatePresence>
        {flashing && !reducedMotion && (
          <>
            <motion.div
              key="buzzer-white"
              aria-hidden
              initial={{ opacity: 0 }}
              animate={{ opacity: [0, 0.85, 0.15, 0.6, 0] }}
              exit={{ opacity: 0 }}
              transition={{ duration: 1.1, ease: "easeOut", times: [0, 0.08, 0.35, 0.55, 1] }}
              className="pointer-events-none absolute inset-0 z-40"
              style={{ background: "white" }}
            />
            <motion.div
              key="buzzer-accent"
              aria-hidden
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.35 }}
              className="pointer-events-none absolute inset-0 z-30 motion-safe:animate-pulse"
              style={{ background: `${isGolden ? "#facc15" : themeTokens.accent}33` }}
            />
          </>
        )}
      </AnimatePresence>

      {/* Golden shimmer (bounded) — also suppressed under reduced motion. */}
      {isGolden && !reducedMotion && (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 h-1"
          style={{
            background: "linear-gradient(90deg, transparent, #facc15aa, transparent)",
          }}
        />
      )}

      {/* ILWIR marketing watermark — subtle, non-overlapping, gold on golden
          sessions. Positioned bottom-left so the /play mark (bottom-right)
          and the scores/clock stay clear. Pointer-events off. */}
      <div
        aria-hidden
        className="pointer-events-none absolute bottom-2 left-3 z-20 select-none font-display text-[10px] font-bold uppercase tracking-[0.32em] sm:bottom-3 sm:left-4 sm:text-[11px]"
        style={{
          color: isGolden ? "#fde68a" : "rgba(255,255,255,0.55)",
          textShadow: isGolden ? "0 0 12px rgba(250,204,21,0.35)" : "0 1px 2px rgba(0,0,0,0.6)",
          letterSpacing: "0.32em",
        }}
      >
        No Ego · Just{" "}
        <span style={{ color: isGolden ? "#facc15" : themeTokens.accent }}>ILWIR</span>
      </div>

      {/* Live mirror QR modal */}
      {qrOpen && (
        <div
          className="absolute inset-0 z-30 grid place-items-center bg-black/80 p-6"
          role="dialog"
          aria-modal="true"
          aria-label={tx("sar.qr.dialogAria")}
          onClick={() => setQrOpen(false)}
        >
          <div
            className="max-w-sm rounded-3xl border border-border bg-card p-6 text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <p className="text-xs font-bold uppercase tracking-[0.28em] text-white/60">
              {qrMode === "play" ? tx("sar.qr.eyebrowMarketing") : tx("sar.qr.eyebrowMirror")}
            </p>
            <h3 className="mt-1 font-display text-xl font-bold text-white">
              {qrMode === "play" ? tx("sar.qr.headMarketing") : tx("sar.qr.headMirror")}
            </h3>
            <div
              role="tablist"
              aria-label={tx("sar.qr.targetAria")}
              className="mx-auto mt-3 inline-flex rounded-full border border-white/15 bg-white/5 p-1"
            >
              <button
                role="tab"
                aria-selected={qrMode === "mirror"}
                onClick={() => setQrMode("mirror")}
                className={`min-h-[36px] rounded-full px-3 text-[11px] font-bold uppercase tracking-[0.2em] ${qrMode === "mirror" ? "bg-white text-black" : "text-white/70"}`}
              >
                {tx("sar.qr.eyebrowMirror")}
              </button>
              <button
                role="tab"
                aria-selected={qrMode === "play"}
                onClick={() => setQrMode("play")}
                className={`min-h-[36px] rounded-full px-3 text-[11px] font-bold uppercase tracking-[0.2em] ${qrMode === "play" ? "bg-white text-black" : "text-white/70"}`}
              >
                /play
              </button>
            </div>
            <div className="mt-4 grid place-items-center rounded-2xl bg-white p-3">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt={qrMode === "play" ? tx("sar.qr.altMarketing") : tx("sar.qr.altMirror")}
                  className="h-64 w-64"
                />
              ) : (
                <div
                  className={`h-64 w-64 rounded-xl bg-slate-200 ${reducedMotion ? "" : "animate-pulse"}`}
                />
              )}
            </div>
            <p className="mt-3 break-all text-[11px] text-white/50">{qrTargetUrl}</p>
            <div className="mt-4 flex justify-center gap-2">
              <button
                onClick={async () => {
                  try {
                    if (navigator.clipboard?.writeText) {
                      await navigator.clipboard.writeText(qrTargetUrl);
                      toast.success(
                        qrMode === "play" ? tx("sar.qr.toastPlayCopied") : tx("sar.qr.toastMirrorCopied"),
                      );
                    } else {
                      throw new Error("Clipboard unavailable");
                    }
                  } catch {
                    toast.error(tx("sar.qr.toastCopyFail"));
                  }
                }}
                className="min-h-[44px] rounded-full border border-white/20 px-4 text-sm font-bold text-white focus-visible:ring-2 focus-visible:ring-white/70"
                aria-label={tx("sar.qr.copyAria")}
              >
                {tx("sar.qr.copyLabel")}
              </button>
              <button
                onClick={() => setPreviewLinkOpen(true)}
                className="min-h-[44px] rounded-full border border-white/20 px-4 text-sm font-bold text-white focus-visible:ring-2 focus-visible:ring-white/70"
                aria-label={tx("sar.qr.previewAria")}
              >
                {tx("sar.qr.previewLabel")}
              </button>
              <button
                onClick={() => setQrOpen(false)}
                className="min-h-[44px] rounded-full px-4 text-sm font-bold text-black"
                style={{ background: themeTokens.accent }}
              >
                {tx("sar.close")}
              </button>
            </div>
          </div>
          <ShareLinkPreviewModal
            open={previewLinkOpen}
            onClose={() => setPreviewLinkOpen(false)}
            url={qrTargetUrl}
            title={qrMode === "play" ? tx("sar.qr.previewTitlePlay") : tx("sar.qr.previewTitleMirror")}
            description={tx("sar.qr.previewDesc")}
          />
        </div>
      )}

      {/* ───── Host audit modal — edits & reopens, SystemRow style ───── */}
      {auditOpen && (
        <div
          className="absolute inset-0 z-30 grid place-items-center bg-black/80 p-6"
          role="dialog"
          aria-modal="true"
          aria-label={tx("sar.audit.dialogAria")}
          onClick={() => setAuditOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-3xl border border-border bg-card p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-2 flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-white">{tx("sar.audit.title")}</h3>
              <button
                onClick={() => setAuditOpen(false)}
                className="min-h-[36px] rounded-full border border-white/20 px-3 text-xs font-bold text-white"
                aria-label={tx("sar.audit.closeAria")}
              >
                {tx("sar.close")}
              </button>
            </div>
            <ArenaAuditList sessionId={sessionId} />
          </div>
        </div>
      )}

      {/* ───── Goal attribution sheet (Pro) ───── */}
      {goalSheet && (
        <PlayerPickerSheet
          title={tx("sar.goal.title")}
          subtitle={
            goalSheet.scorer
              ? tx("sar.goal.subAssist")
              : tx("sar.goal.subPick")
          }
          roster={(goalSheet.side === "left" ? records?.leftRoster : records?.rightRoster) ?? []}
          accent={themeTokens.accent}
          onPick={(uid) => {
            if (!goalSheet.scorer) {
              // First step picks the scorer; advance to assist step.
              setGoalSheet({ side: goalSheet.side, scorer: uid });
            } else {
              goalM.mutate({
                side: goalSheet.side,
                scorer_user_id: goalSheet.scorer,
                assist_user_id: uid,
              });
              setGoalSheet(null);
            }
          }}
          onSkip={() => {
            if (!goalSheet.scorer) {
              // Skip scorer = anonymous goal.
              goalM.mutate({ side: goalSheet.side });
            } else {
              // Skip assist = recorded scorer only.
              goalM.mutate({ side: goalSheet.side, scorer_user_id: goalSheet.scorer });
            }
            setGoalSheet(null);
          }}
          onClose={() => setGoalSheet(null)}
        />
      )}

      {/* ───── MVP picker sheet ───── */}
      {mvpSheetGame !== null && (
        <PlayerPickerSheet
          title={tx("sar.mvp.sheetTitle", { n: mvpSheetGame })}
          subtitle={tx("sar.mvp.sheetSubtitle")}
          roster={[...(records?.leftRoster ?? []), ...(records?.rightRoster ?? [])]}
          accent="#facc15"
          mvpHalo
          onPick={(uid) => {
            const all = [...(records?.leftRoster ?? []), ...(records?.rightRoster ?? [])];
            const name = all.find((p) => p.user_id === uid)?.display_name ?? tx("sar.player.fallback");
            mvpM.mutate({ game_number: mvpSheetGame, mvp_user_id: uid });
            announcer.speak(tx("sar.speech.playerOfMatch", { name }), {
              priority: "high",
              dedupeKey: `mvp:${mvpSheetGame}:${uid}`,
            });
            setMvpSheetGame(null);
          }}
          onSkip={() => setMvpSheetGame(null)}
          onClose={() => setMvpSheetGame(null)}
        />
      )}

      {/* ───── Game detail sheet ───── */}
      {gameDetailNum !== null &&
        (() => {
          const g = (records?.completedGames ?? []).find((x) => x.game_number === gameDetailNum);
          if (!g) return null;
          return (
            <GameDetailSheet
              game={g as any}
              accent={themeTokens.accent}
              canHost={canControl}
              finalized={finalized}
              onClose={() => setGameDetailNum(null)}
              onEdit={(patch) =>
                editM.mutate({ session_id: sessionId, game_number: g.game_number, ...patch })
              }
              onReopen={(restore) => {
                reopenM.mutate({ game_number: g.game_number, restore_scores: restore });
                setGameDetailNum(null);
              }}
            />
          );
        })()}

      {/* ───── Finalize-anytime confirm ───── */}
      {finalizeOpen && (
        <FinalizeConfirmSheet
          summary={{
            games: records?.completedGames?.length ?? 0,
            goals: (records?.completedGames ?? []).reduce(
              (s: number, g: any) => s + Number(g.left_score ?? 0) + Number(g.right_score ?? 0),
              0,
            ),
            mvpsPending: (records?.completedGames ?? []).filter((g: any) => !g.mvp_user_id).length,
          }}
          accent={themeTokens.accent}
          pending={finalizeM.isPending}
          onCancel={() => setFinalizeOpen(false)}
          onConfirm={() => finalizeM.mutate()}
        />
      )}

      {/* ───── Finalize summary takeover ───── */}
      {finalSummary && (
        <FinalizeSummary
          summary={finalSummary}
          accent={data.hostIsElite ? "#facc15" : themeTokens.accent}
          isElite={data.hostIsElite}
          onClose={() => setFinalSummary(null)}
        />
      )}
    </div>
  );
}

function NextUpPanel({
  teams,
  leftLabel,
  rightLabel,
  leftColor,
  rightColor,
  leftScore,
  rightScore,
  gameNumber,
  status,
  rotation,
  remaining,
}: {
  teams: any[];
  leftLabel: string;
  rightLabel: string;
  leftColor: string;
  rightColor: string;
  leftScore: number;
  rightScore: number;
  gameNumber: number;
  status: string;
  rotation: string;
  remaining: number;
}) {
  const { t: tx } = useI18n();
  const sorted = [...teams].sort((a, b) => (a.team_index ?? 0) - (b.team_index ?? 0));
  const queue = sorted.filter(
    (t) => (t.team_name ?? "") !== leftLabel && (t.team_name ?? "") !== rightLabel,
  );
  const hasScores = leftScore > 0 || rightScore > 0 || status === "ended";
  const winnerSide = hasScores
    ? leftScore > rightScore
      ? "left"
      : rightScore > leftScore
        ? "right"
        : "draw"
    : null;
  const stayLabel = winnerSide === "left" ? leftLabel : winnerSide === "right" ? rightLabel : null;
  const stayColor =
    winnerSide === "left" ? leftColor : winnerSide === "right" ? rightColor : "#ffffff";
  const nextChallenger = queue[0];
  const usesWinnerStays = rotation === "winner_stays";
  const restartImminent = status === "running" && remaining > 0 && remaining <= 15;
  const restartNow = status === "ended" || (status === "running" && remaining === 0);

  return (
    <section
      className="mt-6 w-full max-w-6xl rounded-2xl border border-white/10 bg-black/30 p-4"
      aria-label={tx("sar.nextup.aria", { n: gameNumber + 1 })}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[10px] font-bold uppercase tracking-[0.28em] text-white/60">
          {tx("sar.nextup.header", { n: gameNumber + 1 })}
        </span>
        <div className="flex items-center gap-2">
          <span className="text-[10px] font-bold uppercase tracking-[0.22em] text-white/40">
            {usesWinnerStays ? tx("sar.nextup.winnerStays") : tx("sar.nextup.rotation")}
          </span>
          {restartNow ? (
            <span
              className="rounded-full bg-rose-500/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.22em] text-rose-200 motion-safe:animate-pulse"
              role="status"
              aria-live="polite"
            >
              {tx("sar.nextup.restartNow")}
            </span>
          ) : restartImminent ? (
            <span
              className="rounded-full bg-yellow-400/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.22em] text-yellow-200"
              role="status"
              aria-live="polite"
            >
              {tx("sar.nextup.restartIn", { s: remaining })}
            </span>
          ) : null}
        </div>
      </div>

      {usesWinnerStays && (
        <p className="mt-2 text-[11px] text-white/50">
          {tx("sar.nextup.explain")}
        </p>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-3">
        {usesWinnerStays && stayLabel ? (
          <span
            className="rounded-full border px-3 py-1 text-xs font-bold"
            style={{
              borderColor: `${stayColor}66`,
              background: `${stayColor}1A`,
              color: stayColor,
            }}
          >
            <Trophy aria-hidden className="mr-1 inline h-3.5 w-3.5 align-[-2px]" />{tx("sar.nextup.stays", { team: stayLabel })}
          </span>
        ) : (
          <span className="rounded-full border border-white/15 px-3 py-1 text-xs font-bold text-white/70">
            {tx("sar.nextup.awaiting")}
          </span>
        )}
        <span className="text-white/40" aria-hidden>
          vs
        </span>
        {nextChallenger ? (
          <span
            className="rounded-full border px-3 py-1 text-xs font-bold"
            style={{
              borderColor: `${nextChallenger.team_color ?? "#ffffff"}66`,
              background: `${nextChallenger.team_color ?? "#ffffff"}14`,
              color: nextChallenger.team_color ?? "#ffffff",
            }}
          >
            {tx("sar.nextup.challenger", { team: nextChallenger.team_name ?? tx("sar.nextup.teamFallback", { n: nextChallenger.team_index + 1 }) })}
          </span>
        ) : (
          <span className="rounded-full border border-white/15 px-3 py-1 text-xs font-bold text-white/50">
            {tx("sar.nextup.noChallenger")}
          </span>
        )}
      </div>

      {queue.length > 1 && (
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-white/5 pt-3">
          <span className="text-[10px] font-bold uppercase tracking-[0.24em] text-white/40">
            {tx("sar.nextup.inQueue")}
          </span>
          {queue.slice(1).map((t, i) => (
            <span
              key={t.id}
              className="rounded-full border border-white/10 px-2.5 py-0.5 text-[11px] font-bold text-white/80"
              style={{ color: t.team_color }}
              aria-label={tx("sar.nextup.positionAria", { n: i + 2, team: t.team_name ?? tx("sar.nextup.teamFallback", { n: t.team_index + 1 }) })}
            >
              #{i + 2} · {t.team_name ?? tx("sar.nextup.teamFallback", { n: t.team_index + 1 })}
            </span>
          ))}
        </div>
      )}
    </section>
  );
}

function ControlBar({
  status,
  onStart,
  onPause,
  onResume,
  onReset,
  onEnd,
  onAddGoal,
  onUndoGoal,
  accent,
}: {
  status: string;
  onStart: () => void;
  onPause: () => void;
  onResume: () => void;
  onReset: () => void;
  onEnd: (w: "left" | "right" | "draw") => void;
  onAddGoal?: () => void;
  onUndoGoal?: () => void;
  accent: string;
}) {
  const { t: tx } = useI18n();
  const [winnerPickerOpen, setWinnerPickerOpen] = useState(false);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [hidden, setHidden] = useState(false);
  const resetCancelRef = useRef<HTMLButtonElement>(null);
  const winnerCancelRef = useRef<HTMLButtonElement>(null);

  // Escape closes any open popovers
  useEffect(() => {
    if (!winnerPickerOpen && !resetConfirmOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setWinnerPickerOpen(false);
        setResetConfirmOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [winnerPickerOpen, resetConfirmOpen]);

  // Autofocus cancel button (safe default) on dialog open
  useEffect(() => {
    if (resetConfirmOpen) resetCancelRef.current?.focus();
  }, [resetConfirmOpen]);
  useEffect(() => {
    if (winnerPickerOpen) winnerCancelRef.current?.focus();
  }, [winnerPickerOpen]);

  if (hidden) {
    return (
      <button
        onClick={() => setHidden(false)}
        className="absolute bottom-3 left-1/2 z-20 -translate-x-1/2 rounded-full border border-white/15 bg-black/60 px-4 py-2 text-xs font-bold uppercase tracking-[0.22em] text-white focus-visible:ring-2 focus-visible:ring-white"
        aria-label={tx("sar.cb.showAria")}
      >
        {tx("sar.cb.show")}
      </button>
    );
  }
  return (
    <footer
      className="relative z-10 flex min-h-[56px] flex-wrap items-center justify-center gap-2 border-t border-white/10 bg-black/40 px-3 py-3"
      style={{
        paddingBottom: "max(env(safe-area-inset-bottom, 0px), 12px)",
        paddingLeft: "max(env(safe-area-inset-left, 0px), 12px)",
        paddingRight: "max(env(safe-area-inset-right, 0px), 12px)",
      }}
      role="toolbar"
      aria-label={tx("sar.cb.toolbarAria")}
    >
      {/* 56px quick control buttons [+1 Goal] [Pause] [-1] (T067) */}
      {onAddGoal && (
        <button
          type="button"
          onClick={onAddGoal}
          className="min-h-[56px] min-w-[56px] rounded-full border border-emerald-core/40 bg-emerald-core/20 px-4 font-display text-sm font-bold uppercase tracking-[0.16em] text-emerald-glow transition hover:scale-[1.02] active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-emerald-glow"
          aria-label={tx("sar.cb.addGoal")}
        >
          {tx("sar.cb.addGoal")}
        </button>
      )}

      {status === "idle" || status === "ended" ? (
        <button
          onClick={onStart}
          className="min-h-[56px] rounded-full px-6 font-display text-base font-bold uppercase tracking-[0.22em] text-black focus-visible:ring-2 focus-visible:ring-white"
          style={{ background: accent }}
          aria-label={tx("sar.cb.startAria")}
        >
          {tx("sar.cb.start")}
        </button>
      ) : status === "running" ? (
        <button
          onClick={onPause}
          className="min-h-[56px] rounded-full border border-white/20 px-6 font-bold uppercase tracking-[0.22em] text-white focus-visible:ring-2 focus-visible:ring-white"
          aria-label={tx("sar.cb.pauseAria")}
        >
          {tx("sar.cb.pause")}
        </button>
      ) : (
        <button
          onClick={onResume}
          className="min-h-[56px] rounded-full px-6 font-display text-base font-bold uppercase tracking-[0.22em] text-black focus-visible:ring-2 focus-visible:ring-white"
          style={{ background: accent }}
          aria-label={tx("sar.cb.resumeAria")}
        >
          {tx("sar.cb.resume")}
        </button>
      )}

      {onUndoGoal && (
        <button
          type="button"
          onClick={onUndoGoal}
          className="min-h-[56px] min-w-[56px] rounded-full border border-white/20 bg-white/[0.04] px-4 font-display text-sm font-bold uppercase tracking-[0.16em] text-white/80 transition hover:scale-[1.02] active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-white"
          aria-label={tx("sar.cb.undoGoalAria")}
        >
          -1
        </button>
      )}
      <button
        onClick={() => setResetConfirmOpen(true)}
        className="inline-flex min-h-[56px] items-center gap-2 rounded-full border border-white/20 px-5 font-bold uppercase tracking-[0.22em] text-white focus-visible:ring-2 focus-visible:ring-white"
        aria-haspopup="dialog"
        aria-expanded={resetConfirmOpen}
        aria-label={tx("sar.cb.resetAria")}
      >
        <RotateCcw className="h-4 w-4" aria-hidden /> {tx("sar.cb.reset")}
      </button>
      <button
        onClick={() => setWinnerPickerOpen(true)}
        className="min-h-[56px] rounded-full border border-yellow-400/60 px-5 font-bold uppercase tracking-[0.22em] text-yellow-300 focus-visible:ring-2 focus-visible:ring-yellow-300"
        aria-haspopup="dialog"
        aria-expanded={winnerPickerOpen}
        aria-label={tx("sar.cb.endAria")}
      >
        {tx("sar.cb.end")}
      </button>
      <button
        onClick={() => setHidden(true)}
        className="min-h-[56px] rounded-full border border-white/15 px-4 text-xs font-bold uppercase tracking-[0.22em] text-white/70 focus-visible:ring-2 focus-visible:ring-white"
        aria-label={tx("sar.cb.hideAria")}
      >
        {tx("sar.cb.hide")}
      </button>

      {winnerPickerOpen && (
        <div
          className="absolute inset-x-0 bottom-full mb-2 flex flex-wrap justify-center gap-2 px-3"
          role="dialog"
          aria-modal="false"
          aria-label={tx("sar.cb.pickWinnerAria")}
        >
          {(["left", "right", "draw"] as const).map((w) => (
            <button
              key={w}
              onClick={() => {
                onEnd(w);
                setWinnerPickerOpen(false);
              }}
              className="min-h-[56px] rounded-full bg-black/70 px-5 font-bold uppercase tracking-[0.22em] text-white focus-visible:ring-2 focus-visible:ring-white"
              aria-label={w === "draw" ? tx("sar.cb.drawAria") : tx("sar.cb.sideWinsAria", { side: tx(`sar.cb.side.${w}`) })}
            >
              {w === "draw" ? tx("sar.cb.draw") : tx("sar.cb.sideWins", { side: tx(`sar.cb.side.${w}`) })}
            </button>
          ))}
          <button
            ref={winnerCancelRef}
            onClick={() => setWinnerPickerOpen(false)}
            className="min-h-[56px] rounded-full border border-white/20 px-4 text-white focus-visible:ring-2 focus-visible:ring-white"
            aria-label={tx("sar.cb.cancelEndAria")}
          >
            {tx("sar.cb.cancel")}
          </button>
        </div>
      )}
      {resetConfirmOpen && (
        <div
          className="absolute inset-x-0 bottom-full mb-2 flex flex-col items-center gap-2 px-3"
          role="dialog"
          aria-modal="false"
          aria-labelledby="reset-game-title"
          aria-describedby="reset-game-desc"
        >
          <div className="max-w-md rounded-2xl border border-white/15 bg-black/85 p-4 text-center">
            <p id="reset-game-title" className="font-display text-sm font-bold text-white">
              {tx("sar.cb.resetTitle")}
            </p>
            <p id="reset-game-desc" className="mt-1 text-xs text-white/60">
              {tx("sar.cb.resetDesc")}
            </p>
            <div className="mt-3 flex justify-center gap-2">
              <button
                ref={resetCancelRef}
                onClick={() => setResetConfirmOpen(false)}
                className="min-h-[44px] rounded-full border border-white/20 px-4 text-sm font-bold text-white focus-visible:ring-2 focus-visible:ring-white"
                aria-label={tx("sar.cb.cancelResetAria")}
              >
                {tx("sar.cb.cancel")}
              </button>
              <button
                onClick={() => {
                  onReset();
                  setResetConfirmOpen(false);
                }}
                className="min-h-[44px] rounded-full bg-rose-500 px-4 text-sm font-bold text-white focus-visible:ring-2 focus-visible:ring-rose-200"
                aria-label={tx("sar.cb.confirmResetAria")}
              >
                {tx("sar.cb.reset")}
              </button>
            </div>
          </div>
        </div>
      )}
    </footer>
  );
}

/* ───────── Accessible live announcer (score / buzzer / timer) ───────── */
function ArenaLiveAnnouncer({
  leftLabel,
  rightLabel,
  leftScore,
  rightScore,
  remaining,
  status,
}: {
  leftLabel: string;
  rightLabel: string;
  leftScore: number;
  rightScore: number;
  remaining: number;
  status: string;
}) {
  const { t: tx } = useI18n();
  const [scoreMsg, setScoreMsg] = useState("");
  const [buzzerMsg, setBuzzerMsg] = useState("");
  const [timerMsg, setTimerMsg] = useState("");
  const prev = useRef({ leftScore, rightScore, remaining, status });

  useEffect(() => {
    const p = prev.current;
    if (leftScore !== p.leftScore) {
      setScoreMsg(`${leftLabel} ${leftScore}, ${rightLabel} ${rightScore}`);
    } else if (rightScore !== p.rightScore) {
      setScoreMsg(`${rightLabel} ${rightScore}, ${leftLabel} ${leftScore}`);
    }
    // Minute-level timer announcements while running (avoid spam).
    if (status === "running" && remaining !== p.remaining) {
      if (remaining > 0 && remaining % 60 === 0) {
        const m = Math.floor(remaining / 60);
        setTimerMsg(m === 1 ? tx("sar.ann.min.one") : tx("sar.ann.min.other", { m }));
      } else if (remaining === 30 || remaining === 10) {
        setTimerMsg(tx("sar.ann.sec", { s: remaining }));
      }
    }
    if (remaining === 0 && p.remaining !== 0 && status !== "idle") {
      setBuzzerMsg(tx("sar.ann.fullTime"));
    }
    prev.current = { leftScore, rightScore, remaining, status };
  }, [leftLabel, rightLabel, leftScore, rightScore, remaining, status]);

  return (
    <>
      <span className="sr-only" role="status" aria-live="assertive" aria-atomic="true">
        {buzzerMsg}
      </span>
      <span className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {scoreMsg}
      </span>
      <span className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {timerMsg}
      </span>
    </>
  );
}

/* ArenaDigits lives in @/lib/arena-engine — shared with /staff/arena. */

/* ──────────────────────────── RecapStrip ──────────────────────────── */
const RecapStrip = memo(function RecapStrip({
  games,
  onOpen,
}: {
  games: Array<{
    game_number: number;
    left_label: string | null;
    right_label: string | null;
    left_score: number;
    right_score: number;
    winner_side: string | null;
    mvp_name: string | null;
  }>;
  onOpen: (n: number) => void;
}) {
  const { t: tx } = useI18n();
  if (!games || games.length === 0) return null;
  return (
    <div
      className="col-span-full -mt-1 flex items-center gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      role="list"
      aria-label={tx("sar.recap.completedAria")}
    >
      {games.map((g) => {
        const winLeft = g.winner_side === "left";
        const winRight = g.winner_side === "right";
        return (
          <button
            key={g.game_number}
            type="button"
            onClick={() => onOpen(g.game_number)}
            className="shrink-0 rounded-full border border-white/10 bg-black/40 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.14em] text-white/85 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
            aria-label={tx("sar.recap.gameAria", { n: g.game_number, left: g.left_label ?? "A", ls: g.left_score, right: g.right_label ?? "B", rs: g.right_score })}
            role="listitem"
          >
            G{g.game_number} ·{" "}
            <span className={winLeft ? "text-emerald-300" : ""}>
              {(g.left_label ?? "A").slice(0, 3)} {g.left_score}
            </span>
            <span className="mx-1 text-white/40">–</span>
            <span className={winRight ? "text-emerald-300" : ""}>
              {g.right_score} {(g.right_label ?? "B").slice(0, 3)}
            </span>
            {g.mvp_name && <span className="ml-2 text-yellow-300">★</span>}
          </button>
        );
      })}
    </div>
  );
});

/* ──────────────────────── useDialogFocus ────────────────────────
 * Initial focus into the dialog, simple Tab focus trap, restore
 * focus to the previously-focused element on unmount. */
function useDialogFocus<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const prev = (
      typeof document !== "undefined" ? document.activeElement : null
    ) as HTMLElement | null;
    const node = ref.current;
    const SEL =
      'button:not([disabled]),[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
    if (node) {
      const first = node.querySelector<HTMLElement>(SEL);
      (first ?? node).focus();
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Tab" || !node) return;
      const items = Array.from(node.querySelectorAll<HTMLElement>(SEL));
      if (items.length === 0) {
        e.preventDefault();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement as HTMLElement | null;
      if (e.shiftKey && (active === first || !node.contains(active))) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (active === last || !node.contains(active))) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      try {
        prev?.focus?.();
      } catch {
        /* */
      }
    };
  }, []);
  return ref;
}

/* ──────────────────────── PlayerPickerSheet ────────────────────────
 * Mobile-first bottom sheet — big tap targets, keyboard navigable,
 * Skip / Close always present so it never blocks the flow. */
const PlayerPickerSheet = memo(function PlayerPickerSheet({
  title,
  subtitle,
  roster,
  accent,
  mvpHalo,
  onPick,
  onSkip,
  onClose,
}: {
  title: string;
  subtitle?: string;
  roster: Array<{ user_id: string; display_name: string | null; avatar_url: string | null }>;
  accent: string;
  mvpHalo?: boolean;
  onPick: (uid: string) => void;
  onSkip: () => void;
  onClose: () => void;
}) {
  const { t: tx } = useI18n();
  const [tiers, setTiers] = useState<Record<string, DisplayTier>>({});
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  useEffect(() => {
    let alive = true;
    void resolveMembershipTiers(roster.map((r) => r.user_id)).then((t) => {
      if (alive) setTiers(t);
    });
    return () => {
      alive = false;
    };
  }, [roster]);
  const panelRef = useDialogFocus<HTMLDivElement>();
  return (
    <div
      className="absolute inset-0 z-[var(--z-dialog,110)] flex items-end justify-center bg-black/70 p-3 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        className="w-full max-w-2xl rounded-3xl border border-border bg-card p-4 sm:p-6 focus:outline-none"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.28em] text-white/50">Arena</p>
            <h3 className="mt-1 font-display text-xl font-bold text-white">{title}</h3>
            {subtitle && <p className="mt-1 text-sm text-white/60">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={tx("sar.pp.close")}
            className="grid h-10 w-10 place-items-center rounded-full border border-white/15 text-white/80 focus-visible:ring-2 focus-visible:ring-white/60"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <div className="mt-4 grid max-h-[55vh] grid-cols-2 gap-2 overflow-y-auto sm:grid-cols-3">
          {roster.length === 0 && (
            <p className="col-span-full rounded-xl border border-white/10 bg-white/5 p-3 text-center text-sm text-white/60">
              {tx("sar.pp.empty")}
            </p>
          )}
          {roster.map((p) => (
            <button
              key={p.user_id}
              type="button"
              onClick={() => onPick(p.user_id)}
              className={`flex min-h-[64px] items-center gap-2 rounded-2xl border border-white/10 bg-white/5 p-2 text-left text-white hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 ${mvpHalo ? "hover:ring-yellow-300/60" : ""}`}
              style={mvpHalo ? { boxShadow: `inset 0 0 0 1px ${accent}33` } : undefined}
              aria-label={tx("sar.pp.pickAria", { name: p.display_name ?? tx("sar.player.fallback") })}
            >
              <PlayerAvatar
                userId={p.user_id}
                avatarUrl={p.avatar_url}
                displayName={p.display_name ?? tx("sar.player.fallback")}
                size={36}
                tier={tiers[p.user_id] ?? null}
                noOpen
              />
              <span className="truncate text-sm font-semibold">{p.display_name ?? tx("sar.player.fallback")}</span>
            </button>
          ))}
        </div>
        <div className="sticky bottom-0 z-10 -mx-4 -mb-4 sm:-mx-6 sm:-mb-6 mt-4 border-t border-white/10 bg-card/95 px-4 sm:px-6 pt-3 pb-[calc(env(safe-area-inset-bottom,0px)+1rem)] backdrop-blur-md flex justify-end gap-2">
          <button
            type="button"
            onClick={onSkip}
            className="min-h-[44px] rounded-full border border-white/20 px-5 text-sm font-bold text-white focus-visible:ring-2 focus-visible:ring-white/60"
            aria-label={tx("sar.pp.skipAria")}
          >
            {tx("sar.pp.skip")}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] rounded-full px-5 text-sm font-bold text-black"
            style={{ background: accent }}
            aria-label={tx("sar.cb.cancel")}
          >
            {tx("sar.cb.cancel")}
          </button>
        </div>
      </div>
    </div>
  );
});

/* ──────────────────────── GameDetailSheet ──────────────────────── */
const GameDetailSheet = memo(function GameDetailSheet({
  game,
  accent,
  canHost = false,
  finalized = false,
  onClose,
  onEdit,
  onReopen,
}: {
  game: {
    game_number: number;
    left_label: string | null;
    right_label: string | null;
    left_score: number;
    right_score: number;
    mvp_name: string | null;
    goals: Array<{ side: string; scorer_name: string | null; assist_name: string | null }>;
  };
  accent: string;
  canHost?: boolean;
  finalized?: boolean;
  onClose: () => void;
  onEdit?: (patch: {
    left_score?: number;
    right_score?: number;
    winner_side?: "left" | "right" | "draw";
  }) => void;
  onReopen?: (restoreScores: boolean) => void;
}) {
  const { t: tx } = useI18n();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const panelRef = useDialogFocus<HTMLDivElement>();
  const [editing, setEditing] = useState(false);
  const [confirmReopen, setConfirmReopen] = useState(false);
  const [left, setLeft] = useState<number>(Number(game.left_score ?? 0));
  const [right, setRight] = useState<number>(Number(game.right_score ?? 0));
  return (
    <div
      className="absolute inset-0 z-40 grid place-items-center bg-black/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={tx("sar.gd.aria", { n: game.game_number })}
      onClick={onClose}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        className="w-full max-w-md rounded-3xl border border-border bg-card p-5 focus:outline-none"
        onClick={(e) => e.stopPropagation()}
      >
        <p className="text-[10px] font-bold uppercase tracking-[0.28em] text-white/50">
          {tx("sar.gd.record")}
        </p>
        <h3 className="mt-1 font-display text-2xl font-bold text-white">
          {tx("sar.gd.title", {
            n: game.game_number,
            a: game.left_label ?? "A",
            l: game.left_score,
            r: game.right_score,
            b: game.right_label ?? "B",
          })}
        </h3>
        {game.mvp_name && <p className="mt-2 text-sm text-yellow-300">{tx("sar.gd.mvp", { name: game.mvp_name })}</p>}
        <div className="mt-4 space-y-1.5 text-sm text-white/85">
          {game.goals.length === 0 ? (
            <p className="text-white/50">{tx("sar.gd.noGoals")}</p>
          ) : (
            game.goals.map((g, i) => (
              <p key={i}>
                <span className="inline-block w-12 text-[10px] font-bold uppercase tracking-[0.22em] text-white/40">
                  {g.side.toUpperCase()}
                </span>
                ⚽ {g.scorer_name ?? tx("sar.gd.anon")}{" "}
                {g.assist_name && <span className="text-white/60">{tx("sar.gd.assist", { name: g.assist_name })}</span>}
              </p>
            ))
          )}
        </div>

        {canHost && !finalized && editing && (
          <div className="mt-5 rounded-2xl border border-white/15 bg-black/40 p-3">
            <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-white/60">
              {tx("sar.gd.editHead")}
            </p>
            <p className="mt-1 text-[11px] text-white/50">
              {tx("sar.gd.editHint")}
            </p>
            <div className="mt-3 flex items-center justify-center gap-3 text-white">
              <label className="flex items-center gap-2 text-sm">
                <span className="w-16 text-right text-white/70">{game.left_label ?? "A"}</span>
                <input
                  type="number"
                  min={0}
                  value={left}
                  onChange={(e) => setLeft(Math.max(0, Number(e.target.value) || 0))}
                  className="w-16 rounded-lg border border-white/15 bg-black/40 px-2 py-1 text-center text-lg font-bold tabular-nums"
                  aria-label={tx("sar.gd.leftAria")}
                />
              </label>
              <span className="text-white/40">–</span>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="number"
                  min={0}
                  value={right}
                  onChange={(e) => setRight(Math.max(0, Number(e.target.value) || 0))}
                  className="w-16 rounded-lg border border-white/15 bg-black/40 px-2 py-1 text-center text-lg font-bold tabular-nums"
                  aria-label={tx("sar.gd.rightAria")}
                />
                <span className="w-16 text-left text-white/70">{game.right_label ?? "B"}</span>
              </label>
            </div>
            <div className="mt-3 flex justify-end gap-2">
              <button
                onClick={() => setEditing(false)}
                className="min-h-[40px] rounded-full border border-white/20 px-4 text-xs font-bold text-white"
              >
                {tx("sar.gd.cancel")}
              </button>
              <button
                onClick={() => {
                  if (!onEdit) return;
                  const winner_side = left === right ? "draw" : left > right ? "left" : "right";
                  onEdit({ left_score: left, right_score: right, winner_side });
                  setEditing(false);
                }}
                className="min-h-[40px] rounded-full px-4 text-xs font-bold text-black"
                style={{ background: accent }}
              >
                {tx("sar.gd.save")}
              </button>
            </div>
          </div>
        )}

        {canHost && !finalized && confirmReopen && (
          <div className="mt-5 rounded-2xl border border-rose-400/40 bg-rose-950/30 p-3">
            <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-rose-300">
              <AlertTriangle aria-hidden className="mr-1 inline h-3 w-3 align-[-1px]" />{tx("sar.gd.reopenHead", { n: game.game_number })}
            </p>
            <p className="mt-1 text-[12px] text-white/80">
              {tx("sar.gd.reopenBody", { n: game.game_number })}
            </p>
            <div className="mt-3 flex flex-wrap justify-end gap-2">
              <button
                onClick={() => setConfirmReopen(false)}
                className="min-h-[40px] rounded-full border border-white/20 px-4 text-xs font-bold text-white"
              >
                {tx("sar.gd.cancel")}
              </button>
              <button
                onClick={() => onReopen?.(true)}
                className="min-h-[40px] rounded-full border border-white/25 px-4 text-xs font-bold text-white"
              >
                {tx("sar.gd.keep")}
              </button>
              <button
                onClick={() => onReopen?.(false)}
                className="min-h-[40px] rounded-full px-4 text-xs font-bold text-black"
                style={{ background: "#fb7185" }}
              >
                {tx("sar.gd.reset")}
              </button>
            </div>
          </div>
        )}

        <div className="mt-5 flex flex-wrap justify-end gap-2">
          {canHost && !finalized && !editing && !confirmReopen && (
            <>
              <button
                onClick={() => setEditing(true)}
                className="min-h-[44px] rounded-full border border-white/20 px-4 text-xs font-bold uppercase tracking-[0.18em] text-white"
                title={tx("sar.gd.editTip")}
              >
                <Pencil aria-hidden className="mr-1 inline h-3 w-3 align-[-1px]" />{tx("sar.gd.edit")}
              </button>
              <button
                onClick={() => setConfirmReopen(true)}
                className="min-h-[44px] rounded-full border border-rose-400/40 px-4 text-xs font-bold uppercase tracking-[0.18em] text-rose-200"
                title={tx("sar.gd.redoTip")}
              >
                {tx("sar.gd.redo")}
              </button>
            </>
          )}
          {canHost && finalized && (
            <span className="self-center text-[11px] text-white/50">
              {tx("sar.gd.final")}
            </span>
          )}
          <button
            onClick={onClose}
            className="min-h-[44px] rounded-full px-5 text-sm font-bold text-black"
            style={{ background: accent }}
          >
            {tx("sar.gd.close")}
          </button>
        </div>
      </div>
    </div>
  );
});

/* ──────────────────── FinalizeConfirmSheet (Phase C3.7) ────────────────────
 * Host-facing confirmation invoked from the header "Finalize" button or any
 * other persistent control. Surfaces a quick summary + a warning so hosts
 * can finalize anytime — including with zero games recorded. */
const FinalizeConfirmSheet = memo(function FinalizeConfirmSheet({
  summary,
  accent,
  pending = false,
  onCancel,
  onConfirm,
}: {
  summary: { games: number; goals: number; mvpsPending: number };
  accent: string;
  pending?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);
  const panelRef = useDialogFocus<HTMLDivElement>();
  const zero = summary.games === 0;
  return (
    <div
      className="absolute inset-0 z-[var(--z-dialog,110)] grid place-items-center bg-black/80 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Finalize session"
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        className="w-full max-w-md rounded-3xl border border-yellow-400/40 bg-card p-6 focus:outline-none"
      >
        <p className="text-[10px] font-bold uppercase tracking-[0.28em] text-yellow-200">
          Finalize session
        </p>
        <h3 className="mt-1 font-display text-2xl font-bold text-white">
          <Flag aria-hidden className="mr-2 inline h-5 w-5 align-[-3px]" />Bank stats to leaderboards
        </h3>
        <p className="mt-2 text-sm text-white/75">
          {zero
            ? "No games recorded yet — finalize on attendance only?"
            : `${summary.games} game${summary.games === 1 ? "" : "s"} recorded · ${summary.goals} goal${summary.goals === 1 ? "" : "s"}${summary.mvpsPending ? ` · MVPs pending: ${summary.mvpsPending}` : ""}.`}
        </p>
        <p className="mt-3 rounded-xl border border-yellow-400/25 bg-yellow-500/5 p-3 text-[12px] text-yellow-100">
          Finalizing ends scoring and banks stats to the leaderboards. You can't add more games
          after this.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            onClick={onCancel}
            disabled={pending}
            className="min-h-[44px] rounded-full border border-white/20 px-5 text-sm font-bold text-white disabled:opacity-60"
          >
            Cancel
          </button>
          <button
            onClick={onConfirm}
            disabled={pending}
            className="min-h-[44px] rounded-full px-5 text-sm font-bold text-black disabled:opacity-60"
            style={{ background: accent }}
          >
            {pending ? "Finalizing…" : zero ? "Finalize (attendance)" : "Finalize now"}
          </button>
        </div>
      </div>
    </div>
  );
});

/* ──────────────────────── FinalizeSummary ──────────────────────── */
const FinalizeSummary = memo(function FinalizeSummary({
  summary,
  accent,
  isElite,
  onClose,
}: {
  summary: {
    topScorer: { display_name: string; count: number } | null;
    topAssister: { display_name: string; count: number } | null;
    mostMvps: { display_name: string; count: number } | null;
    totalGoals: number;
    gamesPlayed: number;
    perPlayer: Array<{
      user_id: string;
      display_name: string | null;
      avatar_url: string | null;
      goals: number;
      assists: number;
      mvps: number;
    }>;
    softFlags?: Array<{
      user_id: string;
      kind: string;
      value: number;
      games: number;
      sport: string | null;
      note: string;
    }>;
    cricket?: {
      rows: Array<{
        user_id: string;
        display_name: string | null;
        runs: number;
        wickets: number;
        flagged: boolean;
      }>;
      totalRuns: number;
      totalWickets: number;
    } | null;
  };
  accent: string;
  isElite?: boolean;
  onClose: () => void;
}) {
  const share = useCallback(() => {
    const text = summary.topScorer
      ? `🏆 Session results — Top Scorer: ${summary.topScorer.display_name} (${summary.topScorer.count}). ${summary.totalGoals} goals across ${summary.gamesPlayed} games.`
      : `Session finalized — ${summary.totalGoals} goals across ${summary.gamesPlayed} games.`;
    try {
      if (navigator.share) navigator.share({ text }).catch(() => {});
      else if (navigator.clipboard?.writeText)
        navigator.clipboard.writeText(text).then(
          () => toast.success("Summary copied"),
          () => toast.error("Could not copy the summary. Select the text and copy it by hand."),
        );
    } catch {
      /* */
    }
  }, [summary]);
  const panelRef = useDialogFocus<HTMLDivElement>();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div
      className="absolute inset-0 z-[var(--z-dialog,110)] grid place-items-center bg-black/85 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Session summary"
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        className="relative w-full max-w-2xl overflow-hidden rounded-3xl border p-6 focus:outline-none"
        style={{
          borderColor: `${accent}66`,
          background: isElite
            ? "linear-gradient(180deg,#1a1404 0%, #07090a 100%)"
            : "linear-gradient(180deg,#04140d 0%, #06090a 100%)",
        }}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p
              className="text-[10px] font-bold uppercase tracking-[0.28em]"
              style={{ color: accent }}
            >
              Session finalized
            </p>
            <h2 className="mt-1 flex items-center justify-center gap-2 font-display text-3xl font-bold text-white"><Trophy aria-hidden className="h-6 w-6 text-gold" />Match Records</h2>
            <p className="mt-1 text-sm text-white/60">
              These now count on the Top Scorers & Top Assists leaderboards.
            </p>
          </div>
          <button
            onClick={onClose}
            className="grid h-10 w-10 place-items-center rounded-full border border-white/15 text-white/80"
            aria-label="Close summary"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
          {[
            { k: "Top Scorer", v: summary.topScorer, unit: "G" },
            { k: "Top Assists", v: summary.topAssister, unit: "A" },
            { k: "Most MVPs", v: summary.mostMvps, unit: "MVP" },
          ].map((card) => (
            <div key={card.k} className="rounded-2xl border border-white/10 bg-black/40 p-4">
              <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-white/50">
                {card.k}
              </p>
              {card.v ? (
                <>
                  <p className="mt-1 truncate font-display text-lg font-bold text-white">
                    {card.v.display_name}
                  </p>
                  <p className="text-2xl font-bold tabular-nums" style={{ color: accent }}>
                    {card.v.count} <span className="text-xs text-white/50">{card.unit}</span>
                  </p>
                </>
              ) : (
                <p className="mt-1 text-sm text-white/40">No entries</p>
              )}
            </div>
          ))}
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 text-center">
          <div className="rounded-xl border border-white/10 bg-black/30 p-3">
            <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-white/50">
              Total goals
            </p>
            <p className="font-display text-2xl font-bold text-white tabular-nums">
              {summary.totalGoals}
            </p>
          </div>
          <div className="rounded-xl border border-white/10 bg-black/30 p-3">
            <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-white/50">
              Games played
            </p>
            <p className="font-display text-2xl font-bold text-white tabular-nums">
              {summary.gamesPlayed}
            </p>
          </div>
        </div>

        {summary.perPlayer.length > 0 && (
          <div className="mt-4 max-h-48 overflow-y-auto rounded-xl border border-white/10">
            <table className="w-full text-left text-sm text-white/80">
              <thead className="sticky top-0 bg-black/60 text-[10px] uppercase tracking-[0.22em] text-white/50">
                <tr>
                  <th className="px-3 py-2">Player</th>
                  <th className="px-2 py-2 text-right">G</th>
                  <th className="px-2 py-2 text-right">A</th>
                  <th className="px-2 py-2 text-right">MVP</th>
                </tr>
              </thead>
              <tbody>
                {summary.perPlayer.map((p) => (
                  <tr key={p.user_id} className="border-t border-white/5">
                    <td className="truncate px-3 py-1.5">{p.display_name ?? "Player"}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums">{p.goals}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums">{p.assists}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums">{p.mvps}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {summary.cricket && (
          <div className="mt-4 rounded-2xl border border-amber-400/30 bg-amber-500/5 p-4">
            <div className="flex items-center justify-between">
              <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-amber-300">
                🏏 Cricket Summary
              </p>
              <p className="text-xs text-white/60 tabular-nums">
                {summary.cricket.totalRuns} R · {summary.cricket.totalWickets} W
              </p>
            </div>
            <div className="mt-3 max-h-44 overflow-y-auto rounded-lg border border-white/10">
              <table className="w-full text-left text-sm text-white/85">
                <thead className="sticky top-0 bg-black/60 text-[10px] uppercase tracking-[0.22em] text-white/50">
                  <tr>
                    <th className="px-3 py-2">Player</th>
                    <th className="px-2 py-2 text-right">R</th>
                    <th className="px-2 py-2 text-right">W</th>
                    <th className="px-2 py-2 text-right">Flag</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.cricket.rows.map((r) => (
                    <tr key={r.user_id} className="border-t border-white/5">
                      <td className="truncate px-3 py-1.5">{r.display_name ?? "Player"}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums">{r.runs}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums">{r.wickets}</td>
                      <td className="px-2 py-1.5 text-right">
                        {r.flagged ? (
                          <span className="rounded-full border border-amber-400/40 px-1.5 py-0.5 text-[10px] text-amber-300">
                            soft-flag
                          </span>
                        ) : (
                          <span className="text-white/30">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {summary.softFlags && summary.softFlags.length > 0 && (
          <div className="mt-3 rounded-xl border border-amber-400/30 bg-amber-500/5 p-3 text-xs text-amber-200">
            <p className="font-bold uppercase tracking-[0.22em] text-amber-300">Soft-flag review</p>
            <ul className="mt-2 space-y-1">
              {summary.softFlags.map((f, i) => (
                <li key={i} className="truncate">
                  • {f.note} <span className="text-amber-200/60">({f.kind})</span>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-[10px] text-amber-200/70">
              Recorded for review — does not block leaderboard credit.
            </p>
          </div>
        )}

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={share}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-white/20 px-4 text-sm font-bold text-white focus-visible:ring-2"
            aria-label="Share session summary"
          >
            <Share2 className="h-4 w-4" /> Share
          </button>
          <button
            onClick={onClose}
            className="min-h-[44px] rounded-full px-5 text-sm font-bold text-black"
            style={{ background: accent }}
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
});
