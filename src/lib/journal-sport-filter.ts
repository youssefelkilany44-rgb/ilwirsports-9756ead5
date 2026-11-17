/**
 * Spec036 R192: the sport hub's /blog?sport=<slug> deep-link must actually
 * select that sport. This is presentation-only; /blog remains the one canonical
 * index page so parameter variants do not become search doorway pages.
 */
const STATIC_SPORTS = ["futsal", "badminton", "football", "padel", "pickleball", "basketball", "running", "tennis", "cycling", "volleyball", "cricket", "netball"] as const;

export function parseJournalSport(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const sport = value.trim().toLowerCase();
  return /^[a-z][a-z0-9-]{0,31}$/.test(sport) ? sport : null;
}

/** Static guides have no CMS sport field; infer only explicit named sports. */
export function inferStaticJournalSport(slug: string): string | null {
  const chunks = String(slug).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  return STATIC_SPORTS.find(sport => chunks.includes(sport)) ?? null;
}

export function filterJournalBySport<T extends { sportSlug: string | null }>(
  rows: readonly T[], sport: string | null,
): T[] {
  if (!sport) return [...rows];
  return rows.filter(item => item.sportSlug === sport);
}
