/**
 * Subtle "pop" feedback via Web Audio API.
 * - No external assets, no preloading.
 * - Respects `prefers-reduced-motion` and a "muted" flag in localStorage.
 * - Lazily creates a single shared AudioContext on first user gesture.
 */

let ctx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor =
    (window.AudioContext as typeof AudioContext | undefined) ??
    ((window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext as typeof AudioContext | undefined);
  if (!Ctor) return null;
  if (!ctx) ctx = new Ctor();
  return ctx;
}

function isMuted(): boolean {
  if (typeof window === "undefined") return true;
  if (window.localStorage.getItem("ilwir:dm-sound-muted") === "1") return true;
  const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  return !!mq?.matches;
}

/** ~80ms downward-chirp blip at low volume. Safe to call in event handlers. */
export function playPop(): void {
  if (isMuted()) return;
  const ac = getCtx();
  if (!ac) return;
  try {
    // Resume on first user gesture (Safari/iOS).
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
    // best-effort; never throw out of feedback
  }
}

export function setDmSoundMuted(muted: boolean) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem("ilwir:dm-sound-muted", muted ? "1" : "0");
}

export function isDmSoundMuted(): boolean {
  if (typeof window === "undefined") return false;
  return window.localStorage.getItem("ilwir:dm-sound-muted") === "1";
}
