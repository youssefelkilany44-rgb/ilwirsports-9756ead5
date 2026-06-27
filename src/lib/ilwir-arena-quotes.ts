/**
 * ILWIR Arena rotating quotes.
 *
 * Curated short lines mixing the five pillars (Iman · Leadership ·
 * Workrate · Ikhlās · Respect), light deen, and sporty energy. Used
 * by the Arena idle screen and between-game (Next Game) view.
 *
 * Reduced-motion: callers swap the displayed line ONLY on game/state
 * transitions — no infinite tickers.
 */
export const ILWIR_ARENA_QUOTES: ReadonlyArray<string> = [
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

/**
 * Returns a deterministic-looking quote for a given index.
 * Use the current game number (or a rotation tick) as the index.
 */
export function pickArenaQuote(index: number): string {
  const i = ((index | 0) % ILWIR_ARENA_QUOTES.length + ILWIR_ARENA_QUOTES.length) %
    ILWIR_ARENA_QUOTES.length;
  return ILWIR_ARENA_QUOTES[i]!;
}
