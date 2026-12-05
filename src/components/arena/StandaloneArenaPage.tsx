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
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Maximize2,
  Minimize2,
  Volume2,
  VolumeX,
  X,
  Minus,
  Plus,
  RotateCcw,
  Play,
  Pause,
  SlidersHorizontal,
  Share2,
  ClipboardCopy,
  CheckCircle2,
  Pencil,
  Megaphone,
  MicOff,
  Bell,
  MoreHorizontal,
  Trash2,
  ChevronDown,
} from "lucide-react";
import {
  fmt,
  ensureAC,
  fireBuzzer,
  fireFullTimeBuzzer,
  FULL_TIME_BUZZER_DURATION_MS,
  fireCountdownBeep,
  ArenaDigits,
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
import ilwirLogo from "@/assets/ilwir-sports-logo.png";
import { arenaDeadline, arenaSecondsRemaining, boundedArenaDuration, adjustLocalPenalty, undoLastArenaEvent, type ArenaLocalEvent } from "@/lib/arena-local-events";
import { crossedArenaMilestone, arenaMilestoneKey, type ArenaMilestone } from "@/lib/arena-milestone";
import {
  addArenaPlayer, renameArenaPlayer, removeArenaPlayer, recordArenaGoal,
  correctArenaScore, removeArenaGoal, assignArenaGoal, arenaTopScorers,
  isArenaGoal, isArenaPlayer, MAX_ARENA_GOALS_PER_GAME,
  MAX_ARENA_PLAYERS_PER_TEAM, type ArenaGoal, type ArenaPlayer,
} from "@/lib/arena-player-goals";
import { ArenaPlayerGoalsPanel } from "@/components/arena/ArenaPlayerGoalsPanel";
import QRCode from "qrcode";
import { useI18n } from "@/lib/i18n";
import { captureArenaGame, upsertArenaGame, removeArenaGame, visibleArenaGames, restoreArenaGame, arenaStandings, isArenaGameRecord, type ArenaGameRecord } from "@/lib/arena-series";

/* ─────────────────────────────── storage ─────────────────────────────── */
const LS_KEY = "ilwir.staff-arena.v1";
const LS_ARCHIVE_KEY = "ilwir.arena.finished-series.v1";
const ARENA_PLAY_URL = "https://ilwirsports.app/play";
type ArenaArchive = { finishedAt: number; games: ArenaGameRecord[] };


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
  leftPlayers: ArenaPlayer[];
  rightPlayers: ArenaPlayer[];
  goals: ArenaGoal[]; // Attributed + unassigned goals for the current game.
  gameRecords: ArenaGameRecord[]; // Completed and suspended games; persists offline
  hideEmptyCurrentRecord: boolean; // Deleted active slot must not reappear as an empty result
  gameCompleted: boolean;
  seriesFinalized: boolean;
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
  leftPlayers: [],
  rightPlayers: [],
  goals: [],
  gameRecords: [],
  hideEmptyCurrentRecord: false,
  gameCompleted: false,
  seriesFinalized: false,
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
    return { ...DEFAULT_STATE, ...saved,
      history: Array.isArray(saved.history) ? saved.history.slice(-100) : [],
      leftPlayers: Array.isArray(saved.leftPlayers) ? saved.leftPlayers.filter(isArenaPlayer).slice(0, MAX_ARENA_PLAYERS_PER_TEAM) : [],
      rightPlayers: Array.isArray(saved.rightPlayers) ? saved.rightPlayers.filter(isArenaPlayer).slice(0, MAX_ARENA_PLAYERS_PER_TEAM) : [],
      goals: Array.isArray(saved.goals) ? saved.goals.filter(isArenaGoal).slice(0, MAX_ARENA_GOALS_PER_GAME) : [],
      gameRecords: Array.isArray(saved.gameRecords) ? saved.gameRecords.filter(isArenaGameRecord) : [],
      hideEmptyCurrentRecord: saved.hideEmptyCurrentRecord === true,
      gameCompleted: saved.gameCompleted === true,
      seriesFinalized: saved.seriesFinalized === true,
    };
  } catch {
    return DEFAULT_STATE;
  }
}
function loadArchive(): ArenaArchive[] {
  if (typeof window === "undefined") return [];
  try {
    const data = JSON.parse(window.localStorage.getItem(LS_ARCHIVE_KEY) ?? "[]");
    return Array.isArray(data)
      ? data.filter((value: unknown): value is ArenaArchive => {
          if (!value || typeof value !== "object") return false;
          const item = value as Partial<ArenaArchive>;
          return typeof item.finishedAt === "number" &&
            Number.isFinite(item.finishedAt) &&
            Array.isArray(item.games) &&
            item.games.every(isArenaGameRecord);
        }).slice(0, 20)
      : [];
  } catch { return []; }
}
function saveArchive(archives: ArenaArchive[]) {
  if (typeof window === "undefined") return;
  try { window.localStorage.setItem(LS_ARCHIVE_KEY, JSON.stringify(archives.slice(0, 20))); } catch { /* storage full: do not crash the score board */ }
}
function saveState(s: StaffArenaState) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LS_KEY, JSON.stringify(s));
  } catch {
    /* noop */
  }
}

const BUZZER_KIND_KEYS: Record<BuzzerKind, string> = {
  siren: "asa.buzzerKind.siren",
  horn: "asa.buzzerKind.horn",
  whistle: "asa.buzzerKind.whistle",
  chime: "asa.buzzerKind.chime",
  stadium: "asa.buzzerKind.stadium",
};

const PRESETS = [
  10,
  20,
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

/* ─────────────────────────────── component ─────────────────────────────── */
export function StandaloneArenaPage() {
  // Match SSR and first client render. Restoring localStorage during the first
  // client render changes the scoreboard markup and causes React #418.
  const [s, setS] = useState<StaffArenaState>(DEFAULT_STATE);
  const [restored, setRestored] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [qrData, setQrData] = useState<string | null>(null);
  const [archives, setArchives] = useState<ArenaArchive[]>([]);
  const [showArchives, setShowArchives] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [lastDeletionNotice, setLastDeletionNotice] = useState("");
  useEffect(() => {
    let cancelled = false;
    void QRCode.toDataURL(ARENA_PLAY_URL, { margin: 1, width: 180, errorCorrectionLevel: "M" })
      .then((value) => { if (!cancelled) setQrData(value); })
      .catch(() => { if (!cancelled) setQrData(null); });
    return () => { cancelled = true; };
  }, []);
  const { reduced: reducedMotion } = useMotionPreference();
  const { t } = useI18n();
  const [offlineStatus, setOfflineStatus] = useState<"ready" | "unsupported" | "failed" | "warming">("warming");
  useEffect(() => {
    void warmPublicArenaOffline().then(setOfflineStatus);
  }, []);
  useEffect(() => {
    // Never overwrite the existing offline score before rehydration finishes.
    if (restored) saveState(s);
  }, [s, restored]);

  const patch = useCallback((p: Partial<StaffArenaState>) => setS((cur) => ({ ...cur, ...p })), []);
  const savedGames = useMemo(() => visibleArenaGames(s.gameRecords, s, s.hideEmptyCurrentRecord), [s]);
  const standings = useMemo(() => arenaStandings(savedGames), [savedGames]);
  const topScorers = useMemo(() => arenaTopScorers(savedGames), [savedGames]);

  // Timer engine — local only.
  const [running, setRunning] = useState(false);
  const [hasStarted, setHasStarted] = useState(false);
  const [remaining, setRemaining] = useState(s.duration);
  useEffect(() => {
    // All browser-only storage reads occur after hydration. The same source
    // serves anonymous SSR and returning offline users without a markup race.
    const snapshot = loadState();
    setS(snapshot);
    setArchives(loadArchive());
    setRemaining(snapshot.duration);
    setRestored(true);
  }, []);
  const [finalResult, setFinalResult] = useState<string | null>(null);
  const [milestoneCaption, setMilestoneCaption] = useState<string | null>(null);
  // Each stored game has its own clock duration; switching resets only that game clock.
  useEffect(() => { if (!running) { setRemaining(s.duration); setHasStarted(false); } }, [s.game]);
  const endAtRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastCountdownRef = useRef<{ game: number; second: number } | null>(null);
  const midpointGameRef = useRef<number | null>(null);
  const previousClockSecondRef = useRef(s.duration);
  const deliveredMilestonesRef = useRef<Set<ArenaMilestone>>(new Set());
  const milestoneCaptionTimeoutRef = useRef<number | null>(null);
  const finalVoiceTimeoutRef = useRef<number | null>(null);

  // Announcer
  // SSR and the first client render must agree, even after an on-device
  // "voice off" choice; restore that preference only after hydration.
  const [announcerOn, setAnnouncerOn] = useState<boolean>(true);
  useEffect(() => { setAnnouncerOn(loadAnnouncerEnabled()); }, []);
  const announcer = useArenaAnnouncer({ enabled: announcerOn, muted: !s.soundOn });
  // Never speak on mount: Arena audio is an explicit opt-in and starts on user action.
  useEffect(() => () => {
    if (finalVoiceTimeoutRef.current !== null) window.clearTimeout(finalVoiceTimeoutRef.current);
    if (milestoneCaptionTimeoutRef.current !== null) window.clearTimeout(milestoneCaptionTimeoutRef.current);
  }, []);

  // Tick loop
  useEffect(() => {
    if (!running) return;
    const loop = () => {
      const end = endAtRef.current ?? 0;
      const left = arenaSecondsRemaining(end, Date.now());
      const milestone = crossedArenaMilestone(previousClockSecondRef.current, left, s.duration);
      previousClockSecondRef.current = left;
      setRemaining(left);
      if (left > 0 && left <= 10 &&
          (lastCountdownRef.current?.game !== s.game || lastCountdownRef.current.second !== left)) {
        lastCountdownRef.current = { game: s.game, second: left };
        // The user's selected volume applies without an extra 30% reduction;
        // the shared compressor and bounded two-tone envelope control peaks.
        fireCountdownBeep(left, s.soundOn ? s.volume : 0);
        announcer.speak(String(left), { priority: "high", dedupeKey: `count-${s.game}-${left}` });
      } else if (milestone !== null && !deliveredMilestonesRef.current.has(milestone)) {
        deliveredMilestonesRef.current.add(milestone);
        const line = t(arenaMilestoneKey(milestone, s.game));
        setMilestoneCaption(line);
        if (milestoneCaptionTimeoutRef.current !== null) window.clearTimeout(milestoneCaptionTimeoutRef.current);
        milestoneCaptionTimeoutRef.current = window.setTimeout(() => {
          setMilestoneCaption(null);
          milestoneCaptionTimeoutRef.current = null;
        }, 3500);
        // One timely cue per threshold; local speech remains optional and mute-aware.
        announcer.speak(line, { priority: "high", dedupeKey: `milestone-${s.game}-${milestone}` });
      } else if (s.duration >= 180 && left > 60 && left <= Math.floor(s.duration / 2) && midpointGameRef.current !== s.game) {
        midpointGameRef.current = s.game;
        announcer.speak(t("asa.speak.halfway"), { priority: "low", dedupeKey: `half-${s.game}` });
      }
      if (left <= 0) {
        setRunning(false);
        setHasStarted(false);
        endAtRef.current = null;
        try {
          fireFullTimeBuzzer(s.buzzer, s.soundOn ? s.volume : 0);
        } catch {
          /* noop */
        }
        const winnerName = s.leftScore > s.rightScore ? s.leftName : s.rightName;
        const winner =
          s.leftScore === s.rightScore
            ? t("asa.result.draw")
            : t("asa.result.wins", { name: winnerName });
        setFinalResult(s.leftScore === s.rightScore
          ? t("asa.result.fulltimeDraw", { left: s.leftScore, right: s.rightScore })
          : t("asa.result.fulltimeWin", { name: winnerName, left: s.leftScore, right: s.rightScore }));
        // Let the selected final whistle/buzzer finish before announcing the real score.
        const delay = s.soundOn ? FULL_TIME_BUZZER_DURATION_MS : 0;
        finalVoiceTimeoutRef.current = window.setTimeout(() => {
          announcer.speak(t("asa.speak.fulltime", { winner, left: s.leftScore, right: s.rightScore }),
            { priority: "high", dedupeKey: `ft-${s.game}` });
          finalVoiceTimeoutRef.current = null;
        }, delay);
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
    s.duration,
    s.leftScore,
    s.rightScore,
    s.leftName,
    s.rightName,
    s.game,
    announcer,
    t,
  ]);

  const start = useCallback(() => {
    if (s.seriesFinalized) return;
    const audio = ensureAC();
    if (audio?.state === "suspended") void audio.resume().catch(() => {});
    if (finalVoiceTimeoutRef.current !== null) window.clearTimeout(finalVoiceTimeoutRef.current);
    finalVoiceTimeoutRef.current = null;
    setFinalResult(null);
    if (s.hideEmptyCurrentRecord) patch({ hideEmptyCurrentRecord: false });
    previousClockSecondRef.current = remaining <= 0 ? s.duration : remaining;
    if (!hasStarted) {
      lastCountdownRef.current = null;
      midpointGameRef.current = null;
      deliveredMilestonesRef.current.clear();
      setMilestoneCaption(null);
      announcer.speak(t("asa.speak.start"),
        { priority: "low", dedupeKey: `start-${s.game}` });
    }
    if (remaining <= 0) setRemaining(s.duration);
    endAtRef.current = arenaDeadline(Date.now(), remaining, s.duration);
    setHasStarted(true);
    setRunning(true);
  }, [remaining, s.duration, s.seriesFinalized, s.game, s.hideEmptyCurrentRecord, hasStarted, announcer, patch, t]);
  const pause = useCallback(() => {
    if (!endAtRef.current) return;
    setRemaining(arenaSecondsRemaining(endAtRef.current, Date.now()));
    endAtRef.current = null;
    setRunning(false);
  }, []);
  const reset = useCallback(() => {
    setRunning(false);
    setHasStarted(false);
    endAtRef.current = null;
    if (finalVoiceTimeoutRef.current !== null) window.clearTimeout(finalVoiceTimeoutRef.current);
    finalVoiceTimeoutRef.current = null;
    lastCountdownRef.current = null;
    midpointGameRef.current = null;
    deliveredMilestonesRef.current.clear();
    previousClockSecondRef.current = s.duration;
    if (milestoneCaptionTimeoutRef.current !== null) window.clearTimeout(milestoneCaptionTimeoutRef.current);
    milestoneCaptionTimeoutRef.current = null;
    setMilestoneCaption(null);
    setFinalResult(null);
    setRemaining(s.duration);
  }, [s.duration]);

  const bumpScore = (side: "left" | "right", delta: number) => {
    if (s.seriesFinalized) return;
    ensureAC();
    const goalId = crypto.randomUUID();
    setS((cur) => {
      if (cur.seriesFinalized) return cur;
      const next = correctArenaScore(cur, side, delta > 0 ? 1 : -1, goalId);
      if (next === cur) return cur;
      if (delta > 0) {
        announcer.speak(t("asa.speak.score", { name: side === "left" ? cur.leftName : cur.rightName }), {
          priority: "high",
          dedupeKey: `score-${side}-${next[side === "left" ? "leftScore" : "rightScore"]}`,
        });
      }
      return { ...next, hideEmptyCurrentRecord: false };
    });
  };

  const addPlayer = (side: "left" | "right", name: string): boolean => {
    if (s.seriesFinalized) return false;
    const id = crypto.randomUUID();
    if (addArenaPlayer(s, side, name, id) === s) return false;
    setS(cur => cur.seriesFinalized ? cur : addArenaPlayer(cur, side, name, id));
    return true;
  };
  const renamePlayer = (side: "left" | "right", id: string, name: string): boolean => {
    if (s.seriesFinalized || renameArenaPlayer(s, side, id, name) === s) return false;
    setS(cur => {
      if (cur.seriesFinalized) return cur;
      const next = renameArenaPlayer(cur, side, id, name);
      return {
        ...next,
        gameRecords: cur.gameRecords.map(record => renameArenaPlayer(record, side, id, name)),
      };
    });
    return true;
  };
  const removePlayer = (side: "left" | "right", id: string) => {
    setS(cur => cur.seriesFinalized ? cur : removeArenaPlayer(cur, side, id));
  };
  const scoreForPlayer = (side: "left" | "right", playerId: string) => {
    if (s.seriesFinalized || s.goals.length >= MAX_ARENA_GOALS_PER_GAME) return;
    const player = (side === "left" ? s.leftPlayers : s.rightPlayers).find(p => p.id === playerId);
    if (!player) return;
    const goalId = crypto.randomUUID();
    setS(cur => {
      if (cur.seriesFinalized) return cur;
      const next = recordArenaGoal(cur, side, goalId, playerId);
      return next === cur ? cur : { ...next, hideEmptyCurrentRecord: false };
    });
    announcer.speak(t("asa.speak.playerGoal", { name: player.name }), { priority: "high", dedupeKey: `player-goal-${goalId}` });
  };
  const reassignGoal = (goalId: string, playerId: string | null) => {
    setS(cur => cur.seriesFinalized ? cur : assignArenaGoal(cur, goalId, playerId));
  };
  const deleteGoal = (goalId: string) => {
    setS(cur => cur.seriesFinalized ? cur : removeArenaGoal(cur, goalId));
  };

  const recordLocalEvent = (side: "left" | "right", kind: "foul" | "red card", delta: -1 | 1) => {
    setS((cur) => {
      if (cur.seriesFinalized) return cur;
      const updated = adjustLocalPenalty(cur, side, kind, delta);
      return updated === cur ? cur : { ...updated, hideEmptyCurrentRecord: false };
    });
  };
  const undoLocalEvent = () => setS((cur) => cur.seriesFinalized ? cur : undoLastArenaEvent(cur));

  const setDuration = (sec: number) => {
    if (running) return; // The live countdown is authoritative until paused.
    if (s.seriesFinalized) return;
    const duration = boundedArenaDuration(sec);
    patch({ duration });
    setRemaining(duration);
    setHasStarted(false);
  };
  const bumpDuration = (delta: number) => setDuration(s.duration + delta);
  const goToGame = (target: number, completeCurrent = false) => {
    if (running || s.seriesFinalized || target < 1 || target === s.game) return;
    reset();
    setS((cur) => {
      const records = cur.hideEmptyCurrentRecord
        ? cur.gameRecords
        : upsertArenaGame(cur.gameRecords, captureArenaGame(cur, completeCurrent || cur.gameCompleted));
      const match = records.find((row) => row.game === target);
      if (match) return { ...cur, ...restoreArenaGame(match), gameRecords: records, hideEmptyCurrentRecord: false };
      return {
        ...cur, game: target, gameCompleted: false, gameRecords: records, hideEmptyCurrentRecord: false,
        leftScore: 0, rightScore: 0, leftFouls: 0, rightFouls: 0,
        leftReds: 0, rightReds: 0, history: [], goals: [],
      };
    });
  };
  const nextGame = () => {
    if (running || s.seriesFinalized) return;
    goToGame(s.game + 1, true);
    announcer.speak(t("asa.speak.gameStart", { game: s.game + 1 }), {
      priority: "high",
      dedupeKey: `g-${s.game + 1}`,
    });
  };

  const deleteRecordedGame = (gameNumber: number) => {
    if (running || s.seriesFinalized) return;
    const game = savedGames.find((record) => record.game === gameNumber);
    if (!game || !window.confirm(t("asa.confirm.deleteGame", { game: gameNumber, leftName: game.leftName, leftScore: game.leftScore, rightScore: game.rightScore, rightName: game.rightName }))) return;
    const records = removeArenaGame(s.gameRecords, gameNumber);
    if (gameNumber === s.game) {
      const alternate = records.filter((record) => record.game < gameNumber).at(-1)
        ?? records.find((record) => record.game > gameNumber);
      reset();
      setRemaining(alternate?.duration ?? s.duration);
      setS((cur) => alternate
        ? { ...cur, ...restoreArenaGame(alternate), gameRecords: records, hideEmptyCurrentRecord: false }
        : { ...cur, game: 1, gameRecords: records, hideEmptyCurrentRecord: true, gameCompleted: false,
            leftScore: 0, rightScore: 0, leftFouls: 0, rightFouls: 0,
            leftReds: 0, rightReds: 0, history: [], goals: [] });
    } else {
      setS((cur) => ({ ...cur, gameRecords: records }));
    }
    setLastDeletionNotice(t("asa.notice.gameRemoved", { game: gameNumber }));
  };

  const finalizeSeries = () => {
    if (running || s.seriesFinalized) return;
    if (!window.confirm(t("asa.confirm.finalize"))) return;
    const completed = s.hideEmptyCurrentRecord
      ? [...s.gameRecords]
      : upsertArenaGame(s.gameRecords, captureArenaGame(s, true));
    if (!completed.length) return; // Nothing to finalize after deleting the last game.
    const archive: ArenaArchive = { finishedAt: Date.now(), games: completed };
    const updated = [archive, ...archives].slice(0, 20);
    saveArchive(updated);
    setArchives(updated);
    patch({ seriesFinalized: true, gameCompleted: true, gameRecords: completed });
    setHistoryOpen(true);
  };
  const startNewSeries = () => {
    if (!window.confirm(t("asa.confirm.newSeries"))) return;
    reset();
    setS(DEFAULT_STATE);
    setRemaining(DEFAULT_STATE.duration);
    setHasStarted(false);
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
    let wl: WakeLockSentinel | null = null;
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

  const previewSelectedBuzzer = () => {
    if (!s.soundOn || s.volume <= 0) return;
    const audio = ensureAC();
    if (!audio) return;
    if (audio.state === "suspended") {
      void audio.resume().then(() => fireBuzzer(s.buzzer, s.volume)).catch(() => {});
    } else {
      fireBuzzer(s.buzzer, s.volume);
    }
  };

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
      {/* A single named team is editable, without duplicate labels. */}
      <div className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-emerald-100/80"><Pencil className="h-3 w-3" aria-hidden /> {t("asa.team.tapRename")}</div>
      <input
        aria-label={t("asa.team.nameAria", { side: t(side === "left" ? "asa.side.left" : "asa.side.right") })}
        value={name}
        disabled={s.seriesFinalized}
        onChange={(e) =>
          patch(side === "left" ? { leftName: e.target.value } : { rightName: e.target.value })
        }
        className="w-full rounded-lg border-b border-white/25 bg-white/5 px-1 py-2 text-center text-[clamp(14px,2.2vw,22px)] font-black uppercase tracking-[0.07em] text-white outline-none focus-visible:border-emerald-300 focus-visible:ring-2 focus-visible:ring-emerald-300 disabled:opacity-65"
        maxLength={16}
      />
      <div className="relative w-full">
        <ArenaScoreGlow color={color} scoreKey={score} reducedMotion={reducedMotion} />
        <ArenaScoreNumber value={score} color="#ffbf36" />
      </div>
      <div role="group" aria-label={t("asa.team.scoreControlsAria", { name })} className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => bumpScore(side, -1)}
          aria-label={t("asa.team.scoreDecAria", { name })}
          className="grid h-11 w-11 place-items-center rounded-full bg-white/10 text-white ring-1 ring-white/15 hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
        >
          <Minus className="h-6 w-6" aria-hidden />
        </button>
        <button
          type="button"
          onClick={() => bumpScore(side, +1)}
          aria-label={t("asa.team.scoreIncAria", { name })}
          className="grid h-11 w-11 place-items-center rounded-full text-black font-black ring-1 ring-white/20 hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
          style={{ background: color }}
        >
          <Plus className="h-6 w-6" aria-hidden />
        </button>
        <input
          type="color"
          aria-label={t("asa.team.colorAria", { name })}
          value={color}
          onChange={(e) =>
            patch(side === "left" ? { leftColor: e.target.value } : { rightColor: e.target.value })
          }
          className="h-9 w-9 cursor-pointer rounded-full border border-white/20 bg-transparent p-0"
        />
      </div>
      <div role="group" aria-label={t("asa.team.foulCardAria", { name })} className="flex w-full flex-wrap items-center justify-center gap-1.5">
        <button type="button" onClick={() => recordLocalEvent(side, "foul", -1)} disabled={s[side === "left" ? "leftFouls" : "rightFouls"] === 0} className="grid h-11 w-11 place-items-center rounded-xl border border-amber-400/35 bg-amber-300/10 text-amber-100 disabled:opacity-35 focus-visible:ring-2 focus-visible:ring-amber-300" aria-label={t("asa.team.foulDecAria", { name })}><Minus className="h-4 w-4" /></button>
        <button type="button" onClick={() => recordLocalEvent(side, "foul", +1)} className="min-h-11 rounded-xl border border-amber-400/45 bg-amber-300/15 px-2.5 py-2 text-[11px] font-bold text-amber-100 focus-visible:ring-2 focus-visible:ring-amber-300" aria-label={t("asa.team.foulAria", { name })}>
          {t("asa.team.fouls", { n: s[side === "left" ? "leftFouls" : "rightFouls"] })}
        </button>
        <button type="button" onClick={() => recordLocalEvent(side, "red card", -1)} disabled={s[side === "left" ? "leftReds" : "rightReds"] === 0} className="grid h-11 w-11 place-items-center rounded-xl border border-red-500/35 bg-red-500/10 text-red-200 disabled:opacity-35 focus-visible:ring-2 focus-visible:ring-red-300" aria-label={t("asa.team.redDecAria", { name })}><Minus className="h-4 w-4" /></button>
        <button type="button" onClick={() => recordLocalEvent(side, "red card", +1)} className="min-h-11 rounded-xl border border-red-500/45 bg-red-500/15 px-2.5 py-2 text-[11px] font-bold text-red-200 focus-visible:ring-2 focus-visible:ring-red-300" aria-label={t("asa.team.redAria", { name })}>
          {t("asa.team.red", { n: s[side === "left" ? "leftReds" : "rightReds"] })}
        </button>
      </div>
      <ArenaPlayerGoalsPanel
        key={`${s.game}-${side}`}
        side={side}
        teamName={name}
        players={side === "left" ? s.leftPlayers : s.rightPlayers}
        goals={s.goals}
        disabled={s.seriesFinalized}
        onAdd={addPlayer}
        onRename={renamePlayer}
        onRemovePlayer={removePlayer}
        onScore={scoreForPlayer}
        onAssign={reassignGoal}
        onRemoveGoal={deleteGoal}
      />
    </div>
  );

  return (
    <div
      ref={rootRef}
      data-arena-hydration="post-mount-v2"
      className="fixed inset-0 z-[60] isolate flex flex-col overflow-x-hidden overflow-y-auto overscroll-contain bg-black text-white select-none"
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
      <header className="sticky top-0 z-30 flex shrink-0 items-center gap-2 border-b border-white/15 bg-[#0a141e] px-3 py-2 sm:px-5">
        <Link
          to="/"
          onClick={() => { if (s.seriesFinalized) window.localStorage.removeItem(LS_KEY); }}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 text-[11px] font-bold uppercase tracking-wide text-white hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
          aria-label={t("asa.closeAria")}
        >
          <X className="h-4 w-4" aria-hidden /> {t("asa.close")}
        </Link>
        <div className="flex min-w-0 items-center gap-2" aria-label={t("asa.headerAria", { game: s.game })}>
          <img src={ilwirLogo} alt="" width={32} height={32} className="h-8 w-8 shrink-0 rounded-lg object-contain" />
          <div className="min-w-0 leading-tight">
            <div className="truncate text-[11px] font-black uppercase tracking-[0.1em] text-white">ILWIR Arena</div>
            <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-emerald-300">{t("asa.gameLabel", { game: s.game })}</div>
          </div>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <span
            role="status"
            aria-live="polite"
            className="hidden sm:inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.22em] text-emerald-200 ring-1 ring-emerald-400/40"
            title={t("asa.offline.title")}
          >
            {offlineStatus === "ready" ? t("asa.offline.ready") : offlineStatus === "warming" ? t("asa.offline.warming") : t("asa.offline.unavailable")}
          </span>
          {/* Secondary controls — collapse behind ⋯ on portrait mobile to
              match /sessions/$id/arena. Fullscreen stays visible. */}
          <div className="hidden sm:flex items-center gap-2">
            <button
              type="button"
              onClick={toggleAnnouncer}
              aria-pressed={announcerOn}
              aria-label={announcerOn ? t("asa.announcer.offAria") : t("asa.announcer.onAria")}
              className="grid h-9 w-9 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
              title={announcerOn ? t("asa.announcer.onTitle") : t("asa.announcer.offTitle")}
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
              aria-label={s.soundOn ? t("asa.sound.mute") : t("asa.sound.unmute")}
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
              onClick={previewSelectedBuzzer}
              className="grid h-9 w-9 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
              aria-label={t("asa.buzzer.test")}
              title={t("asa.buzzer.test")}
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
              aria-label={t("asa.more.aria")}
              aria-haspopup="menu"
              aria-controls="staff-arena-overflow-menu"
              className="grid h-11 w-11 cursor-pointer list-none place-items-center rounded-full border border-white/20 bg-white/10 text-white hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 [&::-webkit-details-marker]:hidden"
            >
              <MoreHorizontal className="h-4 w-4" aria-hidden />
            </summary>
            <div
              id="staff-arena-overflow-menu"
              role="menu"
              aria-label={t("asa.more.menuAria")}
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
                {announcerOn ? t("asa.announcer.onTitle") : t("asa.announcer.offTitle")}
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
                {s.soundOn ? t("asa.sound.mute") : t("asa.sound.unmute")}
              </button>
              <button
                type="button"
                onClick={previewSelectedBuzzer}
                role="menuitem"
                className="flex items-center gap-2 rounded-xl px-3 py-2 text-left text-sm text-white/90 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
              >
                <Bell className="h-4 w-4" aria-hidden /> {t("asa.buzzer.test")}
              </button>
            </div>
          </details>
          <button
            type="button"
            onClick={toggleFs}
            className="grid h-11 w-11 place-items-center rounded-full border border-white/20 bg-white/10 text-white hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
            aria-label={fs ? t("asa.fs.exit") : t("asa.fs.enter")}
          >
            {fs ? (
              <Minimize2 className="h-4 w-4" aria-hidden />
            ) : (
              <Maximize2 className="h-4 w-4" aria-hidden />
            )}
          </button>
        </div>
      </header>

      {/* Game switcher persists local results before changing games. */}
      <nav aria-label={t("asa.games.aria")} className="relative z-20 flex shrink-0 items-center gap-2 overflow-x-auto border-b border-white/10 bg-[#071119] px-3 py-2 sm:px-6">
        <span className="shrink-0 text-[11px] font-bold uppercase tracking-[0.12em] text-white/60">{t("asa.games.label")}</span>
        {savedGames.map((record) => (
          <button key={record.game} type="button" onClick={() => goToGame(record.game)}
            disabled={running || s.seriesFinalized}
            aria-current={record.game === s.game ? "step" : undefined}
            className={record.game === s.game
              ? "min-h-11 shrink-0 rounded-xl border border-emerald-400/70 bg-emerald-400 px-3 text-xs font-black text-black"
              : "min-h-11 shrink-0 rounded-xl border border-white/25 bg-[#182a35] px-3 text-xs font-bold text-white disabled:opacity-55"}>
            {t("asa.gameLabel", { game: record.game })}{record.completed ? " ✓" : ""}
          </button>
        ))}
        <button type="button" onClick={() => setShareOpen((v) => !v)} aria-expanded={shareOpen}
          className="ml-auto inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-3 text-xs font-bold text-white">
          <Share2 className="h-4 w-4" aria-hidden /> {t("asa.shareQr")}
        </button>
        <button type="button" onClick={finalizeSeries} disabled={running || s.seriesFinalized}
          title={running ? t("asa.finalize.titleRunning") : t("asa.finalize.titleIdle")}
          className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-xl border border-amber-400/40 bg-amber-300/10 px-3 text-xs font-black text-amber-100 disabled:opacity-40">
          <CheckCircle2 className="h-4 w-4" aria-hidden /> {t("asa.finalize")}
        </button>
      </nav>
      {shareOpen && (
        <section aria-label={t("asa.share.aria")} className="relative z-20 mx-auto flex w-full max-w-md flex-wrap items-center justify-center gap-3 border-b border-emerald-400/20 bg-[#0b1722] px-4 py-4">
          {qrData ? <img alt={t("asa.share.qrAlt")} src={qrData} width={128} height={128} className="h-32 w-32 rounded-xl border-4 border-white bg-white p-1" /> : <span className="text-sm text-white/80">{t("asa.share.qrUnavailable")}</span>}
          <div className="max-w-[210px] space-y-2">
            <p className="text-sm font-black text-white">{t("asa.share.scan")}</p>
            <a href={ARENA_PLAY_URL} target="_blank" rel="noopener noreferrer" className="block break-all text-xs text-emerald-200 underline">{ARENA_PLAY_URL}</a>
            <button type="button" onClick={() => { void navigator.clipboard?.writeText(ARENA_PLAY_URL); }} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-emerald-400/40 px-3 text-xs font-bold text-white">
              <ClipboardCopy className="h-4 w-4" aria-hidden /> {t("asa.share.copy")}
            </button>
          </div>
        </section>
      )}
      {/* Main grid: clock centered, score columns flanking */}
      <main
        className="relative z-10 grid flex-none grid-cols-2 content-start items-start gap-3 px-3 pb-3 sm:px-6 sm:pb-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)_minmax(0,1fr)] lg:gap-6 landscape:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)_minmax(0,1fr)] landscape:gap-3 xl:px-10 xl:pb-8"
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
          aria-label={t("asa.clock.aria", { time: fmt(remaining) })}
          className="relative order-1 col-span-2 flex min-w-0 flex-col items-center justify-center gap-3 rounded-3xl px-1 py-2 font-black tabular-nums leading-none tracking-tight text-[#ff564d] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 lg:order-none lg:col-span-1 landscape:order-none landscape:col-span-1"
        >
          {/* Static ghosted ILWIR monogram behind the clock. */}
          <ArenaMonogram />
          <div className="relative inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-[#11241d] px-3 py-1.5 text-[11px] font-bold uppercase tracking-wide text-emerald-200">
            <img src={ilwirLogo} alt="" width={20} height={20} className="h-5 w-5 rounded object-contain" />
            {t("asa.gameBadge", { game: s.game })}
          </div>
          <ArenaDigits seconds={remaining} />
          {milestoneCaption && !finalResult && <p role="status" aria-live="polite" className="max-w-full rounded-xl bg-emerald-400/10 px-3 py-2 text-center text-xs font-semibold text-emerald-200">{milestoneCaption}</p>}
          {finalResult && <p role="status" className="max-w-full rounded-xl bg-emerald-400/15 px-3 py-2 text-center text-sm font-black text-emerald-200">{finalResult}</p>}
          {/* Pillar-tagged rotator — only when NOT running (HARD RULE:
              nothing rotates during live play). Seeded by game number. */}
          {!running && (
            <div className="w-full [&_p]:text-base [&_p]:font-extrabold sm:[&_p]:text-xl">
              <ArenaPillarQuote gameNumber={s.game} status="idle" reducedMotion={reducedMotion} />
            </div>
          )}
          <p className="text-center text-sm font-black uppercase tracking-[0.14em] text-emerald-300 sm:text-lg">{t("asa.tagline")}</p>
          <button type="button" onClick={toggleAnnouncer} aria-pressed={announcerOn}
            aria-label={announcerOn ? t("asa.voice.offAria") : t("asa.voice.onAria")}
            className="inline-flex min-h-11 items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-3 text-[11px] font-bold text-emerald-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300">
            {announcerOn ? <Megaphone aria-hidden className="h-4 w-4" /> : <MicOff aria-hidden className="h-4 w-4" />}
            {announcerOn ? (announcer.ready ? t("asa.voice.ready") : t("asa.voice.unavailable")) : t("asa.voice.off")}
          </button>
          <div className="flex flex-wrap items-center justify-center gap-2 text-white">
            {running ? (
              <button
                type="button"
                onClick={pause}
                className="inline-flex min-h-12 items-center gap-2 rounded-full bg-white px-5 py-3 text-sm font-black uppercase tracking-[0.18em] text-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
                aria-label={t("asa.pause.aria")}
              >
                <Pause className="h-4 w-4" aria-hidden /> {t("asa.pause")}
              </button>
            ) : (
              <button
                type="button"
                onClick={start}
                disabled={s.seriesFinalized}
                className="inline-flex min-h-12 items-center gap-2 rounded-full bg-emerald-400 px-6 py-3 text-sm font-black uppercase tracking-[0.18em] text-black hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-200"
                aria-label={hasStarted ? t("asa.resume.aria") : t("asa.start.aria")}
              >
                <Play className="h-4 w-4" aria-hidden /> {hasStarted ? t("asa.resume") : t("asa.start")}
              </button>
            )}
            <button
              type="button"
              onClick={reset}
              className="inline-flex min-h-11 items-center gap-1 rounded-full border border-white/20 bg-[#182735] px-4 py-2 text-xs font-bold uppercase tracking-[0.12em] text-white hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
              aria-label={t("asa.reset.aria")}
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden /> {t("asa.reset")}
            </button>
            <button
              type="button"
              onClick={nextGame}
              disabled={running || s.seriesFinalized}
              className="min-h-11 rounded-full bg-white/10 px-3 py-2 text-xs font-bold uppercase tracking-[0.12em] text-white/85 hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
            >
              {t("asa.nextGame")}
            </button>
            <button type="button" onClick={undoLocalEvent} disabled={!s.history.length} className="min-h-11 rounded-full border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-xs font-bold uppercase tracking-wide text-amber-100 disabled:opacity-40" aria-label={t("asa.undo.aria")}>{t("asa.undo")}</button>
          </div>
        </div>

        {teamCol(s.rightColor, s.rightName, s.rightScore, "right")}
      </main>

      {/* Local-only score archive; two team slots can host different named teams per game. */}
      <section aria-label={t("asa.history.aria")} className="relative z-10 mx-auto w-full max-w-6xl border-t border-white/10 bg-[#07121a] px-3 py-3 sm:px-6">
        <details className="group rounded-2xl border border-white/15 bg-white/[0.04] p-3" open={historyOpen} onToggle={(event) => setHistoryOpen(event.currentTarget.open)}>
          <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-3 font-black text-white focus-visible:ring-2 focus-visible:ring-emerald-300">
            <span className="flex min-w-0 flex-col gap-1"><span>{t("asa.history.title")}</span><span className="text-[11px] font-normal text-white/65 group-open:hidden">{t("asa.history.expand")}</span><span className="hidden text-[11px] font-normal text-white/65 group-open:inline">{t("asa.history.collapse")}</span></span>
            <span className="flex shrink-0 items-center gap-2 text-xs font-bold text-emerald-200">{t("asa.history.count", { n: savedGames.length })} <ChevronDown aria-hidden className="h-5 w-5 transition-transform group-open:rotate-180" /></span>
          </summary>
          <div className="mt-3 space-y-4">
            {lastDeletionNotice && <p role="status" className="text-xs font-semibold text-emerald-200">{lastDeletionNotice}</p>}
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {savedGames.map((record) => (
                <div key={record.game} className="rounded-xl border border-white/15 bg-[#122330] p-3 text-sm text-white">
                  <div className="flex justify-between gap-2 text-xs font-bold uppercase tracking-wide text-white/65"><span>{t("asa.gameLabel", { game: record.game })}</span><span>{record.completed ? t("asa.history.completed") : t("asa.history.inProgress")}</span></div>
                  <div className="mt-2 flex items-center justify-between gap-2 font-bold"><span className="min-w-0 truncate">{record.leftName}</span><span className="shrink-0 text-lg tabular-nums text-amber-300">{record.leftScore} — {record.rightScore}</span><span className="min-w-0 truncate text-right">{record.rightName}</span></div>
                  <div className="mt-1 text-xs text-white/65">{t("asa.history.foulsReds", { lf: record.leftFouls, rf: record.rightFouls, lr: record.leftReds, rr: record.rightReds })}</div>
                  <button type="button" onClick={() => deleteRecordedGame(record.game)} disabled={running || s.seriesFinalized}
                    aria-label={t("asa.history.deleteAria", { game: record.game })}
                    className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-lg border border-red-400/35 px-3 text-xs font-bold text-red-200 hover:bg-red-400/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300 disabled:cursor-not-allowed disabled:opacity-40">
                    <Trash2 className="h-4 w-4" aria-hidden /> {t("asa.history.delete")}
                  </button>
                </div>
              ))}
            </div>
            {standings.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[310px] text-left text-xs text-white" aria-label={t("asa.standings.aria")}>
                  <thead className="border-b border-white/20 text-[10px] uppercase tracking-wide text-emerald-200"><tr><th className="py-2">{t("asa.standings.team")}</th><th>{t("asa.standings.played")}</th><th>{t("asa.standings.w")}</th><th>{t("asa.standings.d")}</th><th>{t("asa.standings.l")}</th><th>{t("asa.standings.gd")}</th><th>{t("asa.standings.pts")}</th></tr></thead>
                  <tbody>{standings.map((row) => <tr key={row.name} className="border-b border-white/10"><th className="py-2 pr-2 font-bold">{row.name}</th><td>{row.played}</td><td>{row.won}</td><td>{row.drawn}</td><td>{row.lost}</td><td>{row.gd}</td><td className="font-black text-emerald-300">{row.points}</td></tr>)}</tbody>
                </table>
                <p className="mt-2 text-xs text-white/60">{t("asa.standings.note")}</p>
              </div>
            ) : <p className="text-sm text-white/70">{t("asa.standings.empty")}</p>}
            <section aria-label={t("asa.scorers.aria")} className="rounded-xl border border-amber-300/25 bg-amber-300/[0.04] p-3">
              <h3 className="text-xs font-black uppercase tracking-[0.14em] text-amber-200">{t("asa.scorers.title")}</h3>
              {topScorers.length > 0 ? (
                <ol className="mt-2 space-y-1.5">
                  {topScorers.map((row, i) => (
                    <li key={`${row.team}:${row.name}:${i}`}
                      className="flex min-w-0 items-center gap-3 rounded-lg bg-white/[0.04] px-2.5 py-2 text-xs">
                      <span className="w-5 shrink-0 font-black tabular-nums text-amber-300">{i + 1}.</span>
                      <span className="min-w-0 flex-1 truncate font-bold text-white">{row.name}<span className="ml-1.5 text-[11px] font-normal text-white/55">{row.team}</span></span>
                      <span className="shrink-0 font-black tabular-nums text-emerald-300">{row.goals} {t(row.goals === 1 ? "asa.scorers.goal" : "asa.scorers.goals")}</span>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="mt-2 text-xs text-white/65">{t("asa.scorers.empty")}</p>
              )}
              <p className="mt-2 text-[11px] text-white/45">{t("asa.scorers.deviceOnly")}</p>
            </section>
            {archives.length > 0 && <div>
              <button type="button" onClick={() => setShowArchives((v) => !v)} aria-expanded={showArchives} className="min-h-11 rounded-xl border border-white/25 px-3 text-xs font-bold text-emerald-200">{t("asa.archive.button", { n: archives.length })}</button>
              {showArchives && <ul className="mt-2 space-y-2">{archives.map((archive) => (
                <li key={archive.finishedAt} className="rounded-lg border border-white/10 p-2 text-xs text-white/80">{t("asa.archive.item", { date: new Date(archive.finishedAt).toLocaleString(), n: archive.games.length, teams: arenaStandings(archive.games).map((v) => v.name).join(", ") })}</li>
              ))}</ul>}
            </div>}
          </div>
        </details>
        {s.seriesFinalized && (
          <div role="status" className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-400/40 bg-emerald-400/10 p-4 text-white">
            <div><p className="text-lg font-black">{t("asa.finalized.title")}</p><p className="text-xs text-white/75">{t("asa.finalized.body")}</p></div>
            <button type="button" onClick={startNewSeries} className="min-h-11 rounded-xl bg-emerald-400 px-5 text-sm font-black text-black">{t("asa.finalized.newSeries")}</button>
          </div>
        )}
      </section>

      {/* Consolidated timer control cluster */}
      <footer className="relative z-10 shrink-0 border-t border-emerald-400/25 bg-[#0b1722] px-2 py-3 shadow-[0_-14px_40px_rgba(0,0,0,0.6)] sm:px-6 sm:py-4">
        <div className="mx-auto flex max-w-4xl flex-col gap-3">
          <div className="flex w-full flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-[0.16em] text-white/90">{t("asa.length.label")}</span>
              <strong className="text-base font-black tabular-nums text-white">{fmt(s.duration)}</strong>
            </div>
            <button
              type="button"
              onClick={() => setSettingsOpen((value) => !value)}
              aria-expanded={settingsOpen}
              aria-controls="arena-game-settings"
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-emerald-400/40 bg-emerald-400/10 px-4 py-2 text-xs font-bold uppercase tracking-[0.12em] text-emerald-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 lg:hidden"
            >
              <SlidersHorizontal className="h-4 w-4" aria-hidden />
              {settingsOpen ? t("asa.settings.hide") : t("asa.settings.show")}
            </button>
          </div>
          <div id="arena-game-settings" className={`${settingsOpen ? "flex" : "hidden lg:flex"} w-full flex-col items-center gap-3`}>
          <div role="toolbar" aria-label={t("asa.length.toolbarAria")} className="flex max-w-full items-center justify-center gap-1 sm:gap-2">
            <button
              type="button"
              onClick={() => bumpDuration(-60)}
              disabled={running || s.duration < 70}
              aria-label={t("asa.length.decMin")}
              className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white/10 text-white hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
            >
              <Minus className="h-5 w-5" aria-hidden />
              <span className="sr-only">{t("asa.length.decMinShort")}</span>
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
              disabled={running || s.duration <= 10}
              aria-label={t("asa.length.dec10")}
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
              aria-label={t("asa.length.selectedAria", { time: fmt(s.duration) })}
            >
              {fmt(s.duration)}
            </div>
            <button
              type="button"
              onClick={() => bumpDuration(+10)}
              disabled={running || s.duration >= 3600}
              aria-label={t("asa.length.inc10")}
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
              disabled={running || s.duration > 3540}
              aria-label={t("asa.length.incMin")}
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
            aria-label={t("asa.length.presetsAria")}
            className="flex flex-wrap items-center justify-center gap-2"
          >
            {PRESETS.map((sec) => {
              const active = sec === s.duration;
              return (
                <button
                  key={sec}
                  type="button"
                  onClick={() => setDuration(sec)}
                  disabled={running}
                  aria-pressed={active}
                  className={`min-h-11 rounded-full px-3.5 text-xs font-bold uppercase tracking-[0.12em] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 disabled:cursor-not-allowed disabled:opacity-55 ${
                    active
                      ? "bg-emerald-400 text-black shadow-[0_6px_20px_-6px_rgba(52,211,153,0.6)]"
                      : "border border-white/20 bg-[#263443] text-white hover:bg-[#34495d]"
                  }`}
                >
                  {fmt(sec)}
                </button>
              );
            })}
          </div>
          {running && <p className="text-xs font-semibold text-emerald-200">{t("asa.length.pauseNote")}</p>}
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <label className="text-[10px] font-bold uppercase tracking-[0.28em] text-white/50">
              {t("asa.buzzer.label")}
            </label>
            <div role="group" aria-label={t("asa.buzzer.groupAria")} className="flex flex-wrap justify-center gap-1.5">
              {(["siren", "horn", "whistle", "chime", "stadium"] as BuzzerKind[]).map((kind) => (
                <button key={kind} type="button" aria-pressed={s.buzzer === kind}
                  onClick={() => patch({ buzzer: kind })}
                  className={s.buzzer === kind
                    ? "min-h-11 rounded-full border border-emerald-400 bg-emerald-400 px-3 text-xs font-black capitalize text-black"
                    : "min-h-11 rounded-full border border-white/30 bg-[#253545] px-3 text-xs font-bold capitalize text-white hover:border-white/60"}>
                  {t(BUZZER_KIND_KEYS[kind])}
                </button>
              ))}
            </div>
            <button type="button" onClick={previewSelectedBuzzer} disabled={!s.soundOn || s.volume <= 0}
              aria-label={t("asa.buzzer.testAria", { kind: t(BUZZER_KIND_KEYS[s.buzzer]) })}
              className="inline-flex min-h-11 items-center gap-2 rounded-full border border-emerald-400/50 bg-emerald-400/10 px-4 text-xs font-black text-emerald-100 hover:bg-emerald-400/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 disabled:cursor-not-allowed disabled:opacity-40">
              <Bell className="h-4 w-4" aria-hidden /> {t("asa.buzzer.testSound")}
            </button>
            <button type="button" onClick={() => fireFullTimeBuzzer(s.buzzer, s.soundOn ? s.volume : 0)}
              disabled={!s.soundOn || s.volume <= 0}
              aria-label={t("asa.buzzer.testFinalAria")}
              className="inline-flex min-h-11 items-center rounded-full border border-amber-300/60 bg-amber-300/10 px-4 text-xs font-black text-amber-100 hover:bg-amber-300/20 disabled:opacity-40">
              {t("asa.buzzer.testFinal")}
            </button>
            <button type="button"
              onClick={() => announcer.speak(t("asa.speak.voiceTest"), {
                priority: "high", dedupeKey: "arena-voice-test",
              })}
              disabled={!s.soundOn || !announcerOn || !announcer.ready}
              aria-label={t("asa.voice.testAria")}
              className="inline-flex min-h-11 items-center rounded-full border border-white/35 bg-white/10 px-4 text-xs font-black text-white hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-40">
              {t("asa.voice.test")}
            </button>
            <label htmlFor="arena-buzzer-volume" className="text-[10px] font-bold uppercase tracking-[0.28em] text-white/75">
              {t("asa.volume.label")}
            </label>
            <input
              id="arena-buzzer-volume"
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={s.volume}
              onChange={(e) => patch({ volume: Number(e.target.value) })}
              aria-label={t("asa.volume.aria")}
              className="w-28 accent-emerald-400"
            />
          </div>
          <p className="mt-2 max-w-xl text-center text-xs leading-relaxed text-white/70">
            {t("asa.noisyCourt")}
          </p>
          </div>
        </div>
      </footer>
    </div>
  );
}
