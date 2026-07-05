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
import { memo } from "react";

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

/** Giant MM:SS clock digits — responsive to viewport / TV. */
export const ArenaDigits = memo(function ArenaDigits({ seconds }: { seconds: number }) {
  const s = Math.max(0, seconds | 0);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return (
    <span style={{ fontSize: "clamp(56px, min(24vw, 34vh), 520px)" }}>
      {m}:{r.toString().padStart(2, "0")}
    </span>
  );
});
