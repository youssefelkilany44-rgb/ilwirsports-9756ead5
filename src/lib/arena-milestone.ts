/** Local/offline Arena commentary: brief, one-time threshold cues. */
export type ArenaMilestone = 60 | 30;

const ONE_MINUTE_PILLARS = [
  "One minute left. Play with iman and integrity.",
  "One minute left. Lead with calm and courage.",
  "One minute left. Workrate until the whistle.",
  "One minute left. Play with ikhlas, not ego.",
  "One minute left. Respect the game and each other.",
] as const;

/** Deterministic variety across games — no network, no random repetition mid-game. */
export function arenaMilestoneLine(mark: ArenaMilestone, game: number): string {
  if (mark === 30) return "Thirty seconds left.";
  const index =
    Math.abs(Math.trunc(Number.isFinite(game) ? game - 1 : 0)) % ONE_MINUTE_PILLARS.length;
  return ONE_MINUTE_PILLARS[index];
}

/**
 * Prefer the latest relevant checkpoint after a throttled/background tick.
 * Do not announce a milestone right when a short game starts, or during 10→0.
 */
export function crossedArenaMilestone(
  previous: number,
  current: number,
  duration: number,
): ArenaMilestone | null {
  if (![previous, current, duration].every(Number.isFinite) || current <= 10 || previous <= current)
    return null;
  if (duration > 30 && previous > 30 && current <= 30) return 30;
  if (duration > 60 && previous > 60 && current <= 60) return 60;
  return null;
}
