import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/integrations/supabase/client";
import { createSafeChannel } from "@/integrations/supabase/safe-channel";
import { levelFromXp } from "@/lib/xp-utils";

/**
 * Level-Up detector.
 *
 * Watches the authenticated user's total XP and surfaces a "crossed boundary"
 * event when a fresh `xp_events` insert pushes their computed level higher.
 *
 * Strategy (READ-ONLY against XP logic):
 *  1. Pull the current total via `xp_events.amount` aggregate on mount.
 *  2. Subscribe to realtime INSERTs on `xp_events` filtered by `user_id`.
 *  3. On each insert, refetch the total. Compare prior `levelFromXp(total)`
 *     with the new one. If higher, emit `{ from, to }`. If multiple levels
 *     are crossed at once, callers should celebrate the highest reached.
 *
 * The first observed total is a silent baseline — no celebration fires on
 * page load even if the user is mid-level. Celebrations are strictly tied
 * to an XP delta observed live.
 */
export function useLevelUpDetector() {
  const { user, session } = useAuth();
  const userId = user?.id ?? null;
  const baselineRef = useRef<number | null>(null);
  const [crossing, setCrossing] = useState<{ from: number; to: number; xp: number } | null>(null);

  const { data: total, refetch } = useQuery({
    queryKey: ["xp-total-detector", userId],
    enabled: !!userId && !!session?.access_token,
    staleTime: 60_000,
    queryFn: async () => {
      if (!userId) return 0;
      const { data, error } = await supabase
        .from("xp_events")
        .select("amount")
        .eq("user_id", userId)
        .limit(50_000);
      if (error) return 0;
      return (data ?? []).reduce((sum, row) => sum + (row.amount ?? 0), 0);
    },
  });

  // Seed baseline on first observation; never celebrate cold-load state.
  useEffect(() => {
    if (typeof total !== "number") return;
    if (baselineRef.current === null) {
      baselineRef.current = total;
      return;
    }
    if (total <= baselineRef.current) return;
    const prevLevel = levelFromXp(baselineRef.current).level;
    const nextLevel = levelFromXp(total).level;
    baselineRef.current = total;
    if (nextLevel > prevLevel) {
      setCrossing({ from: prevLevel, to: nextLevel, xp: total });
    }
  }, [total]);

  // Realtime: any new xp_events row for this user triggers a refetch.
  // Per-instance suffix so multiple mounts (StrictMode, or this hook used
  // alongside XpRealtimeWatcher) never collide on the same channel.
  const detectorIdRef = useRef<string>(Math.random().toString(36).slice(2));
  useEffect(() => {
    if (!userId) return;
    const channel = supabase
      .channel(`xp-detector:${userId}:${detectorIdRef.current}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "xp_events", filter: `user_id=eq.${userId}` },
        () => {
          refetch();
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [userId, refetch]);

  return {
    crossing,
    dismiss: () => setCrossing(null),
  };
}
