/**
 * Client-side live total XP for the signed-in user.
 *
 * The leaderboard snapshot refreshes every ~5 min — between refreshes the
 * user's own row would otherwise lag. This hook sums their xp_events on
 * mount and on every realtime INSERT so the "self" row stays live.
 *
 * READ-ONLY against XP logic: we only read, we never award.
 */
import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { createSafeChannel } from "@/integrations/supabase/safe-channel";
import { useAuth } from "@/lib/auth";
import { excludeNonXpReasons } from "@/lib/scoring/xp-reasons";

export async function readMyTotalXp(userId: string): Promise<number> {
  const { data, error } = await excludeNonXpReasons(
    supabase.from("xp_events").select("amount").eq("user_id", userId),
  ).limit(50_000);
  if (error) throw new Error(`Unable to read total XP: ${error.message}`);
  return (data ?? []).reduce((sum, row) => sum + (row.amount ?? 0), 0);
}

export function useMyTotalXp() {
  const { user, session } = useAuth();
  const userId = user?.id ?? null;
  const qc = useQueryClient();
  const key = ["my-total-xp", userId];

  const query = useQuery({
    queryKey: key,
    enabled: !!userId && !!session?.access_token,
    staleTime: 30_000,
    queryFn: () => readMyTotalXp(userId!),
  });

  useEffect(() => {
    if (!userId) return;
    return createSafeChannel(`my-xp-live:${userId}`, (ch) =>
      ch.on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "xp_events", filter: `user_id=eq.${userId}` },
        () => qc.invalidateQueries({ queryKey: key }),
      ),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  return {
    totalXp: query.data ?? null,
    isLoading: query.isLoading,
    isError: query.isError,
  };
}
