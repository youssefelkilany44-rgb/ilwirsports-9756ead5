import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

/** Realtime is a doorbell only; scoped server readers remain the authority. */
export function useSessionPublicRefresh(sessionId: string, onRefresh?: () => void) {
  const cache = useQueryClient();
  useEffect(() => {
    const refresh = () => {
      for (const key of ["session-public-gallery", "session-article-reviews", "own-session-review", "recap-public-live", "recap-xp-activity"])
        void cache.invalidateQueries({ queryKey: [key, sessionId] });
      onRefresh?.();
    };
    const channel = supabase.channel(`public-session-${sessionId}-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "session_reviews", filter: `session_id=eq.${sessionId}` }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "gallery_albums", filter: `session_id=eq.${sessionId}` }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "gallery_items" }, refresh).subscribe();
    const poll = window.setInterval(() => { if (document.visibilityState === "visible") refresh(); }, 60_000);
    window.addEventListener("focus", refresh);
    return () => { window.clearInterval(poll); window.removeEventListener("focus", refresh); void supabase.removeChannel(channel); };
  }, [sessionId, cache, onRefresh]);
}