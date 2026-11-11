/**
 * ILWIR Arena Announcer — Web Speech API voice layer.
 *
 * Reusable hook for the arena voice ("Welcome…", "{Team} scores!", MVP,
 * full-time). Designed so the upcoming standalone /staff/arena can import
 * the exact same voice.
 *
 * OFFLINE-SAFE:
 *   - Loads voices on `voiceschanged` (they populate async).
 *   - Prefers voices where `localService === true` so speech works with
 *     no internet.
 *   - If no suitable local voice exists, `speak()` becomes a no-op
 *     (silent, no crash) — never blocks the arena.
 *
 * ANTI-ANNOY:
 *   - Respects an external `enabled` toggle (persisted by caller).
 *   - Respects an external `muted` flag (buzzer mute → announcer silent too).
 *   - Cancels a stale utterance if a newer high-priority event fires
 *     (score/MVP/full-time) so the voice never overlaps itself.
 *   - `dedupeKey` collapses identical repeated pushes within ~1.2s.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ArenaSportConfig } from "@/lib/arena-sport-config";

const STORAGE_KEY = "arena:announcer";

export function loadAnnouncerEnabled(): boolean {
  // Voice begins only after an explicit Start tap. Make that premium experience
  // available by default, while preserving an existing opt-out permanently.
  if (typeof window === "undefined") return true;
  try {
    return window.localStorage.getItem(STORAGE_KEY) !== "0";
  } catch {
    return true;
  }
}
export function saveAnnouncerEnabled(on: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, on ? "1" : "0");
  } catch {
    /* ignore */
  }
}

/** Per-sport score word driven by the existing arena sport config. */
export function announcerScoreWord(cfg: ArenaSportConfig, sport?: string | null): string {
  if (sport === "Basketball") return "Bucket";
  // Reuse the existing per-sport unit label ("Goal" / "Point" / "Run" / "Try" / …).
  const w = (cfg.scoreUnitLabel ?? "").trim();
  return w || "Score";
}

/** Pick the best local voice (English preferred, ms-MY accepted). */
export function pickLocalArenaVoice(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  if (!voices.length) return null;
  const locals = voices.filter((v) => v.localService);
  if (!locals.length) return null; // Remote voices cannot make an offline promise.
  // Prefer clearly named local masculine voices when installed.
  // Voice gender is not a standard Web Speech property; this is best effort.
  const masculine = locals.filter((v) =>
    /\b(david|daniel|guy|george|mark|alex|fred|aaron|arthur|male)\b/i.test(v.name ?? "")
  );
  const pool = masculine.length ? masculine : locals;
  // Preference order: en-GB → en-US → any en → ms-MY → other local; never use remote voices.
  const byLang = (langPrefix: string) =>
    pool.find((v) => v.lang?.toLowerCase().startsWith(langPrefix));
  return byLang("en-gb") ?? byLang("en-us") ?? byLang("en") ?? byLang("ms") ?? pool[0] ?? null;
}

export interface UseArenaAnnouncerOptions {
  enabled: boolean;
  muted: boolean;
}

export interface ArenaAnnouncer {
  /** True when a local voice is available and can actually speak offline. */
  ready: boolean;
  /** True if the browser supports speechSynthesis at all. */
  supported: boolean;
  /**
   * Speak a line. Silent no-op when disabled/muted/no voice.
   * `priority: "high"` cancels any pending/current utterance first
   * (goal, MVP, full-time). `priority: "low"` skips if something is
   * already speaking (welcome, marketing).
   */
  speak: (text: string, opts?: { priority?: "high" | "low"; dedupeKey?: string }) => void;
  /** Stops any in-flight utterance immediately. */
  cancel: () => void;
}

export function useArenaAnnouncer(opts: UseArenaAnnouncerOptions): ArenaAnnouncer {
  const { enabled, muted } = opts;
  const [voice, setVoice] = useState<SpeechSynthesisVoice | null>(null);
  const supported = typeof window !== "undefined" && typeof window.speechSynthesis !== "undefined";

  // Voices load async — the `voiceschanged` event fires when the OS list
  // is populated. Some browsers also need a synchronous kick.
  useEffect(() => {
    if (!supported) return;
    const synth = window.speechSynthesis;
    const refresh = () => {
      const v = pickLocalArenaVoice(synth.getVoices());
      setVoice(v);
    };
    refresh();
    synth.addEventListener?.("voiceschanged", refresh);
    return () => {
      synth.removeEventListener?.("voiceschanged", refresh);
    };
  }, [supported]);

  // Dedupe recent identical utterances (prevents realtime double-fires).
  const lastRef = useRef<{ key: string; at: number } | null>(null);

  const cancel = useCallback(() => {
    if (!supported) return;
    try {
      window.speechSynthesis.cancel();
    } catch {
      /* ignore */
    }
  }, [supported]);

  const speak = useCallback<ArenaAnnouncer["speak"]>(
    (text, o) => {
      if (!supported || !enabled || muted || !voice) return;
      const trimmed = (text ?? "").trim();
      if (!trimmed) return;
      const key = o?.dedupeKey ?? trimmed;
      const now = Date.now();
      const last = lastRef.current;
      if (last && last.key === key && now - last.at < 1200) return;
      lastRef.current = { key, at: now };

      const synth = window.speechSynthesis;
      const priority = o?.priority ?? "high";
      try {
        if (priority === "low" && (synth.speaking || synth.pending)) return;
        if (priority === "high") synth.cancel();
        const u = new SpeechSynthesisUtterance(trimmed);
        u.voice = voice;
        u.lang = voice.lang || "en-US";
        u.rate = 0.94;
        u.pitch = 0.86;
        u.volume = 1;
        synth.speak(u);
      } catch {
        /* ignore — announcer must never crash the arena */
      }
    },
    [supported, enabled, muted, voice],
  );

  // If the announcer gets disabled or the arena is muted mid-utterance,
  // stop talking immediately.
  useEffect(() => {
    if (!enabled || muted) cancel();
  }, [enabled, muted, cancel]);

  return useMemo(
    () => ({ ready: !!voice, supported, speak, cancel }),
    [voice, supported, speak, cancel],
  );
}
