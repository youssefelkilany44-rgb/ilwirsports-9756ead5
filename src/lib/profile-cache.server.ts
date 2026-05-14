/**
 * Server-side profile attachment helper with a short TTL in-memory cache.
 *
 * Centralises profile lookups by user id so repeated requests within the
 * same session (e.g. payments console + host dashboard navigations) don't
 * re-fetch the same `profiles` rows. Also provides a stable sort that
 * prioritises users with complete profile data (display name + avatar)
 * for a better host experience.
 *
 * Server-only — never import from client code.
 */

type Profile = {
  id: string;
  display_name: string | null;
  username: string | null;
  avatar_url: string | null;
};

const TTL_MS = 60_000; // 1 minute — long enough to dedupe page navigations
const cache = new Map<string, { p: Profile | null; at: number }>();

function fresh(at: number) {
  return Date.now() - at < TTL_MS;
}

export async function fetchProfilesByIds(
  supabase: any,
  userIds: Array<string | null | undefined>,
): Promise<Map<string, Profile | null>> {
  const ids = Array.from(
    new Set(userIds.filter((x): x is string => typeof x === "string" && !!x)),
  );
  const out = new Map<string, Profile | null>();
  const missing: string[] = [];

  for (const id of ids) {
    const hit = cache.get(id);
    if (hit && fresh(hit.at)) {
      out.set(id, hit.p);
    } else {
      missing.push(id);
    }
  }

  if (missing.length) {
    const { data, error } = await supabase
      .from("profiles")
      .select("id, display_name, username, avatar_url")
      .in("id", missing);
    if (error) throw error;
    const byId = new Map<string, Profile>(
      (data ?? []).map((p: Profile) => [p.id, p]),
    );
    for (const id of missing) {
      const p = byId.get(id) ?? null;
      cache.set(id, { p, at: Date.now() });
      out.set(id, p);
    }
  }

  return out;
}

/** Score 2 = name + avatar, 1 = name only, 0 = empty/missing. */
export function profileCompletenessScore(p: Profile | null | undefined): number {
  if (!p) return 0;
  const hasName = !!(p.display_name && p.display_name.trim()) ||
                  !!(p.username && p.username.trim());
  const hasAvatar = !!(p.avatar_url && p.avatar_url.trim());
  return (hasName ? 1 : 0) + (hasAvatar ? 1 : 0);
}

/** Sort copy of `rows` so entries with complete profiles come first. */
export function sortByProfileCompleteness<T extends { profiles?: Profile | null }>(
  rows: T[],
): T[] {
  return [...rows].sort(
    (a, b) =>
      profileCompletenessScore(b.profiles) - profileCompletenessScore(a.profiles),
  );
}

/**
 * Drop cached profile entries for the given user ids so the next
 * `fetchProfilesByIds` call re-reads fresh rows from the database. Call this
 * whenever a user mutates their profile (display_name / avatar_url / username)
 * so payments and participant lists never show stale names or avatars.
 */
export function invalidateProfileCache(
  userIds: Array<string | null | undefined>,
): number {
  let removed = 0;
  for (const id of userIds) {
    if (typeof id === "string" && id && cache.delete(id)) removed++;
  }
  return removed;
}

/** Flush the entire profile cache (e.g. on admin bulk profile imports). */
export function invalidateAllProfiles(): number {
  const n = cache.size;
  cache.clear();
  return n;
}
