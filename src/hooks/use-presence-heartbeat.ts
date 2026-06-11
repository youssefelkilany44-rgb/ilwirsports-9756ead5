/**
 * Lightweight presence heartbeat: pings server when the app is focused.
 * Throttled to one ping per 60s. Used by the social graph to show "active
 * today" dots on player avatars and quick sheet.
 */
import { useEffect, useRef } from "react";
import { useServerFn } from "@tanstack/react-start";
import { heartbeatPresence } from "@/lib/social.functions";
import { supabase } from "@/integrations/supabase/client";
import { currentSession } from "@/lib/current-user";

const HEARTBEAT_MS = 60_000;

export function usePresenceHeartbeat() {
  const beat = useServerFn(heartbeatPresence);
  const lastRef = useRef(0);
  const beatRef = useRef(beat);
  beatRef.current = beat;

  useEffect(() => {
    let cancelled = false;

    const ping = async () => {
      if (cancelled) return;
      if (typeof document !== "undefined" && document.visibilityState === "hidden")
        return;
      const now = Date.now();
      if (now - lastRef.current < HEARTBEAT_MS) return;
      const session = await currentSession();
      if (!session) return;
      lastRef.current = now;
      try {
        await beatRef.current({});
      } catch {
        lastRef.current = 0;
      }
    };

    void ping();
    const interval = setInterval(ping, HEARTBEAT_MS);
    const onVisibility = () => {
      if (document.visibilityState === "visible") void ping();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", onVisibility);

    return () => {
      cancelled = true;
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", onVisibility);
    };
  }, []);
}
