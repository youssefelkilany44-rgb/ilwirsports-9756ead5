/**
 * ILWIR Arena — shared engine primitives.
 *
 * Extracted so BOTH the session arena (src/routes/sessions_.$sessionId.arena.tsx)
 * and the standalone staff arena (src/routes/staff.arena.tsx) reuse the
 * exact same clock-format helper, Web Audio buzzer, and giant clock digits.
 *
 * DO NOT duplicate these anywhere else — import from here.
 * Pure client-side, no network, no session dependency → safe offline.
 */
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { pickIlwirPillarQuote, type IlwirPillar } from "@/lib/ilwir-quotes";

export function fmt(sec: number): string {
  const s = Math.max(0, sec | 0);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, "0")}`;
}

/* ─────────────────────────── Web Audio buzzer ─────────────────────────── */
let _ac: AudioContext | null = null;
export function ensureAC(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (_ac) return _ac;
  const Ctor =
    (window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext })
      .AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  _ac = new Ctor();
  return _ac;
}

export type BuzzerKind = "horn" | "whistle" | "chime" | "siren";

export function fireBuzzer(kind: BuzzerKind, volume = 0.6): void {
  const ac = ensureAC();
  if (!ac || volume <= 0) return;
  const now = ac.currentTime;
  const master = ac.createGain();
  master.gain.value = Math.max(0, Math.min(1, volume));
  master.connect(ac.destination);
  if (kind === "siren") {
    const burst = (t0: number) => {
      const o = ac.createOscillator();
      const g = ac.createGain();
      o.type = "square";
      o.frequency.setValueAtTime(2800, t0);
      o.frequency.linearRampToValueAtTime(3500, t0 + 0.25);
      o.frequency.linearRampToValueAtTime(2800, t0 + 0.5);
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(0.85, t0 + 0.02);
      g.gain.setValueAtTime(0.85, t0 + 0.48);
      g.gain.linearRampToValueAtTime(0, t0 + 0.5);
      o.connect(g).connect(master);
      o.start(t0);
      o.stop(t0 + 0.52);
    };
    [0, 1.0, 2.0, 3.5, 4.5].forEach((off) => burst(now + off));
  } else if (kind === "horn") {
    [
      { type: "square" as OscillatorType, freq: 110, gain: 0.6 },
      { type: "sawtooth" as OscillatorType, freq: 146, gain: 0.4 },
    ].forEach(({ type, freq, gain }) => {
      const o = ac.createOscillator();
      const g = ac.createGain();
      o.type = type;
      o.frequency.value = freq;
      g.gain.setValueAtTime(0, now);
      g.gain.linearRampToValueAtTime(gain, now + 0.05);
      g.gain.setValueAtTime(gain, now + 1.6);
      g.gain.linearRampToValueAtTime(0, now + 2.0);
      o.connect(g).connect(master);
      o.start(now);
      o.stop(now + 2.05);
    });
  } else if (kind === "whistle") {
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.type = "sine";
    o.frequency.setValueAtTime(2200, now);
    o.frequency.linearRampToValueAtTime(2600, now + 0.4);
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(0.5, now + 0.05);
    g.gain.linearRampToValueAtTime(0, now + 0.9);
    o.connect(g).connect(master);
    o.start(now);
    o.stop(now + 1.0);
  } else {
    [880, 1320].forEach((freq, i) => {
      const o = ac.createOscillator();
      const g = ac.createGain();
      o.type = "triangle";
      o.frequency.value = freq;
      const t = now + i * 0.25;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.4, t + 0.02);
      g.gain.linearRampToValueAtTime(0, t + 0.6);
      o.connect(g).connect(master);
      o.start(t);
      o.stop(t + 0.65);
    });
  }
}

/**
 * Final-10-seconds countdown blip. Rising pitch as the number falls:
 * freq = 880 + (10 - secondsLeft) * 48 Hz → 880Hz@10s, 1320Hz@1s.
 * Short (~120ms), no envelope tail so it never smears into the next beep.
 * Silent when volume <= 0.
 */
export function fireCountdownBeep(secondsLeft: number, volume = 0.6): void {
  const ac = ensureAC();
  if (!ac || volume <= 0) return;
  const s = Math.max(1, Math.min(10, secondsLeft | 0));
  const freq = 880 + (10 - s) * 48;
  const now = ac.currentTime;
  const o = ac.createOscillator();
  const g = ac.createGain();
  o.type = "sine";
  o.frequency.value = freq;
  const peak = Math.max(0, Math.min(1, volume)) * 0.55;
  g.gain.setValueAtTime(0, now);
  g.gain.linearRampToValueAtTime(peak, now + 0.008);
  g.gain.setValueAtTime(peak, now + 0.09);
  g.gain.linearRampToValueAtTime(0, now + 0.12);
  o.connect(g).connect(ac.destination);
  o.start(now);
  o.stop(now + 0.13);
}

/* ─────────────────────── Fullscreen scoreboard shared UI ─────────────────────── */

/** Giant MM:SS clock digits — responsive, tabular-nums, no reflow at :00. */
export const ArenaDigits = memo(function ArenaDigits({ seconds }: { seconds: number }) {
  const s = Math.max(0, seconds | 0);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return (
    <span
      className="tabular-nums"
      style={{ fontSize: "clamp(64px, min(20vw, 34vh), 440px)" }}
    >
      {m}:{r.toString().padStart(2, "0")}
    </span>
  );
});

/**
 * ArenaCountdown — single giant seconds numeral for the final-10-seconds
 * dramatic beat. Color ramps amber → orange → red. Exactly one heartbeat
 * pulse per second (transform-only, compositor-safe, ~450ms) plus a soft
 * radial glow — one pulse/second is deliberately below WCAG 2.3.1 three-
 * flash threshold; no strobing, no full-screen flash.
 *
 * Reduced motion → color ramp + numeral only, no pulse / no glow.
 * The visual numeral is aria-hidden; the parent already owns the a11y
 * "N seconds remaining" announcement.
 */
export const ArenaCountdown = memo(function ArenaCountdown({
  seconds,
  reducedMotion,
}: {
  seconds: number;
  reducedMotion: boolean;
}) {
  const s = Math.max(1, Math.min(10, seconds | 0));
  const color = s >= 7 ? "#facc15" : s >= 4 ? "#fb923c" : "#ef4444";
  return (
    <div
      aria-hidden
      className="relative grid place-items-center"
      style={{ minHeight: "min(40vh, 560px)" }}
    >
      <style>{`
        @keyframes ilwirArenaCountdownPulse {
          0%   { transform: scale(1); }
          40%  { transform: scale(1.12); }
          100% { transform: scale(1); }
        }
        @keyframes ilwirArenaCountdownGlow {
          0%   { opacity: 0.75; transform: scale(0.94); }
          60%  { opacity: 0.35; transform: scale(1.18); }
          100% { opacity: 0; transform: scale(1.35); }
        }
      `}</style>
      {!reducedMotion && (
        <span
          key={`cd-glow-${s}`}
          className="pointer-events-none absolute rounded-full"
          style={{
            width: "min(60vh, 720px)",
            height: "min(60vh, 720px)",
            background: `radial-gradient(circle, ${color}66 0%, ${color}00 60%)`,
            animation: "ilwirArenaCountdownGlow 450ms ease-out forwards",
            willChange: "transform, opacity",
          }}
        />
      )}
      <span
        key={`cd-num-${s}`}
        className="relative font-mono font-black tabular-nums leading-none"
        style={{
          fontSize: "clamp(120px, 40vh, 560px)",
          color,
          textShadow: `0 0 80px ${color}99, 0 6px 40px rgba(0,0,0,0.55)`,
          transition: "color 220ms ease",
          animation: reducedMotion
            ? undefined
            : "ilwirArenaCountdownPulse 450ms ease-out forwards",
          willChange: "transform, opacity",
        }}
      >
        {s}
      </span>
    </div>
  );
});

/**
 * Auto-abbreviate long team names. Multi-word → initials (up to 4),
 * single-word → first 3 letters uppercased. Used as a graceful fallback
 * for the fullscreen team-name cell when the name is longer than the
 * per-cell budget and no host-provided short is available.
 */
export function deriveShortName(name: string): string {
  const t = (name ?? "").trim();
  if (!t) return "";
  const parts = t.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return parts.slice(0, 4).map((p) => p[0]?.toUpperCase() ?? "").join("");
  }
  return t.slice(0, 3).toUpperCase();
}

/**
 * ArenaTeamName — fullscreen team-name cell.
 *  1. auto-shrink via container-query cqw + clamp
 *  2. allow 2-line balanced wrap (never a hard ellipsis)
 *  3. if the name is longer than fits, fall back to `short` (host-set or
 *     auto-derived initials) and render the full name as a small caption
 *
 * Color applies to the label + accent bar only. Score numerals stay pure
 * white in the parent so a low-luminance team color can never become the
 * giant number.
 */
export function ArenaTeamName({
  name,
  short,
  color,
  align = "center",
}: {
  name: string | null | undefined;
  short?: string | null;
  color?: string | null;
  align?: "start" | "center" | "end";
}) {
  const label = (name ?? "").trim() || "Team";
  const needsAbbrev = label.length > 20;
  const abbr = useMemo(
    () => (short && short.trim()) || deriveShortName(label),
    [short, label],
  );
  const primary = needsAbbrev ? abbr : label;
  const showCaption = needsAbbrev && label !== primary;
  const alignClass =
    align === "start" ? "text-left items-start" : align === "end" ? "text-right items-end" : "text-center items-center";
  return (
    <div className={`flex min-w-0 max-w-full flex-col ${alignClass}`} role="group" aria-label={label}>
      <span
        className="font-display font-black uppercase leading-[1.05]"
        aria-hidden={needsAbbrev ? true : undefined}
        style={{
          color: color ?? "#fff",
          textShadow: color ? `0 0 24px ${color}55` : undefined,
          fontSize: "clamp(14px, 5.5cqw, 44px)",
          letterSpacing: "0.12em",
          overflowWrap: "break-word",
          wordBreak: "break-word",
          textWrap: "balance",
          display: "-webkit-box",
          WebkitBoxOrient: "vertical",
          WebkitLineClamp: 2,
          overflow: "hidden",
          maxWidth: "100%",
        }}
      >
        {primary}
      </span>
      {showCaption ? (
        <span
          aria-hidden="true"
          className="mt-1 max-w-full font-display font-semibold uppercase text-white/60"
          style={{
            fontSize: "clamp(9px, 1.6cqw, 14px)",
            letterSpacing: "0.22em",
            lineHeight: 1.2,
            overflowWrap: "break-word",
            wordBreak: "break-word",
            textWrap: "balance",
            whiteSpace: "normal",
          }}
          title={label}
        >
          {label}
        </span>
      ) : null}
    </div>
  );
}

/**
 * ArenaScoreNumber — pure-white giant score. Sized against its OWN
 * column via `container-type: inline-size` on the wrapper (below) and
 * `42cqw` on the number, so scores can never overflow their cell or
 * touch the clock — even at 3 digits (128). Never colored by team.
 *
 * Wrap this inside a cell that sets `containerType: "inline-size"`.
 */
export const ArenaScoreNumber = memo(function ArenaScoreNumber({
  value,
  children,
}: {
  value?: string | number;
  children?: React.ReactNode;
}) {
  return (
    <div
      className="mx-auto max-w-full select-none text-center font-mono font-black tabular-nums leading-none text-white"
      style={{
        fontSize: "clamp(48px, 42cqw, 260px)",
        textShadow: "0 4px 32px rgba(0,0,0,0.6)",
      }}
    >
      {children ?? value}
    </div>
  );
});
