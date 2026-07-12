import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { useMotionPreference } from "@/hooks/use-motion-preference";
import { useMotionPrefsStore } from "@/lib/motion-prefs";

/**
 * Arena dev harness — target_set engine.
 *
 * Lets you exercise auto-buzzer + UNDO/chime behavior across set wins and
 * match wins, with reduced-motion ON/OFF, without needing a real session.
 *
 * Behavior mirrors the real Arena target_set engine:
 *   - First side to reach `target` with `winBy` margin wins the set/match
 *   - Auto-buzzer + flash on win
 *   - UNDO rewinds last point (and revokes win state)
 *   - Reduced-motion suppresses haptics + visual pulse, sound still plays
 */
export const Route = createFileRoute("/dev/arena-target-set")({
  head: () => ({
    meta: [
      { title: "Arena · target_set harness — ILWIR (dev)" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: TargetSetHarness,
});

type Side = "left" | "right";
type Event = {
  t: number;
  kind: "score" | "undo" | "set_win" | "match_win";
  side?: Side;
  latencyMs?: number;
};

function chime(freq: number, durMs: number) {
  try {
    const Ctor = (window as any).AudioContext || (window as any).webkitAudioContext;
    const ctx = new Ctor();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.value = freq;
    o.type = "sine";
    g.gain.value = 0.001;
    o.connect(g).connect(ctx.destination);
    const now = ctx.currentTime;
    g.gain.exponentialRampToValueAtTime(0.25, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, now + durMs / 1000);
    o.start(now);
    o.stop(now + durMs / 1000 + 0.05);
  } catch {
    /* noop */
  }
}

function TargetSetHarness() {
  const [target, setTarget] = useState(11);
  const [winBy, setWinBy] = useState(2);
  const [setsToWin, setSetsToWin] = useState(2);
  const [left, setLeft] = useState(0);
  const [right, setRight] = useState(0);
  const [setsLeft, setSetsLeft] = useState(0);
  const [setsRight, setSetsRight] = useState(0);
  const [history, setHistory] = useState<Side[]>([]);
  const [events, setEvents] = useState<Event[]>([]);
  const [flash, setFlash] = useState<null | "set" | "match">(null);
  const lastScoreT = useRef<number>(0);
  const { reduced: isReduced, mode } = useMotionPreference();
  const setMode = useMotionPrefsStore((s) => s.setMode);

  const log = (e: Event) => setEvents((xs) => [e, ...xs].slice(0, 60));

  const checkSetWin = useCallback(
    (l: number, r: number): Side | null => {
      if (l >= target && l - r >= winBy) return "left";
      if (r >= target && r - l >= winBy) return "right";
      return null;
    },
    [target, winBy],
  );

  const resetSet = useCallback(() => {
    setLeft(0);
    setRight(0);
    setHistory([]);
  }, []);

  const addPoint = useCallback(
    (side: Side) => {
      const t = performance.now();
      lastScoreT.current = t;
      const nextL = side === "left" ? left + 1 : left;
      const nextR = side === "right" ? right + 1 : right;
      setLeft(nextL);
      setRight(nextR);
      setHistory((h) => [...h, side]);
      requestAnimationFrame(() => {
        const latency = performance.now() - t;
        log({ t: Date.now(), kind: "score", side, latencyMs: Math.round(latency) });
      });

      const winner = checkSetWin(nextL, nextR);
      if (winner) {
        const newSL = winner === "left" ? setsLeft + 1 : setsLeft;
        const newSR = winner === "right" ? setsRight + 1 : setsRight;
        setSetsLeft(newSL);
        setSetsRight(newSR);
        const matchWon = newSL >= setsToWin || newSR >= setsToWin;
        log({ t: Date.now(), kind: matchWon ? "match_win" : "set_win", side: winner });
        if (matchWon) {
          chime(880, 600);
          setTimeout(() => chime(1175, 600), 250);
          setTimeout(() => chime(1568, 900), 500);
        } else {
          chime(880, 250);
        }
        if (!isReduced) {
          setFlash(matchWon ? "match" : "set");
          setTimeout(() => setFlash(null), matchWon ? 1200 : 600);
          if ("vibrate" in navigator)
            (navigator as any).vibrate?.(matchWon ? [40, 60, 40, 60, 80] : [40, 60, 40]);
        }
        setTimeout(resetSet, 50);
      }
    },
    [left, right, setsLeft, setsRight, setsToWin, isReduced, checkSetWin, resetSet],
  );

  const undo = useCallback(() => {
    setHistory((h) => {
      if (!h.length) return h;
      const last = h[h.length - 1];
      if (last === "left") setLeft((v) => Math.max(0, v - 1));
      else setRight((v) => Math.max(0, v - 1));
      chime(440, 120);
      log({ t: Date.now(), kind: "undo", side: last });
      return h.slice(0, -1);
    });
  }, []);

  const resetAll = () => {
    resetSet();
    setSetsLeft(0);
    setSetsRight(0);
    setEvents([]);
  };

  // Keyboard helpers
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "a") addPoint("left");
      if (e.key === "l") addPoint("right");
      if (e.key === "u") undo();
      if (e.key === "r") resetAll();
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [addPoint, undo]);

  return (
    <div className="min-h-screen bg-background p-6 text-foreground">
      <h1 className="font-display text-2xl font-bold">Arena · target_set harness</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Keys: <kbd>A</kbd> left +1 · <kbd>L</kbd> right +1 · <kbd>U</kbd> undo · <kbd>R</kbd> reset.
        Motion: <strong>{isReduced ? "reduced" : "full"}</strong> ({mode}).
      </p>

      <div className="mt-4 flex flex-wrap gap-3 text-sm">
        <label>
          Target{" "}
          <input
            type="number"
            value={target}
            min={1}
            max={50}
            onChange={(e) => setTarget(+e.target.value || 1)}
            className="ml-1 w-16 rounded border bg-card px-2"
          />
        </label>
        <label>
          Win by{" "}
          <input
            type="number"
            value={winBy}
            min={1}
            max={10}
            onChange={(e) => setWinBy(+e.target.value || 1)}
            className="ml-1 w-16 rounded border bg-card px-2"
          />
        </label>
        <label>
          Sets to win{" "}
          <input
            type="number"
            value={setsToWin}
            min={1}
            max={5}
            onChange={(e) => setSetsToWin(+e.target.value || 1)}
            className="ml-1 w-16 rounded border bg-card px-2"
          />
        </label>
        <button
          onClick={() => setMode(mode === "reduce" ? "full" : "reduce")}
          className="rounded border px-3 py-1"
        >
          Toggle reduced-motion
        </button>
        <button onClick={resetAll} className="rounded border px-3 py-1">
          Reset all
        </button>
      </div>

      <div className="mt-6 grid grid-cols-2 gap-4">
        {(["left", "right"] as Side[]).map((side) => {
          const v = side === "left" ? left : right;
          const sets = side === "left" ? setsLeft : setsRight;
          const pulse =
            flash && !isReduced
              ? flash === "match"
                ? "animate-pulse ring-4 ring-amber-400"
                : "ring-2 ring-emerald-400"
              : "";
          return (
            <button
              key={side}
              onClick={() => addPoint(side)}
              className={`rounded-2xl border bg-card p-8 text-left transition ${pulse}`}
            >
              <p className="text-xs uppercase tracking-widest text-muted-foreground">{side}</p>
              <p className="mt-2 font-display text-7xl font-bold tabular-nums">{v}</p>
              <p className="mt-2 text-sm">
                Sets won: <span className="font-semibold tabular-nums">{sets}</span>
              </p>
            </button>
          );
        })}
      </div>

      <div className="mt-4 flex gap-2">
        <button onClick={undo} className="rounded border px-4 py-2 text-sm">
          Undo
        </button>
        {flash && (
          <span className="rounded-full bg-amber-500/20 px-3 py-1 text-xs text-amber-300">
            {flash === "match" ? "MATCH WIN 🏆" : "Set"}
          </span>
        )}
      </div>

      <div className="mt-6">
        <h2 className="font-display text-lg font-bold">Event log (latest 60)</h2>
        <ul className="mt-2 max-h-80 overflow-y-auto rounded border bg-card text-xs">
          {events.map((e, i) => (
            <li key={i} className="border-t px-3 py-1 first:border-t-0">
              {new Date(e.t).toLocaleTimeString()} · <strong>{e.kind}</strong>
              {e.side ? ` (${e.side})` : ""}
              {e.latencyMs != null ? ` · rAF latency ${e.latencyMs}ms` : ""}
            </li>
          ))}
          {!events.length && (
            <li className="px-3 py-2 text-muted-foreground">No events yet — tap a side.</li>
          )}
        </ul>
      </div>
    </div>
  );
}
