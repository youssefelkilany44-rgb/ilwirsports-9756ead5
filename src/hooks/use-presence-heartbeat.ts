/**
 * Lightweight presence heartbeat: pings server when the app is focused.
 * Throttled to one ping per 60s. Used by the social graph to show "active
 * today" dots on player avatars and quick sheet.
 *
 * Failure handling (best-effort — never throws):
 *  1. Catches every heartbeat rejection.
 *  2. Reports the first failure per session via reportClientError, using a
 *     dedupe Set keyed by session id so a flaky network can't spam reports.
 *  3. After 3 consecutive failures for the same session, surfaces a single
 *     toast: "Connection to session lost. Reconnecting..." with a Retry
 *     action that resets the counter and fires another ping.
 */
import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import { heartbeatPresence } from "@/lib/social.functions";
import { currentSession } from "@/lib/current-user";
import { reportClientError } from "@/lib/error-reporter";
import { useAuthReady } from "@/hooks/use-user-id";

const HEARTBEAT_MS = 60_000;
const FAILURE_TOAST_THRESHOLD = 3;
const TOAST_ID = "presence-heartbeat-offline";

export function usePresenceHeartbeat() {
  const beat = useServerFn(heartbeatPresence);
  const { user, isReady } = useAuthReady();
  const lastRef = useRef(0);
  const beatRef = useRef(beat);
  beatRef.current = beat;
  const authGateRef = useRef({ isReady, userId: user?.id ?? null });
  authGateRef.current = { isReady, userId: user?.id ?? null };

  // Failure-tracking refs (don't trigger re-renders, survive ticks).
  const currentSessionIdRef = useRef<string | null>(null);
  const consecutiveFailuresRef = useRef(0);
  const reportedSessionIdsRef = useRef<Set<string>>(new Set());
  const toastShownForSessionRef = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    const ping = async () => {
      if (cancelled) return;
      // Gate: never fire unless auth has hydrated AND we have a signed-in user.
      // Prevents [object Response] from server fn during cold-load / signed-out.
      if (!authGateRef.current.isReady || !authGateRef.current.userId) return;
      if (typeof document !== "undefined" && document.visibilityState === "hidden")
        return;
      const now = Date.now();
      if (now - lastRef.current < HEARTBEAT_MS) return;
      let session: Awaited<ReturnType<typeof currentSession>> = null;
      try {
        session = await currentSession();
      } catch {
        return; // auth lapse — fail silent
      }
      if (!session) return;

      const sessionId = session.access_token.slice(-12);
      // Session rotated → reset failure tracking for the new session.
      if (sessionId !== currentSessionIdRef.current) {
        currentSessionIdRef.current = sessionId;
        consecutiveFailuresRef.current = 0;
        toastShownForSessionRef.current = null;
      }

      lastRef.current = now;
      try {
        await beatRef.current({});
        // Success — clear transient state, dismiss any offline toast.
        if (consecutiveFailuresRef.current > 0 || toastShownForSessionRef.current) {
          toast.dismiss(TOAST_ID);
          toastShownForSessionRef.current = null;
        }
        consecutiveFailuresRef.current = 0;
      } catch (err) {
        // Best-effort: never re-throw, never crash the app.
        lastRef.current = 0;
        consecutiveFailuresRef.current += 1;

        if (!reportedSessionIdsRef.current.has(sessionId)) {
          reportedSessionIdsRef.current.add(sessionId);
          const message =
            err instanceof Error ? err.message : "Heartbeat upsert failed";
          const dedupeKey = `presence-heartbeat:${sessionId}:${message.slice(0, 80)}`;
          void reportClientError({
            source: "presence-heartbeat",
            message,
            stack: err instanceof Error ? err.stack : null,
            context: {
              sessionId,
              dedupeKey,
              consecutiveFailures: consecutiveFailuresRef.current,
            },
          });
        }

        if (
          consecutiveFailuresRef.current >= FAILURE_TOAST_THRESHOLD &&
          toastShownForSessionRef.current !== sessionId
        ) {
          toastShownForSessionRef.current = sessionId;
          toast.error("Connection to session lost. Reconnecting...", {
            id: TOAST_ID,
            duration: Infinity,
            action: {
              label: "Retry",
              onClick: () => {
                consecutiveFailuresRef.current = 0;
                toastShownForSessionRef.current = null;
                toast.dismiss(TOAST_ID);
                lastRef.current = 0;
                void ping();
              },
            },
          });
        }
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
