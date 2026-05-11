// Lightweight haptic helper with global enable flag + cooldown so rapid
// repeated taps/swipes don't fire dozens of vibrations in a row.

let enabled = true;
let lastFiredAt = 0;
let cooldownMs = 60; // tuned for swipe/tap bursts

export function setHapticEnabled(value: boolean) {
  enabled = value;
}

export function isHapticEnabled() {
  return enabled;
}

export function setHapticCooldown(ms: number) {
  cooldownMs = Math.max(0, ms);
}

export function haptic(pattern: number | number[] = 10, opts?: { force?: boolean }) {
  if (!enabled && !opts?.force) return;
  if (typeof navigator === "undefined") return;
  const now = Date.now();
  if (!opts?.force && now - lastFiredAt < cooldownMs) return;
  lastFiredAt = now;
  try {
    (navigator as unknown as { vibrate?: (p: number | number[]) => boolean }).vibrate?.(pattern);
  } catch {
    /* noop */
  }
}

// Milestone haptic — bypasses cooldown for streak/target moments.
export function milestoneHaptic(pattern: number | number[] = [12, 40, 18, 40, 24]) {
  haptic(pattern, { force: true });
}
