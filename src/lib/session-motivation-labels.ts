/** Encouragement only: none of these labels asserts occupancy or player history. */
export const SAFE_SESSION_MOTIVATIONS = [
  "Play with purpose",
  "Bring your A-game",
  "Teamwork starts here",
  "Respect every player",
  "Ready for the pitch",
  "Move with intention",
  "Play with heart",
  "Stronger together",
] as const;

const safeLabels: ReadonlySet<string> = new Set(SAFE_SESSION_MOTIVATIONS);

/** Accept only curated copy, including when an external generator supplies a label. */
export function selectSessionMotivation(sessionId: string, candidate: unknown): string {
  if (typeof candidate === "string") {
    const label = candidate.trim();
    if (safeLabels.has(label)) return label;
  }

  let hash = 0;
  for (let i = 0; i < sessionId.length; i += 1) {
    hash = (hash << 5) - hash + sessionId.charCodeAt(i);
    hash |= 0;
  }
  return SAFE_SESSION_MOTIVATIONS[Math.abs(hash) % SAFE_SESSION_MOTIVATIONS.length];
}
