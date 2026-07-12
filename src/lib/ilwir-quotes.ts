/**
 * Shared ILWIR rotating quotes — 5 pillars (Iman · Leadership · Workrate ·
 * Ikhlās · Respect). Locker-room hype register, universally energizing —
 * NEVER quotes scripture verbatim. Max ~7 words on the hero line.
 *
 * Used by Arena (idle / between-game rotator) and Leaderboards. Reduced-
 * motion safe: callers swap on transition — no tickers, no autoplay.
 */

export type IlwirPillar = "Iman" | "Leadership" | "Workrate" | "Ikhlas" | "Respect";

export type IlwirPillarQuote = {
  pillar: IlwirPillar;
  line: string;
  /** Optional short second line — never longer than the first. */
  sub?: string;
};

/** Pillar-tagged pool. 2–4 lines per pillar. Locker-room voice. */
export const ILWIR_PILLAR_QUOTES: ReadonlyArray<IlwirPillarQuote> = [
  // Iman
  {
    pillar: "Iman",
    line: "Play like it counts — because it does.",
    sub: "Every rep is witnessed.",
  },
  { pillar: "Iman", line: "Belief on the whistle. Belief on the buzzer." },
  { pillar: "Iman", line: "Bigger than the scoreboard.", sub: "Play with purpose." },

  // Leadership
  { pillar: "Leadership", line: "Lift the player next to you." },
  { pillar: "Leadership", line: "Lead the pass. Lead the team." },
  { pillar: "Leadership", line: "Set the tone in the first minute." },
  { pillar: "Leadership", line: "Loud in the huddle. Louder in the run." },

  // Workrate
  { pillar: "Workrate", line: "Empty the tank. Refill it with pride." },
  { pillar: "Workrate", line: "Run for the one who can't." },
  { pillar: "Workrate", line: "Quiet feet. Loud heart." },
  { pillar: "Workrate", line: "The last minute is where legends live." },

  // Ikhlas
  { pillar: "Ikhlas", line: "No gallery to play for. Just the game." },
  { pillar: "Ikhlas", line: "Play the pass no one sees." },
  { pillar: "Ikhlas", line: "Work in silence. Let the scoreboard talk." },

  // Respect
  { pillar: "Respect", line: "Hard tackle. Clean heart." },
  { pillar: "Respect", line: "Respect the game. Respect the players." },
  { pillar: "Respect", line: "Winners help losers up." },
  { pillar: "Respect", line: "Leave the court better than you found it." },
];

/** Legacy flat quote list — kept for existing callers (leaderboards). */
export const ILWIR_QUOTES: ReadonlyArray<string> = ILWIR_PILLAR_QUOTES.map((q) => q.line);

/** Deterministic pick by rotation index (game number, mount tick, etc.). */
export function pickIlwirQuote(index: number): string {
  const n = ILWIR_QUOTES.length;
  const i = (((index | 0) % n) + n) % n;
  return ILWIR_QUOTES[i]!;
}

/**
 * Deterministic pillar-tagged pick. Seeded by `index` (e.g. game_number)
 * so mirrored displays stay in sync. Guarantees no repeat of the same
 * pillar as `lastPillar` — if the natural pick collides, advance by one
 * pillar bucket while keeping the choice deterministic.
 */
export function pickIlwirPillarQuote(
  index: number,
  lastPillar?: IlwirPillar | null,
): IlwirPillarQuote {
  const pool = ILWIR_PILLAR_QUOTES;
  const n = pool.length;
  let i = (((index | 0) % n) + n) % n;
  if (lastPillar && pool[i]!.pillar === lastPillar) {
    for (let step = 1; step < n; step++) {
      const j = (i + step) % n;
      if (pool[j]!.pillar !== lastPillar) {
        i = j;
        break;
      }
    }
  }
  return pool[i]!;
}
