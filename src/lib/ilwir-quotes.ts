/**
 * Shared ILWIR rotating quotes — 5 pillars (Iman · Leadership · Workrate ·
 * Ikhlās · Respect), light deen, energetic-sporty tone.
 *
 * Used by Arena (idle / between-game) and Leaderboards (encouragement).
 * Reduced-motion safe: callers swap on mount/refresh — no infinite tickers.
 */
export const ILWIR_QUOTES: ReadonlyArray<string> = [
  "Sweat is a sadaqah for the body.",
  "Strong body, soft heart. Workrate and Ikhlās.",
  "No ego on this court. Just ILWIR.",
  "Finish the game you started — that's Respect.",
  "Move your body. It's an amānah.",
  "Lead the pass. Lead the team. Leadership.",
  "Iman first. Effort always.",
  "Play hard. Play clean. Walk humble.",
  "Your hustle is your du'a in motion.",
  "Win or lose, leave the court better than you found it.",
  "Brotherhood is the best assist.",
  "Strength is sunnah. Train like it matters.",
  "Quiet feet. Loud heart.",
  "Discipline is freedom in motion.",
  "Run for those who can't. Workrate.",
  "Respect the game. Respect the players.",
];

/** Deterministic pick by rotation index (game number, mount tick, etc.). */
export function pickIlwirQuote(index: number): string {
  const n = ILWIR_QUOTES.length;
  const i = (((index | 0) % n) + n) % n;
  return ILWIR_QUOTES[i]!;
}
