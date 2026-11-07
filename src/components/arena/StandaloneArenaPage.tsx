/**
 * ILWIR ARENA — Standalone /staff/arena (session-independent).
 *
 * A self-contained timer + scoreboard "app" with NO session attached:
 *   • no session_id, no roster, no realtime sync, no server dependency
 *   • all state is LOCAL (React state, persisted to localStorage)
 *   • reuses the SAME engine as the session arena: fmt / ensureAC /
 *     fireBuzzer / ArenaDigits from @/lib/arena-engine, and the same
 *     useArenaAnnouncer hook — no duplication of clock/buzzer logic.
 *   • 100% offline at runtime — zero network calls in the interaction path
 *     once the page has loaded.
 *
 * Public /arena imports this component with no staff role check. The legacy
 * /staff/arena route enforces staff permission at the route boundary.
 */
import { Link } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Maximize2,
  Minimize2,
  Volume2,
  VolumeX,
  X,
  Minus,
  Plus,
  RotateCcw,
  Megaphone,
  MicOff,
  Bell,
  MoreHorizontal,
  ChevronLeft,
} from "lucide-react";
import {
  fmt,
  ensureAC,
  fireBuzzer,
  ArenaDigits,
  ArenaTeamName,
  ArenaScoreNumber,
  ArenaMotionStyles,
  ArenaMeshBackdrop,
  ArenaMonogram,
  ArenaAccentBar,
  ArenaScoreGlow,
  ArenaIgnitionWipe,
  ArenaPillarQuote,
  type BuzzerKind,
} from "@/lib/arena-engine";
import {
  useArenaAnnouncer,
  loadAnnouncerEnabled,
  saveAnnouncerEnabled,
} from "@/hooks/use-arena-announcer";
import { useMotionPreference } from "@/hooks/use-motion-preference";
import { warmPublicArenaOffline } from "@/lib/arena-offline";

/* ─────────────────────────────── storage ─────────────────────────────── */
const LS_KEY = "ilwir.staff-arena.v1";

type ArenaLocalEvent = { kind: "goal" | "score correction" | "foul" | "red card"; side: "left" | "right"; before: number; after: number; game: number; at: number };

type StaffArenaState = {
  leftName: string;
  leftColor: string;
  leftScore: number;
  rightName: string;
  rightColor: string;
  rightScore: number;
  leftFouls: number;
  rightFouls: number;
  leftReds: number;
  rightReds: number;
  history: ArenaLocalEvent[]; // Local scoreboard only, never an official record
  duration: number; // seconds
  game: number;
  buzzer: BuzzerKind;
  soundOn: boolean;
  volume: number;
};

const DEFAULT_STATE: StaffArenaState = {
  leftName: "Team A",
  leftColor: "#22d3ee",
  leftScore: 0,
  rightName: "Team B",
  rightColor: "#f472b6",
  rightScore: 0,
  leftFouls: 0,
  rightFouls: 0,
  leftReds: 0,
  rightReds: 0,
  history: [],
  duration: 7 * 60,
  game: 1,
  buzzer: "siren",
  soundOn: true,
  volume: 0.7,
};

function loadState(): StaffArenaState {
  if (typeof window === "undefined") return DEFAULT_STATE;
  try {
    const raw = window.localStorage.getItem(LS_KEY);
    if (!raw) return DEFAULT_STATE;
    const saved = JSON.parse(raw) as Partial<StaffArenaState>;
    return { ...DEFAULT_STATE, ...saved, history: Array.isArray(saved.history) ? saved.history.slice(-100) : [] };
  } catch {
    return DEFAULT_STATE;
  }
}
function saveState(s: StaffArenaState) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LS_KEY, JSON.stringify(s));
  } catch {
    /* noop */
  }
}

const PRESETS = [
  30,
  60,
  3 * 60,
  5 * 60,
  7 * 60,
  10 * 60,
  15 * 60,
  20 * 60,
  30 * 60,
  45 * 60,
  60 * 60,
];
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/* ─────────────────────────────── component ─────────────────────────────── */
export function StandaloneArenaPage() {
  const [s, setS] = useState<StaffArenaState>(() => loadState());
  const { reduced: reducedMotion } = useMotionPreference();
  const [offlineStatus, setOfflineStatus] = useState<"ready" | "unsupported" | "failed" | "warming">("warming");
  useEffect(() => {
    void warmPublicArenaOffline().then(setOfflineStatus);
  }, []);
  useEffect(() => {
    saveState(s);
  }, [s]);

  const patch = useCallback((p: Partial<StaffArenaState>) => setS((cur) => ({ ...cur, ...p })), []);

  // Timer engine — local only.
  const [running, setRunning] = useState(false);
  const [remaining, setRemaining] = useState(s.duration);
  const endAtRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);

  // Announcer
  const [announcerOn, setAnnouncerOn] = useState<boolean>(() => loadAnnouncerEnabled());
  const announcer = useArenaAnnouncer({ enabled: announcerOn, muted: !s.soundOn });
  const welcomedRef = useRef(false);
  useEffect(() => {
    if (!announcerOn || welcomedRef.current) return;
    if (!announcer.ready) return;
    welcomedRef.current = true;
    announcer.speak("Welcome to ILWIR Arena. Let's play.", {
      priority: "low",
      dedupeKey: "welcome",
    });
  }, [announcerOn, announcer]);

  // Reset the displayed clock whenever duration changes and we're not running.
  useEffect(() => {
    if (!running) setRemaining(s.duration);
  }, [s.duration, running]);

  // Tick loop
  useEffect(() => {
    if (!running) return;
    const loop = () => {
      const end = endAtRef.current ?? 0;
      const left = Math.max(0, Math.round((end - Date.now()) / 1000));
      setRemaining(left);
      if (left <= 0) {
        setRunning(false);
        endAtRef.current = null;
        try {
          fireBuzzer(s.buzzer, s.soundOn ? s.volume : 0);
        } catch {
          /* noop */
        }
        const winner =
          s.leftScore === s.rightScore
            ? "It's a draw"
            : `${s.leftScore > s.rightScore ? s.leftName : s.rightName} wins`;
        announcer.speak(
          `Full time. ${winner}, ${Math.max(s.leftScore, s.rightScore)} to ${Math.min(s.leftScore, s.rightScore)}.`,
          { priority: "high", dedupeKey: `ft-${s.game}` },
        );
        return;
      }
      rafRef.current = window.setTimeout(loop, 250) as unknown as number;
    };
    loop();
    return () => {
      if (rafRef.current) window.clearTimeout(rafRef.current);
      rafRef.current = null;
    };
  }, [
    running,
    s.buzzer,
    s.soundOn,
    s.volume,
    s.leftScore,
    s.rightScore,
    s.leftName,
    s.rightName,
    s.game,
    announcer,
  ]);

  const start = useCallback(() => {
    ensureAC();
    if (remaining <= 0) setRemaining(s.duration);
    endAtRef.current = Date.now() + (remaining > 0 ? remaining : s.duration) * 1000;
    setRunning(true);
  }, [remaining, s.duration]);
  const pause = useCallback(() => {
    if (!endAtRef.current) return;
    setRemaining(Math.max(0, Math.round((endAtRef.current - Date.now()) / 1000)));
    endAtRef.current = null;
    setRunning(false);
  }, []);
  const reset = useCallback(() => {
    setRunning(false);
    endAtRef.current = null;
    setRemaining(s.duration);
  }, [s.duration]);

  const bumpScore = (side: "left" | "right", delta: number) => {
    ensureAC();
    setS((cur) => {
      const key = side === "left" ? "leftScore" : "rightScore";
      const nextVal = Math.max(0, cur[key] + delta);
      const next = { ...cur, [key]: nextVal, history: nextVal === cur[key] ? cur.history : [...cur.history.slice(-99), { kind: delta > 0 ? "goal" : "score correction", side, before: cur[key], after: nextVal, game: cur.game, at: Date.now() }] as ArenaLocalEvent[] };
      if (delta > 0) {
        announcer.speak(`${side === "left" ? cur.leftName : cur.rightName} scores!`, {
          priority: "high",
          dedupeKey: `score-${side}-${nextVal}`,
        });
      }
      return next;
    });
  };

  const recordLocalEvent = (side: "left" | "right", kind: "foul" | "red card") => {
    setS((cur) => {
      const key = kind === "foul" ? (side === "left" ? "leftFouls" : "rightFouls") : (side === "left" ? "leftReds" : "rightReds");
      const nextVal = cur[key] + 1;
      return { ...cur, [key]: nextVal, history: [...cur.history.slice(-99), { kind, side, before: cur[key], after: nextVal, game: cur.game, at: Date.now() }] };
    });
  };
  const undoLocalEvent = () => setS((cur) => {
    const event = cur.history.at(-1);
    if (!event || event.game !== cur.game) return cur;
    const key = event.kind === "foul" ? (event.side === "left" ? "leftFouls" : "rightFouls") : event.kind === "red card" ? (event.side === "left" ? "leftReds" : "rightReds") : event.side === "left" ? "leftScore" : "rightScore";
    return { ...cur, [key]: event.before, history: cur.history.slice(0, -1) };
  });

  const setDuration = (sec: number) => patch({ duration: clamp(sec, 30, 3600) });
  const bumpDuration = (delta: number) => setDuration(s.duration + delta);
  const nextGame = () => {
    reset();
    patch({ game: s.game + 1, leftScore: 0, rightScore: 0, leftFouls: 0, rightFouls: 0, leftReds: 0, rightReds: 0, history: [] });
    announcer.speak(`Game ${s.game + 1}. Let's play.`, {
      priority: "high",
      dedupeKey: `g-${s.game + 1}`,
    });
  };

  // Fullscreen
  const rootRef = useRef<HTMLDivElement>(null);
  const [fs, setFs] = useState(false);
  useEffect(() => {
    const on = () => setFs(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", on);
    return () => document.removeEventListener("fullscreenchange", on);
  }, []);
  const toggleFs = () => {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else {
      rootRef.current?.requestFullscreen().catch(() => {});
    }
  };

  // Wake lock (best effort)
  useEffect(() => {
    let wl: any = null;
    let cancelled = false;
    (async () => {
      try {
        wl = await navigator.wakeLock?.request?.("screen");
      } catch {
        /* noop */
      }
    })();
    const onVis = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        wl = await navigator.wakeLock?.request?.("screen");
      } catch {
        /* noop */
      }
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVis);
      try {
        wl?.release?.();
      } catch {
        /* noop */
      }
      void cancelled;
    };
  }, []);

  const toggleAnnouncer = () => {
    const next = !announcerOn;
    setAnnouncerOn(next);
    saveAnnouncerEnabled(next);
    if (!next) announcer.cancel();
  };

  const teamCol = (color: string, name: string, score: number, side: "left" | "right") => (
    <div
      role="status"
      aria-live="polite"
      aria-atomic="true"
      className={`relative order-2 flex min-w-0 flex-col items-center justify-center gap-2 overflow-hidden rounded-3xl p-2 ring-1 ring-amber-400/20 sm:p-5 xl:p-7 lg:order-none landscape:order-none ${side === "left" ? "order-2" : "order-3"}`}
      style={{
        background: `linear-gradient(180deg, ${color}22, ${color}0a)`,
        // Container query context: the shared ArenaScoreNumber sizes itself
        // against THIS column so a 3-digit score can never overflow into
        // the center clock — no matter how narrow the cell gets.
        containerType: "inline-size",
      }}
    >
      {/* Ambient breathing team-color accent bar (reduced-motion safe). */}
      <ArenaAccentBar color={color} reducedMotion={reducedMotion} />
      {/* Name row — editable input on top, degraded display below matches
          the session Arena for pixel-parity between the two arenas. */}
      <input
        aria-label={`${side} team name`}
        value={name}
        onChange={(e) =>
          patch(side === "left" ? { leftName: e.target.value } : { rightName: e.target.value })
        }
        className="w-full bg-transparent text-center text-[clamp(14px,2.2vw,22px)] font-bold uppercase tracking-[0.24em] text-white/90 outline-none focus-visible:ring-2 focus-visible:ring-white/40 rounded-md"
        maxLength={16}
      />
      <ArenaTeamName name={name} color={color} />
      <div className="relative w-full">
        <ArenaScoreGlow color={color} scoreKey={score} reducedMotion={reducedMotion} />
        <ArenaScoreNumber value={score} color="#ffbf36" />
      </div>
      <div role="group" aria-label={`${name} score controls`} className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => bumpScore(side, -1)}
          aria-label={`Decrease ${name} score`}
          className="grid h-11 w-11 place-items-center rounded-full bg-white/10 text-white ring-1 ring-white/15 hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
        >
          <Minus className="h-6 w-6" aria-hidden />
        </button>
        <button
          type="button"
          onClick={() => bumpScore(side, +1)}
          aria-label={`Increase ${name} score`}
          className="grid h-11 w-11 place-items-center rounded-full text-black font-black ring-1 ring-white/20 hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
          style={{ background: color }}
        >
          <Plus className="h-6 w-6" aria-hidden />
        </button>
        <input
          type="color"
          aria-label={`${name} color`}
          value={color}
          onChange={(e) =>
            patch(side === "left" ? { leftColor: e.target.value } : { rightColor: e.target.value })
          }
          className="h-9 w-9 cursor-pointer rounded-full border border-white/20 bg-transparent p-0"
        />
      </div>
      <div role="group" aria-label={`${name} foul and card controls`} className="flex flex-wrap justify-center gap-1.5">
        <button type="button" onClick={() => recordLocalEvent(side, "foul")} className="min-h-11 rounded-xl border border-amber-400/25 bg-amber-300/10 px-2.5 py-2 text-[11px] font-bold text-amber-100 focus-visible:ring-2 focus-visible:ring-amber-300" aria-label={`Record foul for ${name}`}>
          Fouls {s[side === "left" ? "leftFouls" : "rightFouls"]}
        </button>
        <button type="button" onClick={() => recordLocalEvent(side, "red card")} className="min-h-11 rounded-xl border border-red-500/35 bg-red-500/10 px-2.5 py-2 text-[11px] font-bold text-red-200 focus-visible:ring-2 focus-visible:ring-red-300" aria-label={`Record red card for ${name}`}>
          Red {s[side === "left" ? "leftReds" : "rightReds"]}
        </button>
      </div>
    </div>
  );

  return (
    <div
      ref={rootRef}
      className="fixed inset-0 z-[60] flex flex-col overflow-x-hidden overflow-y-auto overscroll-contain bg-black text-white select-none"
    >
      {/* PASS 2 — shared motion styles + luxe mesh backdrop + one-shot
          ignition wipe on Start (deduped by game count). */}
      <ArenaMotionStyles />
      <ArenaMeshBackdrop
        leftColor={s.leftColor}
        rightColor={s.rightColor}
        reducedMotion={reducedMotion}
      />
      <ArenaIgnitionWipe
        triggerKey={running ? s.game : null}
        color={s.leftColor}
        reducedMotion={reducedMotion}
        soundOn={s.soundOn}
        volume={s.volume}
      />
      {/* Header */}
      <header className="flex items-center gap-2 px-3 py-2 sm:px-5">
        <Link
          to="/"
          className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white/10 px-3 text-xs font-bold uppercase tracking-[0.2em] text-white/85 hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
          aria-label="Close arena"
        >
          <X className="h-4 w-4" aria-hidden /> Close
        </Link>
        <div className="ml-2 text-[11px] font-bold uppercase tracking-[0.28em] text-white/60">
          ILWIR Arena · Game {s.game}
        </div>
        <div className="ml-auto flex items-center gap-2">
          <span
            role="status"
            aria-live="polite"
            className="hidden sm:inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.22em] text-emerald-200 ring-1 ring-emerald-400/40"
            title="Standalone — runs 100% locally, no network required"
          >
            {offlineStatus === "ready" ? "Offline shell prepared" : offlineStatus === "warming" ? "Preparing offline" : "Local timer · cache unavailable"}
          </span>
          {/* Secondary controls — collapse behind ⋯ on portrait mobile to
              match /sessions/$id/arena. Fullscreen stays visible. */}
          <div className="hidden sm:flex items-center gap-2">
            <button
              type="button"
              onClick={toggleAnnouncer}
              aria-pressed={announcerOn}
              aria-label={announcerOn ? "Turn announcer off" : "Turn announcer on"}
              className="grid h-9 w-9 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
              title={announcerOn ? "Announcer on" : "Announcer off"}
            >
              {announcerOn ? (
                <Megaphone className="h-4 w-4" aria-hidden />
              ) : (
                <MicOff className="h-4 w-4" aria-hidden />
              )}
            </button>
            <button
              type="button"
              onClick={() => patch({ soundOn: !s.soundOn })}
              aria-pressed={s.soundOn}
              aria-label={s.soundOn ? "Mute sound" : "Unmute sound"}
              className="grid h-9 w-9 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
            >
              {s.soundOn ? (
                <Volume2 className="h-4 w-4" aria-hidden />
              ) : (
                <VolumeX className="h-4 w-4" aria-hidden />
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                ensureAC();
                fireBuzzer(s.buzzer, s.soundOn ? s.volume : 0);
              }}
              className="grid h-9 w-9 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
              aria-label="Test buzzer"
              title="Test buzzer"
            >
              <Bell className="h-4 w-4" aria-hidden />
            </button>
          </div>
          {/* Mobile overflow — native <details> for zero-dep popover.
              Keyboard: Enter/Space on <summary> toggles; Esc closes when open. */}
          <details
            className="relative sm:hidden"
            onKeyDown={(e) => {
              if (e.key === "Escape" && (e.currentTarget as HTMLDetailsElement).open) {
                (e.currentTarget as HTMLDetailsElement).open = false;
              }
            }}
          >
            <summary
              aria-label="More controls"
              aria-haspopup="menu"
              aria-controls="staff-arena-overflow-menu"
              className="grid h-9 w-9 cursor-pointer list-none place-items-center rounded-full bg-white/10 text-white hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 [&::-webkit-details-marker]:hidden"
            >
              <MoreHorizontal className="h-4 w-4" aria-hidden />
            </summary>
            <div
              id="staff-arena-overflow-menu"
              role="menu"
              aria-label="More arena controls"
              className="absolute right-0 z-50 mt-2 flex w-56 flex-col gap-1 rounded-2xl border border-white/15 bg-black/85 p-2 shadow-2xl backdrop-blur-md"
            >
              <button
                type="button"
                onClick={toggleAnnouncer}
                aria-pressed={announcerOn}
                role="menuitem"
                className="flex items-center gap-2 rounded-xl px-3 py-2 text-left text-sm text-white/90 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
              >
                {announcerOn ? (
                  <Megaphone className="h-4 w-4" aria-hidden />
                ) : (
                  <MicOff className="h-4 w-4" aria-hidden />
                )}
                {announcerOn ? "Announcer on" : "Announcer off"}
              </button>
              <button
                type="button"
                onClick={() => patch({ soundOn: !s.soundOn })}
                aria-pressed={s.soundOn}
                role="menuitem"
                className="flex items-center gap-2 rounded-xl px-3 py-2 text-left text-sm text-white/90 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
              >
                {s.soundOn ? (
                  <Volume2 className="h-4 w-4" aria-hidden />
                ) : (
                  <VolumeX className="h-4 w-4" aria-hidden />
                )}
                {s.soundOn ? "Mute sound" : "Unmute sound"}
              </button>
              <button
                type="button"
                onClick={() => {
                  ensureAC();
                  fireBuzzer(s.buzzer, s.soundOn ? s.volume : 0);
                }}
                role="menuitem"
                className="flex items-center gap-2 rounded-xl px-3 py-2 text-left text-sm text-white/90 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
              >
                <Bell className="h-4 w-4" aria-hidden /> Test buzzer
              </button>
            </div>
          </details>
          <button
            type="button"
            onClick={toggleFs}
            className="grid h-9 w-9 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
            aria-label={fs ? "Exit fullscreen" : "Enter fullscreen"}
          >
            {fs ? (
              <Minimize2 className="h-4 w-4" aria-hidden />
            ) : (
              <Maximize2 className="h-4 w-4" aria-hidden />
            )}
          </button>
        </div>
      </header>

      {/* Portrait-mobile floating Back — mirrors /sessions/$id/arena so the
          exit affordance is always thumb-reachable, not hidden in the header. */}
      <Link
        to="/"
        aria-label="Back to home"
        className="fixed bottom-3 left-3 z-40 inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-black/60 px-3 py-2 text-xs font-bold uppercase tracking-[0.18em] text-white backdrop-blur-md shadow-lg sm:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
      >
        <ChevronLeft className="h-4 w-4" aria-hidden /> Back
      </Link>

      {/* Main grid: clock centered, score columns flanking */}
      <main
        className="grid flex-1 min-h-[260px] grid-cols-2 items-center gap-3 px-3 pb-3 sm:px-6 sm:pb-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)_minmax(0,1fr)] lg:gap-6 landscape:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)_minmax(0,1fr)] landscape:gap-3 xl:px-10 xl:pb-8"
        style={{
          paddingLeft: "max(0.75rem, env(safe-area-inset-left))",
          paddingRight: "max(0.75rem, env(safe-area-inset-right))",
          paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))",
        }}
      >
        {teamCol(s.leftColor, s.leftName, s.leftScore, "left")}

        <div
          tabIndex={0}
          role="timer"
          aria-atomic="true"
          aria-label={`Time remaining ${fmt(remaining)}`}
          className="relative order-1 col-span-2 flex min-w-0 flex-col items-center justify-center gap-3 rounded-3xl px-1 py-2 font-black tabular-nums leading-none tracking-tight text-[#ff564d] drop-shadow-[0_0_20px_rgba(239,68,68,0.2)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 lg:order-none lg:col-span-1 landscape:order-none landscape:col-span-1"
        >
          {/* Static ghosted ILWIR monogram behind the clock. */}
          <ArenaMonogram />
          <ArenaDigits seconds={remaining} />
          {/* Pillar-tagged rotator — only when NOT running (HARD RULE:
              nothing rotates during live play). Seeded by game number. */}
          {!running && (
            <ArenaPillarQuote gameNumber={s.game} status="idle" reducedMotion={reducedMotion} />
          )}
          <div className="flex flex-wrap items-center justify-center gap-2 text-white">
            {running ? (
              <button
                type="button"
                onClick={pause}
                className="rounded-full bg-white text-black px-5 py-2 text-sm font-black uppercase tracking-[0.28em] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
              >
                Pause
              </button>
            ) : (
              <button
                type="button"
                onClick={start}
                className="rounded-full bg-emerald-400 text-black px-6 py-2 text-sm font-black uppercase tracking-[0.28em] hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-200"
              >
                Start
              </button>
            )}
            <button
              type="button"
              onClick={reset}
              className="inline-flex items-center gap-1 rounded-full bg-white/10 px-4 py-2 text-xs font-bold uppercase tracking-[0.24em] text-white/85 hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
              aria-label="Reset clock"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden /> Reset
            </button>
            <button
              type="button"
              onClick={nextGame}
              className="min-h-11 rounded-full bg-white/10 px-3 py-2 text-xs font-bold uppercase tracking-[0.12em] text-white/85 hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
            >
              Next game
            </button>
            <button type="button" onClick={undoLocalEvent} disabled={!s.history.length} className="min-h-11 rounded-full border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-xs font-bold uppercase tracking-wide text-amber-100 disabled:opacity-40" aria-label="Undo last local goal, foul or red card">Undo play</button>
          </div>
        </div>

        {teamCol(s.rightColor, s.rightName, s.rightScore, "right")}
      </main>

      {/* Consolidated timer control cluster */}
      <footer className="shrink-0 border-t border-white/10 bg-black/60 px-2 py-2 sm:px-6 sm:py-4">
        <div className="mx-auto flex max-w-4xl flex-col items-center gap-3">
          <div className="text-[10px] font-bold uppercase tracking-[0.32em] text-white/50">
            Game length
          </div>
          <div role="toolbar" aria-label="Game length steppers" className="flex max-w-full items-center justify-center gap-1 sm:gap-2">
            <button
              type="button"
              onClick={() => bumpDuration(-60)}
              aria-label="Decrease game length by 1 minute"
              className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white/10 text-white hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
            >
              <Minus className="h-5 w-5" aria-hidden />
              <span className="sr-only">−1 min</span>
              <span
                aria-hidden
                className="text-[9px] font-bold uppercase tracking-widest text-white/50 -mt-0.5"
              >
                1m
              </span>
            </button>
            <button
              type="button"
              onClick={() => bumpDuration(-10)}
              aria-label="Decrease game length by 10 seconds"
              className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white/10 text-white hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
            >
              <Minus className="h-4 w-4" aria-hidden />
              <span
                aria-hidden
                className="text-[9px] font-bold uppercase tracking-widest text-white/50 -mt-0.5"
              >
                10s
              </span>
            </button>
            <div
              className="min-w-[9ch] text-center font-black tabular-nums"
              style={{ fontSize: "clamp(30px, 6vw, 56px)" }}
              aria-label={`Selected game length ${fmt(s.duration)}`}
            >
              {fmt(s.duration)}
            </div>
            <button
              type="button"
              onClick={() => bumpDuration(+10)}
              aria-label="Increase game length by 10 seconds"
              className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white/10 text-white hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
            >
              <Plus className="h-4 w-4" aria-hidden />
              <span
                aria-hidden
                className="text-[9px] font-bold uppercase tracking-widest text-white/50 -mt-0.5"
              >
                10s
              </span>
            </button>
            <button
              type="button"
              onClick={() => bumpDuration(+60)}
              aria-label="Increase game length by 1 minute"
              className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white/10 text-white hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
            >
              <Plus className="h-5 w-5" aria-hidden />
              <span
                aria-hidden
                className="text-[9px] font-bold uppercase tracking-widest text-white/50 -mt-0.5"
              >
                1m
              </span>
            </button>
          </div>
          <div
            role="group"
            aria-label="Game length presets"
            className="flex flex-wrap items-center justify-center gap-2"
          >
            {PRESETS.map((sec) => {
              const active = sec === s.duration;
              return (
                <button
                  key={sec}
                  type="button"
                  onClick={() => setDuration(sec)}
                  aria-pressed={active}
                  className={`min-h-[40px] rounded-full px-3.5 text-xs font-bold uppercase tracking-[0.22em] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 ${
                    active
                      ? "bg-emerald-400 text-black shadow-[0_6px_20px_-6px_rgba(52,211,153,0.6)]"
                      : "bg-white/10 text-white/85 hover:bg-white/20"
                  }`}
                >
                  {fmt(sec)}
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-3 pt-1">
            <label className="text-[10px] font-bold uppercase tracking-[0.28em] text-white/50">
              Buzzer
            </label>
            <select
              value={s.buzzer}
              onChange={(e) => patch({ buzzer: e.target.value as BuzzerKind })}
              className="rounded-full bg-white/10 px-3 py-1.5 text-xs font-bold uppercase tracking-[0.2em] text-white/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
              aria-label="Buzzer sound"
            >
              <option value="siren">Siren</option>
              <option value="horn">Horn</option>
              <option value="whistle">Whistle</option>
              <option value="chime">Chime</option>
            </select>
            <label className="text-[10px] font-bold uppercase tracking-[0.28em] text-white/50">
              Volume
            </label>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={s.volume}
              onChange={(e) => patch({ volume: Number(e.target.value) })}
              aria-label="Buzzer volume"
              className="w-32 accent-emerald-400"
            />
          </div>
        </div>
      </footer>
    </div>
  );
}
