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
    (
      window as unknown as {
        AudioContext?: typeof AudioContext;
        webkitAudioContext?: typeof AudioContext;
      }
    ).AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  _ac = new Ctor();
  return _ac;
}

/**
 * Local speaker intelligibility output: moderate midrange presence and
 * dynamic compression to reduce clipping from layered synthesized signals.
 * No fetching, paid codec or OS-volume bypass is required or possible.
 */
const arenaOutputs = new WeakMap<AudioContext, AudioNode>();
export function arenaSoundOutput(ac: AudioContext): AudioNode {
  const existing = arenaOutputs.get(ac);
  if (existing) return existing;
  const presence = ac.createBiquadFilter();
  presence.type = "peaking";
  presence.frequency.value = 1800;
  presence.Q.value = 0.85;
  presence.gain.value = 2.5;
  const compressor = ac.createDynamicsCompressor();
  compressor.threshold.value = -20;
  compressor.knee.value = 8;
  compressor.ratio.value = 5;
  compressor.attack.value = 0.004;
  compressor.release.value = 0.18;
  presence.connect(compressor).connect(ac.destination);
  arenaOutputs.set(ac, presence);
  return presence;
}

export type BuzzerKind = "horn" | "whistle" | "chime" | "siren" | "stadium";

export function fireBuzzer(kind: BuzzerKind, volume = 0.6): void {
  const ac = ensureAC();
  if (!ac || volume <= 0) return;
  const now = ac.currentTime;
  const master = ac.createGain();
  master.gain.value = Math.max(0, Math.min(1, volume));
  master.connect(arenaSoundOutput(ac));
  if (kind === "stadium") {
    // Original synthesized three-hit arena signal, always available offline.
    [440, 550, 660].forEach((frequency, index) => {
      const t = now + index * 0.36;
      const oscillator = ac.createOscillator();
      const gain = ac.createGain();
      oscillator.type = "sawtooth";
      oscillator.frequency.setValueAtTime(frequency, t);
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(0.35, t + 0.025);
      gain.gain.setValueAtTime(0.35, t + 0.20);
      gain.gain.linearRampToValueAtTime(0, t + 0.30);
      oscillator.connect(gain).connect(master);
      oscillator.start(t);
      oscillator.stop(t + 0.32);
    });
  } else if (kind === "siren") {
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
 * Full-time alert: three DISTINCT long signals, with breathing gaps.
 * The frequencies stay in the speech-sensitive midrange so a phone speaker
 * can reproduce them more reliably than a bass-only horn. The compressor
 * protects peaks, but cannot and must not override device volume limits.
 *
 * Shared by public/session Arena. The "Test sound" button remains a short
 * preview; only automatic full-time invokes this three-blast pattern.
 */
export const FULL_TIME_BUZZER = { blasts: 3, blastSeconds: 1.2, gapSeconds: 0.35 } as const;
export const FULL_TIME_BUZZER_DURATION_MS = Math.ceil(
  ((FULL_TIME_BUZZER.blasts - 1) * (FULL_TIME_BUZZER.blastSeconds + FULL_TIME_BUZZER.gapSeconds)
    + FULL_TIME_BUZZER.blastSeconds + 0.1) * 1000,
);
export function fullTimeBlastStarts(): number[] {
  return Array.from({ length: FULL_TIME_BUZZER.blasts },
    (_v, i) => i * (FULL_TIME_BUZZER.blastSeconds + FULL_TIME_BUZZER.gapSeconds));
}

export function fireFullTimeBuzzer(kind: BuzzerKind, volume = 0.6): void {
  const ac = ensureAC();
  if (!ac || volume <= 0) return;
  if (ac.state === "suspended") void ac.resume().catch(() => {});
  const master = ac.createGain();
  master.gain.value = Math.max(0, Math.min(1, volume));
  master.connect(arenaSoundOutput(ac));
  const tones: Record<BuzzerKind, [number, number]> = {
    siren: [780, 1170], horn: [420, 840], whistle: [1700, 2300],
    chime: [880, 1320], stadium: [650, 975],
  };
  const [low, high] = tones[kind] ?? tones.siren;
  const now = ac.currentTime;
  for (const delay of fullTimeBlastStarts()) {
    const start = now + delay;
    const end = start + FULL_TIME_BUZZER.blastSeconds;
    for (const [index, frequency] of [low, high].entries()) {
      const oscillator = ac.createOscillator();
      const gain = ac.createGain();
      oscillator.type = kind === "whistle" ? "sine" : kind === "chime" ? "triangle" : "sawtooth";
      oscillator.frequency.setValueAtTime(frequency, start);
      if (kind === "siren") oscillator.frequency.linearRampToValueAtTime(frequency * 1.14, end - 0.1);
      const level = index === 0 ? 0.32 : 0.19;
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(level, start + 0.065);
      gain.gain.setValueAtTime(level, end - 0.16);
      gain.gain.linearRampToValueAtTime(0, end);
      oscillator.connect(gain).connect(master);
      oscillator.start(start);
      oscillator.stop(end + 0.01);
    }
  }
}

/**
 * Final-ten-second clarity cue shared by standalone AND session Arena.
 * Two complementary midrange tones (~720–1444 Hz) survive small phone
 * speakers better than a quiet single sine blip, with a ~180 ms envelope
 * and the existing bounded compressor. No boost beyond device volume.
 *
 * The local speech voice is a separate OS output and cannot be filtered
 * through this Web Audio graph. Keep numbers on screen and offer a speaker
 * check for noisy courts; never promise a phone can overpower a crowd.
 */
export function fireCountdownBeep(secondsLeft: number, volume = 0.6): void {
  const ac = ensureAC();
  if (!ac || volume <= 0) return;
  if (ac.state === "suspended") void ac.resume().catch(() => {});
  const second = Math.max(1, Math.min(10, secondsLeft | 0));
  const fundamental = 720 + (10 - second) * 33;
  const start = ac.currentTime;
  const clamped = Math.max(0, Math.min(1, volume));
  for (const [index, frequency] of [fundamental, fundamental * 1.42].entries()) {
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.type = index === 0 ? "triangle" : "sine";
    o.frequency.setValueAtTime(frequency, start);
    const peak = clamped * (index === 0 ? 0.40 : 0.22);
    g.gain.setValueAtTime(0, start);
    g.gain.linearRampToValueAtTime(peak, start + 0.012);
    g.gain.setValueAtTime(peak, start + 0.125);
    g.gain.linearRampToValueAtTime(0, start + 0.18);
    o.connect(g).connect(arenaSoundOutput(ac));
    o.start(start);
    o.stop(start + 0.19);
  }
}

/* ─────────────────────── Fullscreen scoreboard shared UI ─────────────────────── */

/** Giant MM:SS clock digits — responsive, tabular-nums, no reflow at :00. Supports 320px screens. */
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
          animation: reducedMotion ? undefined : "ilwirArenaCountdownPulse 450ms ease-out forwards",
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
    return parts
      .slice(0, 4)
      .map((p) => p[0]?.toUpperCase() ?? "")
      .join("");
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
  const abbr = useMemo(() => (short && short.trim()) || deriveShortName(label), [short, label]);
  const primary = needsAbbrev ? abbr : label;
  const showCaption = needsAbbrev && label !== primary;
  const alignClass =
    align === "start"
      ? "text-left items-start"
      : align === "end"
        ? "text-right items-end"
        : "text-center items-center";
  return (
    <div
      className={`flex min-w-0 max-w-full flex-col ${alignClass}`}
      role="group"
      aria-label={label}
    >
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
  color,
}: {
  value?: string | number;
  children?: React.ReactNode;
  /** Standalone reference-board scores use amber; session Arena stays white. */
  color?: string;
}) {
  return (
    <div
      className="mx-auto max-w-full select-none text-center font-mono font-black tabular-nums leading-none text-white"
      style={{
        fontSize: "clamp(48px, 42cqw, 260px)",
        textShadow: "0 4px 32px rgba(0,0,0,0.6)",
        color,
      }}
    >
      {children ?? value}
    </div>
  );
});

/* ══════════════════════════════════════════════════════════════════════════
   ARENA PASS 2 — presentation primitives.
   HARD RULE: during live play (status === "running") ONLY the score-pop
   and final-10-countdown may animate. Every primitive below either fires
   at a state boundary (game_number change, status transition, buzzer)
   OR is a sub-perceptual ambient (breathe/drift ≥ 6s loop).
   All are additive, compositor-safe, reduced-motion + muted respecting.
   ══════════════════════════════════════════════════════════════════════════ */

/** One-shot keyframes injector (idempotent — de-duped by <style id>). */
export function ArenaMotionStyles() {
  return (
    <style
      id="ilwir-arena-motion"
      dangerouslySetInnerHTML={{
        __html: `
          @keyframes ilwirAccentBreathe {
            0%,100% { box-shadow: 0 0 0 0 rgba(255,255,255,0), 0 0 24px var(--ilwir-accent-glow, transparent); }
            50%     { box-shadow: 0 0 0 0 rgba(255,255,255,0), 0 0 44px var(--ilwir-accent-glow, transparent); }
          }
          @keyframes ilwirMeshDriftA {
            0%,100% { transform: translate3d(-6%, -4%, 0) scale(1); }
            50%     { transform: translate3d(6%, 4%, 0) scale(1.08); }
          }
          @keyframes ilwirMeshDriftB {
            0%,100% { transform: translate3d(6%, 4%, 0) scale(1.05); }
            50%     { transform: translate3d(-6%, -4%, 0) scale(0.98); }
          }
          @keyframes ilwirScorePopGlow {
            0%   { opacity: 0.55; transform: scale(0.85); }
            60%  { opacity: 0.25; transform: scale(1.18); }
            100% { opacity: 0;    transform: scale(1.32); }
          }
          @keyframes ilwirTeamEntranceLeft {
            0% { opacity: 0; transform: translate3d(-6%, 0, 0); }
            100% { opacity: 1; transform: translate3d(0, 0, 0); }
          }
          @keyframes ilwirTeamEntranceRight {
            0% { opacity: 0; transform: translate3d(6%, 0, 0); }
            100% { opacity: 1; transform: translate3d(0, 0, 0); }
          }
          @keyframes ilwirVsFlourish {
            0%   { opacity: 0; transform: scale(0.6); }
            30%  { opacity: 1; transform: scale(1); }
            80%  { opacity: 1; transform: scale(1); }
            100% { opacity: 0; transform: scale(1.1); }
          }
          @keyframes ilwirShineSweep {
            0%   { transform: translateX(-120%); }
            100% { transform: translateX(120%); }
          }
          @keyframes ilwirIgnitionIris {
            0%   { clip-path: circle(0% at 50% 50%); opacity: 0.9; }
            100% { clip-path: circle(140% at 50% 50%); opacity: 0; }
          }
          @keyframes ilwirAccentBarWipe {
            0%   { transform: scaleX(0); }
            100% { transform: scaleX(1); }
          }
          @media (prefers-reduced-motion: reduce) {
            .ilwir-anim-off, .ilwir-anim-off * { animation: none !important; transition: none !important; }
          }
        `,
      }}
    />
  );
}

/** Luxe radial mesh backdrop — two slow-drifting accent blobs, one per
 *  team. Reduced-motion → static gradient (no drift). Golden → warmer gold
 *  wash on top of the team tints. Absolute inset-0, aria-hidden, z-0. */
export function ArenaMeshBackdrop({
  leftColor,
  rightColor,
  reducedMotion,
  golden = false,
}: {
  leftColor: string;
  rightColor: string;
  reducedMotion: boolean;
  golden?: boolean;
}) {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 -z-0 overflow-hidden">
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(120% 90% at 50% 40%, rgba(15,23,42,0.65) 0%, rgba(0,0,0,0.92) 70%, #000 100%)",
        }}
      />
      <div
        className="absolute -left-[15%] top-[5%] h-[60vmin] w-[60vmin] rounded-full blur-3xl"
        style={{
          background: `radial-gradient(circle, ${leftColor}33 0%, ${leftColor}00 65%)`,
          animation: reducedMotion ? undefined : "ilwirMeshDriftA 26s ease-in-out infinite",
          willChange: reducedMotion ? undefined : "transform",
        }}
      />
      <div
        className="absolute -right-[15%] bottom-[5%] h-[60vmin] w-[60vmin] rounded-full blur-3xl"
        style={{
          background: `radial-gradient(circle, ${rightColor}33 0%, ${rightColor}00 65%)`,
          animation: reducedMotion ? undefined : "ilwirMeshDriftB 24s ease-in-out infinite",
          willChange: reducedMotion ? undefined : "transform",
        }}
      />
      {golden && (
        <div
          className="absolute inset-0"
          style={{
            background:
              "radial-gradient(90% 60% at 50% 90%, rgba(250,204,21,0.10) 0%, rgba(250,204,21,0) 70%)",
          }}
        />
      )}
    </div>
  );
}

/** Static ghosted "ILWIR" monogram behind the clock. 2–4% opacity, never
 *  animated. Aria-hidden. Sits absolute in the timer cell. */
export function ArenaMonogram({ tint = "#ffffff" }: { tint?: string }) {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 grid place-items-center">
      <span
        className="font-display font-black uppercase leading-none tracking-[0.32em] select-none"
        style={{
          fontSize: "min(28vw, 24vh)",
          color: tint,
          opacity: 0.03,
          letterSpacing: "0.36em",
        }}
      >
        ILWIR
      </span>
    </div>
  );
}

/** Team-color accent bar — ambient sub-perceptual breathe on the SHADOW
 *  only (never the bar itself). Reduced-motion → static bar, no glow. */
export function ArenaAccentBar({
  color,
  reducedMotion,
}: {
  color?: string | null;
  reducedMotion: boolean;
}) {
  const c = color ?? "#10b981";
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-x-0 top-0 h-1.5"
      style={
        {
          background: c,
          transformOrigin: "left center",
          animation: reducedMotion ? undefined : "ilwirAccentBreathe 7s ease-in-out infinite",
          // consumed by the breathe keyframes
          "--ilwir-accent-glow": `${c}55`,
        } as React.CSSProperties
      }
    />
  );
}

/** Score-pop color glow. Renders a one-shot radial glow keyed on
 *  `scoreKey` (usually the current score). Reduced-motion → renders
 *  nothing. Layer this ABSOLUTELY inside the score cell, behind the
 *  numeral. Compositor-only (transform/opacity), ~350ms. */
export function ArenaScoreGlow({
  color,
  scoreKey,
  reducedMotion,
}: {
  color?: string | null;
  scoreKey: number | string;
  reducedMotion: boolean;
}) {
  if (reducedMotion) return null;
  const c = color ?? "#10b981";
  return (
    <span
      aria-hidden
      key={`sg-${scoreKey}`}
      className="pointer-events-none absolute inset-0 -z-10 m-auto block rounded-full"
      style={{
        background: `radial-gradient(circle at 50% 50%, ${c}55 0%, ${c}00 60%)`,
        animation: "ilwirScorePopGlow 350ms ease-out forwards",
        willChange: "opacity, transform",
      }}
    />
  );
}

/** Team-card entrance on new game. Slides + fades in from its side. */
export function ArenaTeamEntrance({
  gameKey,
  side,
  reducedMotion,
  children,
  delayMs = 0,
}: {
  gameKey: number | string;
  side: "left" | "right";
  reducedMotion: boolean;
  children: React.ReactNode;
  delayMs?: number;
}) {
  if (reducedMotion) return <>{children}</>;
  return (
    <div
      key={`te-${side}-${gameKey}`}
      style={{
        animation: `${side === "left" ? "ilwirTeamEntranceLeft" : "ilwirTeamEntranceRight"} 250ms ease-out both`,
        animationDelay: `${delayMs}ms`,
        willChange: "transform, opacity",
      }}
    >
      {children}
    </div>
  );
}

/** Brief center-moat "vs" flourish on new game — 900ms one-shot. */
export function ArenaVsFlourish({
  gameKey,
  reducedMotion,
}: {
  gameKey: number | string;
  reducedMotion: boolean;
}) {
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    setVisible(true);
    const t = window.setTimeout(() => setVisible(false), 1100);
    return () => window.clearTimeout(t);
  }, [gameKey]);
  if (!visible || reducedMotion) return null;
  return (
    <span
      aria-hidden
      key={`vs-${gameKey}`}
      className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 font-display font-black uppercase text-white/80"
      style={{
        fontSize: "clamp(20px, 3vw, 44px)",
        letterSpacing: "0.32em",
        textShadow: "0 4px 24px rgba(0,0,0,0.6)",
        animation: "ilwirVsFlourish 900ms ease-out forwards",
      }}
    >
      vs
    </span>
  );
}

/** Static shine sweep over children (e.g. FULL TIME). One-shot, keyed
 *  by `trigger`. Reduced-motion → children only, no sweep. */
export function ArenaShineText({
  children,
  reducedMotion,
  trigger,
}: {
  children: React.ReactNode;
  reducedMotion: boolean;
  trigger: number | string;
}) {
  return (
    <span className="relative inline-block overflow-hidden">
      {children}
      {!reducedMotion && (
        <span
          aria-hidden
          key={`shine-${trigger}`}
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "linear-gradient(115deg, transparent 30%, rgba(255,255,255,0.65) 50%, transparent 70%)",
            mixBlendMode: "overlay",
            animation: "ilwirShineSweep 1200ms ease-out 120ms forwards",
          }}
        />
      )}
    </span>
  );
}

/** One-shot rising "whoosh" for the MATCH ON ignition. Silent if
 *  volume <= 0. ~380ms. */
export function fireIgnitionWhoosh(volume = 0.5): void {
  const ac = ensureAC();
  if (!ac || volume <= 0) return;
  const now = ac.currentTime;
  const dur = 0.38;
  // Noise buffer for the whoosh body.
  const buf = ac.createBuffer(1, Math.max(1, Math.floor(ac.sampleRate * dur)), ac.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
  const src = ac.createBufferSource();
  src.buffer = buf;
  const bp = ac.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.setValueAtTime(300, now);
  bp.frequency.exponentialRampToValueAtTime(2400, now + dur);
  bp.Q.value = 0.9;
  const g = ac.createGain();
  const peak = Math.max(0, Math.min(1, volume)) * 0.45;
  g.gain.setValueAtTime(0, now);
  g.gain.linearRampToValueAtTime(peak, now + 0.05);
  g.gain.linearRampToValueAtTime(0, now + dur);
  src.connect(bp).connect(g).connect(ac.destination);
  src.start(now);
  src.stop(now + dur + 0.02);
}

/** MATCH ON ignition — accent-color iris/wipe from center, one-shot on
 *  transitions to running. Fires whoosh once via Web Audio. Reduced-
 *  motion → no wipe. Muted / soundOn=false → silent. */
export function ArenaIgnitionWipe({
  triggerKey,
  color,
  reducedMotion,
  soundOn,
  volume,
}: {
  /** Any stable value that changes exactly once per ignition (e.g. game_number when transitioning to running). */
  triggerKey: number | string | null;
  color: string;
  reducedMotion: boolean;
  soundOn: boolean;
  volume: number;
}) {
  const firedRef = useRef<string | number | null>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (triggerKey == null) return;
    if (firedRef.current === triggerKey) return;
    firedRef.current = triggerKey;
    if (soundOn && volume > 0) {
      try {
        fireIgnitionWhoosh(volume);
      } catch {
        /* */
      }
    }
    if (reducedMotion) return;
    setVisible(true);
    const t = window.setTimeout(() => setVisible(false), 460);
    return () => window.clearTimeout(t);
  }, [triggerKey, soundOn, volume, reducedMotion]);
  if (!visible) return null;
  return (
    <div
      aria-hidden
      key={`ign-${triggerKey}`}
      className="pointer-events-none fixed inset-0 z-[70]"
      style={{
        background: `radial-gradient(circle at 50% 50%, ${color}66 0%, ${color}22 30%, ${color}00 65%)`,
        animation: "ilwirIgnitionIris 420ms ease-out forwards",
      }}
    />
  );
}

/** Static engraved final-score trophy plate. Renders on FULL TIME.
 *  No animation. Golden sessions get a warmer gradient + ring. */
export function ArenaFinalEngraving({
  leftLabel,
  rightLabel,
  leftScore,
  rightScore,
  prestige,
  isGolden = false,
}: {
  leftLabel: string;
  rightLabel: string;
  leftScore: number | string;
  rightScore: number | string;
  prestige?: string | null;
  isGolden?: boolean;
}) {
  const gold = isGolden;
  return (
    <div
      role="group"
      aria-label={`Final score. ${leftLabel} ${leftScore}, ${rightLabel} ${rightScore}.`}
      className="mx-auto mt-3 max-w-[min(92vw,720px)] rounded-2xl px-6 py-5 text-center"
      style={{
        background: gold
          ? "linear-gradient(180deg, rgba(250,204,21,0.18) 0%, rgba(0,0,0,0.55) 100%)"
          : "linear-gradient(180deg, rgba(255,255,255,0.08) 0%, rgba(0,0,0,0.55) 100%)",
        boxShadow: gold
          ? "inset 0 1px 0 rgba(255,255,255,0.35), inset 0 -1px 0 rgba(0,0,0,0.55), 0 0 0 1px rgba(250,204,21,0.45)"
          : "inset 0 1px 0 rgba(255,255,255,0.15), inset 0 -1px 0 rgba(0,0,0,0.55), 0 0 0 1px rgba(255,255,255,0.10)",
      }}
    >
      <div className="text-[10px] font-bold uppercase tracking-[0.32em] text-white/60">
        {gold ? "Golden Session · Full Time" : "Full Time"}
      </div>
      <div className="mt-2 grid grid-cols-[1fr_auto_1fr] items-baseline gap-3">
        <div className="truncate text-right font-display text-sm font-bold uppercase tracking-[0.22em] text-white/85">
          {leftLabel}
        </div>
        <div
          className="font-mono font-black tabular-nums leading-none text-white"
          style={{
            fontSize: "clamp(28px, 5vw, 56px)",
            textShadow: gold
              ? "0 2px 0 rgba(0,0,0,0.6), 0 0 24px rgba(250,204,21,0.55)"
              : "0 2px 0 rgba(0,0,0,0.6)",
          }}
        >
          {leftScore} <span className="mx-1 text-white/50">–</span> {rightScore}
        </div>
        <div className="truncate text-left font-display text-sm font-bold uppercase tracking-[0.22em] text-white/85">
          {rightLabel}
        </div>
      </div>
      {prestige ? (
        <div className="mt-2 font-display text-xs italic text-white/70">{prestige}</div>
      ) : null}
    </div>
  );
}

/** Pillar-tagged between-games rotator. Only shown when status is
 *  idle/ended — NEVER during live play. Rotates by game_number (seeded)
 *  so mirrored displays stay in sync. Cross-fade only, never a ticker. */
export function ArenaPillarQuote({
  gameNumber,
  status,
  reducedMotion,
}: {
  gameNumber: number;
  status: string;
  reducedMotion: boolean;
}) {
  const show = status === "idle" || status === "ended" || status === "paused";
  const lastPillarRef = useRef<IlwirPillar | null>(null);
  const q = useMemo(() => {
    const picked = pickIlwirPillarQuote(gameNumber, lastPillarRef.current);
    lastPillarRef.current = picked.pillar;
    return picked;
  }, [gameNumber]);
  if (!show) return null;
  return (
    <div
      key={`pq-${gameNumber}-${q.pillar}`}
      className="col-span-full flex flex-col items-center gap-1.5"
      role="status"
      aria-live="polite"
      style={{
        animation: reducedMotion ? undefined : "ilwirTeamEntranceLeft 300ms ease-out both",
      }}
    >
      <span
        className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-2.5 py-0.5 font-display text-[10px] font-bold uppercase tracking-[0.28em] text-white/75"
        aria-label={`ILWIR pillar: ${q.pillar}`}
      >
        <span className="h-1.5 w-1.5 rounded-full bg-white/70" aria-hidden />
        {q.pillar}
      </span>
      <p className="max-w-2xl text-center font-display text-sm font-semibold text-white/85 sm:text-base">
        {q.line}
      </p>
      {q.sub ? (
        <p className="max-w-2xl text-center font-display text-[11px] italic text-white/55 sm:text-xs">
          {q.sub}
        </p>
      ) : null}
    </div>
  );
}
