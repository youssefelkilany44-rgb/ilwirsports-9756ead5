/**
 * Client-side live total XP for the signed-in user.
 *
 * The leaderboard snapshot refreshes every ~5 min — between refreshes the
 * user's own row would otherwise lag. This hook sums their xp_events on
 * mount and on every realtime INSERT so the "self" row stays live.
 *
 * READ-ONLY against XP logic: we only read, we never award.
 */
import { useEffect, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";

export function useMyTotalXp() {
  const { user, session } = useAuth();
  const userId = user?.id ?? null;
  const qc = useQueryClient();
  const key = ["my-total-xp", userId];

  const query = useQuery({
    queryKey: key,
    enabled: !!userId && !!session?.access_token,
    staleTime: 30_000,
    queryFn: async () => {
      if (!userId) return 0;
      const { data, error } = await supabase
        .from("xp_events")
        .select("amount")
        .eq("user_id", userId)
        .limit(50_000);
      if (error) return 0;
      return (data ?? []).reduce((s, r) => s + (r.amount ?? 0), 0);
    },
  });

  // Unique per hook-instance so multiple components mounting this hook
  // (e.g. XpGuidanceCard + LeaderboardsPage) don't collide on the same
  // channel name — Realtime rejects a second `.on()` on an already-
  // subscribed channel with "cannot add postgres_changes callbacks ... after subscribe()".
  const instanceIdRef = useRef<string>(Math.random().toString(36).slice(2));
  useEffect(() => {
    if (!userId) return;
    const ch = supabase
      .channel(`my-xp-live:${userId}:${instanceIdRef.current}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "xp_events", filter: `user_id=eq.${userId}` },
        () => qc.invalidateQueries({ queryKey: key }),
      )
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  return query.data ?? 0;
}
