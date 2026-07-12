/**
 * Subtle "pop" feedback via Web Audio API.
 * - No external assets, no preloading.
 * - Respects `prefers-reduced-motion` and a per-user "muted" flag in localStorage.
 * - Lazily creates a single shared AudioContext on first user gesture.
 *
 * Mute preference is scoped per user (`ilwir:dm-sound-muted:<userId>`) so that
 * switching logins on the same browser preserves each user's choice across sessions.
 * Legacy unscoped key (`ilwir:dm-sound-muted`) is migrated on first read.
 */

let ctx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor =
    (window.AudioContext as typeof AudioContext | undefined) ??
    ((window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext as
      | typeof AudioContext
      | undefined);
  if (!Ctor) return null;
  if (!ctx) ctx = new Ctor();
  return ctx;
}

const LEGACY_KEY = "ilwir:dm-sound-muted";
function muteKey(userId?: string | null) {
  return userId ? `${LEGACY_KEY}:${userId}` : LEGACY_KEY;
}

function readMuted(userId?: string | null): boolean {
  if (typeof window === "undefined") return false;
  const ls = window.localStorage;
  const scoped = ls.getItem(muteKey(userId));
  if (scoped !== null) return scoped === "1";
  // Migrate legacy global flag the first time a user is known.
  const legacy = ls.getItem(LEGACY_KEY);
  if (legacy !== null && userId) {
    ls.setItem(muteKey(userId), legacy);
    return legacy === "1";
  }
  return false;
}

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  return !!window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
}

/** ~80ms downward-chirp blip at low volume. Safe to call in event handlers. */
export function playPop(userId?: string | null): void {
  if (readMuted(userId)) return;
  if (prefersReducedMotion()) return;
  const ac = getCtx();
  if (!ac) return;
  try {
    if (ac.state === "suspended") void ac.resume();

    const t0 = ac.currentTime;
    const osc = ac.createOscillator();
    const gain = ac.createGain();

    osc.type = "sine";
    osc.frequency.setValueAtTime(880, t0);
    osc.frequency.exponentialRampToValueAtTime(520, t0 + 0.09);

    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(0.08, t0 + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.1);

    osc.connect(gain).connect(ac.destination);
    osc.start(t0);
    osc.stop(t0 + 0.12);
  } catch {
    /* best-effort */
  }
}

export function setDmSoundMuted(muted: boolean, userId?: string | null) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(muteKey(userId), muted ? "1" : "0");
}

export function isDmSoundMuted(userId?: string | null): boolean {
  return readMuted(userId);
}
