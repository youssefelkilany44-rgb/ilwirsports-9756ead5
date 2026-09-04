/**
 * Live total XP for the signed-in user.
 *
 * The leaderboard snapshot refreshes every ~5 min. The authenticated server
 * function aggregates the caller's XP in the database, while this hook
 * invalidates that scalar after realtime inserts so the self row stays live.
 */
import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createSafeChannel } from "@/integrations/supabase/safe-channel";
import { useAuth } from "@/lib/auth";
import { useServerFn } from "@tanstack/react-start";
import { getMyTotalXp } from "@/lib/xp-total.functions";

export function useMyTotalXp() {
  const { user, session } = useAuth();
  const userId = user?.id ?? null;
  const qc = useQueryClient();
  const totalXpFn = useServerFn(getMyTotalXp);
  const key = ["my-total-xp", userId];

  const query = useQuery({
    queryKey: key,
    enabled: !!userId && !!session?.access_token,
    staleTime: 30_000,
    queryFn: () => totalXpFn(),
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
