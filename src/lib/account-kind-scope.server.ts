/**
 * Account-kind read-path scope.
 *
 * `public.account_classifications` (migration 20260702210938) is the only
 * record of whether a profile is a real player or an internal / test /
 * needs_classification account. `admin-metric-scope.ts` holds the pure
 * predicate the admin metrics use; this module is the read-path counterpart
 * for public surfaces, which must not present a non-real account as a real
 * player.
 *
 * Read-only by construction: it selects, and never writes, deletes, relabels
 * or classifies anything. No session, club or membership row is modified.
 *
 * Failure behaviour is deliberately fail-open. If the classification read
 * fails (env missing, DB slow, table unreadable) the caller gets an empty set
 * and the page renders exactly as it does today. A broken classification read
 * must never blank a public page.
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";

/** Above this many classified accounts the membership lookup is skipped: a
 *  URL-sized `in` list is not worth a slow public page. Fail-open, as above. */
const MAX_IDS_FOR_LOOKUP = 500;

/** User ids whose account is explicitly classified as something other than `real`. */
export async function nonRealAccountUserIds(): Promise<Set<string>> {
  try {
    const { data, error } = await supabaseAdmin
      .from("account_classifications")
      .select("user_id, account_kind")
      .neq("account_kind", "real");
    if (error || !data) return new Set();
    const ids = (data as Array<{ user_id: string | null }>)
      .map((row) => row.user_id)
      .filter((id): id is string => !!id);
    return new Set(ids);
  } catch {
    return new Set();
  }
}

/**
 * Per-club count of members whose account is not real.
 *
 * `clubs.member_count` is a stored counter kept by a trigger over every
 * `club_members` row, so it includes test and internal members. This returns
 * the amount a read path must subtract to show a real-player club size. Pass
 * `nonRealIds` when the caller already has it, to avoid a second lookup.
 */
export async function nonRealMemberCountByClub(
  clubIds: readonly string[],
  nonRealIds?: ReadonlySet<string>,
): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (clubIds.length === 0) return out;
  const ids = nonRealIds ?? (await nonRealAccountUserIds());
  if (ids.size === 0 || ids.size > MAX_IDS_FOR_LOOKUP) return out;
  try {
    const { data, error } = await supabaseAdmin
      .from("club_members")
      .select("club_id, user_id")
      .in("club_id", clubIds as string[])
      .in("user_id", Array.from(ids));
    if (error || !data) return out;
    for (const row of data as Array<{ club_id: string | null }>) {
      if (!row.club_id) continue;
      out.set(row.club_id, (out.get(row.club_id) ?? 0) + 1);
    }
  } catch {
    return out;
  }
  return out;
}
