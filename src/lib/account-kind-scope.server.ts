/**
 * Account-kind read-path scope.
 *
 * `public.account_classifications` (migration 20260702210938) is the only
 * record of whether a profile is a real player or an internal / test /
 * needs_classification account. `src/lib/admin-metric-scope.ts` holds the pure
 * predicate the admin metrics use ("only account_kind = real counts; orphan
 * profile rows never count"); this module is the read-path counterpart, so the
 * public surfaces and the metrics answer the same question the same way
 * instead of keeping two definitions.
 *
 * Two different states, deliberately handled differently:
 *
 *   - The classification read FAILS (env missing, DB slow, table unreadable):
 *     fail open. `realAccountUserIds()` returns null and every caller renders
 *     exactly what it renders today. A broken read must never blank a public
 *     page.
 *   - The read SUCCEEDS and an account has no row: that account is not real,
 *     and it is excluded. An unclassified account is not a real player, which
 *     is the same answer admin-metric-scope.ts gives.
 *
 * Read-only by construction: it selects, and never writes, deletes, relabels
 * or classifies anything. No session, club or membership row is modified.
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";

/** PostgREST caps a single response; past this many membership rows the club
 *  correction is skipped rather than computed from a truncated set. */
const MAX_MEMBER_ROWS = 1000;

/** Short process-local cache so one /sessions render does not repeat the read. */
const REAL_IDS_TTL_MS = 30_000;
let cachedRealIds: { value: Set<string> | null; at: number } | null = null;
let inflightRealIds: Promise<Set<string> | null> | null = null;

/**
 * User ids whose account is classified `real`.
 *
 * Cached briefly (30s per server instance) so public renders do not issue a
 * full account_classifications scan on every request. Returns null when the
 * classification read itself failed (callers fail open). An empty set is a
 * successful read that found no real account.
 */
export async function realAccountUserIds(): Promise<Set<string> | null> {
  if (cachedRealIds && Date.now() - cachedRealIds.at < REAL_IDS_TTL_MS) {
    return cachedRealIds.value;
  }
  if (inflightRealIds) return inflightRealIds;
  inflightRealIds = (async (): Promise<Set<string> | null> => {
    try {
      const { data, error } = await supabaseAdmin
        .from("account_classifications")
        .select("user_id, account_kind")
        .eq("account_kind", "real");
      if (error || !data) return null;
      const ids = (data as Array<{ user_id: string | null }>)
        .map((row) => row.user_id)
        .filter((id): id is string => !!id);
      return new Set(ids);
    } catch {
      return null;
    }
  })();
  try {
    const value = await inflightRealIds;
    cachedRealIds = { value, at: Date.now() };
    return value;
  } finally {
    inflightRealIds = null;
  }
}

/**
 * Per-club count of members whose account is not real.
 *
 * `clubs.member_count` is a stored counter kept by a trigger over every
 * `club_members` row, so it includes test, internal and unclassified members.
 * This returns the amount a read path must subtract to show a real-player club
 * size. It is a stopgap until the stored column itself counts real accounts
 * only (follow-up migration); it fails open on any doubt.
 */
export async function nonRealMemberCountByClub(
  clubIds: readonly string[],
  realIds: ReadonlySet<string>,
): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (clubIds.length === 0) return out;
  try {
    const { data, error } = await supabaseAdmin
      .from("club_members")
      .select("club_id, user_id")
      .in("club_id", clubIds as string[])
      .limit(MAX_MEMBER_ROWS);
    if (error || !data) return out;
    const rows = data as Array<{ club_id: string | null; user_id: string | null }>;
    if (rows.length >= MAX_MEMBER_ROWS) return out;
    for (const row of rows) {
      if (!row.club_id || !row.user_id) continue;
      if (realIds.has(row.user_id)) continue;
      out.set(row.club_id, (out.get(row.club_id) ?? 0) + 1);
    }
  } catch {
    return out;
  }
  return out;
}
