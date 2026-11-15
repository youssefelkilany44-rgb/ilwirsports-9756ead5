import { useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

const FALLBACK_REFRESH_MS = 20_000;

/**
 * Public Realtime is an invalidation bell, not a data transport.
 * The matching DB trigger broadcasts only { version: 1 } for a public session
 * when a public review or album/media changes. Restricted reviewers' rows
 * and all photos/XP must still pass their existing server readers and RLS.
 *
 * Postgres Changes on session_reviews/gallery were previously inert: those
 * sensitive tables are NOT in the supabase_realtime publication. Never add
 * raw review records to the publication or grant unrestricted SELECT.
 */
export function useSessionPublicRefresh(sessionId: string, onRefresh?: () => void) {
  const cache = useQueryClient();
  const notifyRef = useRef(onRefresh);
  useEffect(() => {
    notifyRef.current = onRefresh;
  }, [onRefresh]);

  useEffect(() => {
    if (!/^[a-f0-9-]{36}$/i.test(sessionId)) return;

    const refresh = () => {
      for (const key of [
        "session-public-gallery",
        "session-article-reviews",
        "own-session-review",
        "recap-public-live",
        "recap-xp-activity",
      ]) {
        void cache.invalidateQueries({ queryKey: [key, sessionId] });
      }
      notifyRef.current?.();
    };

    // Anyone can send to a public channel. Rate-limit invalidations so a
    // malicious publisher cannot force unlimited server refetches.
    let lastBroadcastAt = Number.NEGATIVE_INFINITY;
    const onBroadcast = () => {
      const now = Date.now();
      if (now - lastBroadcastAt < 2_000) return;
      lastBroadcastAt = now;
      refresh();
    };
    // Public broadcast contains no reviewer, image, vote, attendance or XP data.
    const channel = supabase
      .channel(`ilwir-public-session:${sessionId}`, { config: { private: false } })
      .on("broadcast", { event: "refresh" }, onBroadcast)
      .subscribe((status) => {
        // Reconcile any messages missed while disconnected; no manual reload.
        if (status === "SUBSCRIBED") refresh();
      });

    const refreshIfVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    // Polling is a fallback when Supabase Realtime transport is unavailable.
    // Restrict to visible tabs; QueryClient consolidates identical fetches.
    const poll = window.setInterval(refreshIfVisible, FALLBACK_REFRESH_MS);
    window.addEventListener("focus", refresh);
    window.addEventListener("online", refresh);
    document.addEventListener("visibilitychange", refreshIfVisible);

    return () => {
      window.clearInterval(poll);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("online", refresh);
      document.removeEventListener("visibilitychange", refreshIfVisible);
      void supabase.removeChannel(channel);
    };
  }, [sessionId, cache]);
}
