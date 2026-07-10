/**
 * Resolves ILWIR display tier for a set of user IDs by joining active
 * `memberships`. Maps DB enum → PlayerAvatar prop:
 *   - "elite"       → "elite"  (gold ring)
 *   - "pro"|"plus"  → "pro"    (emerald ring)
 *   - everything else / no active row → null (default ring)
 *
 * Kept as a small helper so admin lists, blocked-users, arena rosters, and
 * public city pages can share one query shape.
 */
import { supabase } from "@/integrations/supabase/client";

export type DisplayTier = "pro" | "elite" | null;

const mapTier = (t: string | null | undefined): DisplayTier => {
  if (t === "elite") return "elite";
  if (t === "pro" || t === "plus") return "pro";
  return null;
};

export async function resolveMembershipTiers(
  userIds: (string | null | undefined)[],
): Promise<Record<string, DisplayTier>> {
  const ids = Array.from(new Set(userIds.filter(Boolean))) as string[];
  if (!ids.length) return {};
  const { data } = await supabase
    .from("memberships")
    .select("user_id, tier, status, period_end")
    .in("user_id", ids)
    .eq("status", "active");
  const map: Record<string, DisplayTier> = {};
  for (const row of (data as any[]) ?? []) {
    const tier = mapTier(row.tier);
    // Keep the strongest tier if a user somehow has multiple rows.
    if (tier && (map[row.user_id] !== "elite")) map[row.user_id] = tier;
  }
  return map;
}
