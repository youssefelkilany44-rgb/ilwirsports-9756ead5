/**
 * A102: strictly opt-in, private joined-player package labels.
 * No public user-ID feed, and no requests for standard sessions.
 */
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import {
  SPLIT_HALVES_RELEASE_ENABLED,
  splitHalvesTierLabel,
} from "@/lib/sessions/split-halves";

export function useSessionSplitHalvesBadges(
  sessionId: string,
  viewerId: string | null,
  halvesCount: number | null | undefined,
) {
  return useQuery<Record<string, string>>({
    queryKey: ["session-split-halves-badges", sessionId, viewerId, halvesCount],
    enabled: SPLIT_HALVES_RELEASE_ENABLED && !!viewerId &&
      !!halvesCount && halvesCount >= 2 && halvesCount <= 4,
    queryFn: async () => {
      const { data, error } = await supabase.rpc(
        "get_session_split_halves_badges" as never,
        { p_session_id: sessionId } as never,
      ) as { data: { user_id: string; halves_selected: number }[] | null; error: { message: string } | null };
      if (error) throw new Error(error.message);
      const badges: Record<string, string> = {};
      for (const row of data ?? []) {
        if (!row.user_id || typeof row.halves_selected !== "number" || !halvesCount) continue;
        if (row.halves_selected < 1 || row.halves_selected > halvesCount) continue;
        badges[row.user_id] = splitHalvesTierLabel(row.halves_selected, halvesCount);
      }
      return badges;
    },
    staleTime: 12_000,
    refetchInterval: 15_000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
    retry: 1,
  });
}
