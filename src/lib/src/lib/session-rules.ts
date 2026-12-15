// Pure rules shared by the session wizard, the article automation and their
// property tests. Nothing here touches Supabase, React or the network, so the
// invariants can be tested over generated inputs instead of a repro.

export const SEED_WEEKDAY = /\b(Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday)\b/;
const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/**
 * A seed title carries a weekday ("Friday Night Futsal"), but the date is chosen
 * separately. Left alone, a host who books a Thursday gets a card that says
 * Friday. The weekday has to follow the date it belongs to.
 */
export function alignSeedToDate(seed: string, startAt: string): string {
  if (!seed) return seed;
  const when = startAt ? new Date(startAt) : null;
  if (!when || isNaN(when.getTime())) return seed;
  if (!SEED_WEEKDAY.test(seed)) return seed;
  return seed.replace(SEED_WEEKDAY, WEEKDAY_NAMES[when.getDay()]);
}

/**
 * True when `title` is this seed with any weekday in its weekday slot - i.e. a
 * seed we generated, not words the host typed. Any weekday, because a title
 * already aligned to an earlier date must still be recognised as derived.
 */
export function isSeedDerived(title: string, seed: string): boolean {
  if (!seed) return false;
  if (!SEED_WEEKDAY.test(seed)) return title === seed;
  const escaped = seed.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = escaped.replace(
    SEED_WEEKDAY,
    "(?:Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday)",
  );
  return new RegExp(`^${pattern}$`).test(title);
}

/**
 * A story about a fixture that has not been played describes something that has
 * not happened. Nothing may be published about a session before this is true.
 */
export function hasSessionEnded(session: { status?: string | null; end_at?: string | null }): boolean {
  if (["cancelled", "canceled"].includes(String(session.status ?? "").toLowerCase())) return false;
  if (session.status === "completed") return true;
  const endMs = session.end_at ? Date.parse(session.end_at) : Number.NaN;
  return Number.isFinite(endMs) && endMs <= Date.now();
}
