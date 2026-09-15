import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import {
  acquireUserRealtimeHub,
  resyncUserRealtimeHub,
  type Hub,
} from "@/integrations/supabase/user-realtime-hub";
import { currentUserId } from "@/lib/current-user";
import { reportClientError } from "@/lib/error-reporter";

type NotificationRow = {
  id: string;
  user_id: string;
  type: string;
  title: string;
  body: string | null;
  link: string | null;
  created_at: string;
};

const BACKOFF_STEPS_MS = [2000, 4000, 8000, 16000, 32000, 60000];
const OFFLINE_THRESHOLD = 3;

/**
 * App-wide notifications realtime owner. Mounted ONCE from __root.
 *
 * Owns the SINGLE per-user hub channel (see user-realtime-hub.ts): toasts on
 * new notifications, cache invalidation, retry with exponential backoff
 * (2s → 60s) on channel failure, "offline"/"restored" toasts, and
 * resyncUserRealtimeHub on reconnect. Every other consumer (TopBar bell,
 * useUnreadNotifications) listens to the hub without creating channels —
 * so one socket drop produces ONE reconnect, not one per consumer.
 */
export function useRealtimeNotifications() {
  const qc = useQueryClient();
  const userIdRef = useRef<string | null>(null);
  const seen = useRef<Set<string>>(new Set());

  // Reconnection state — stored in refs so we never leak timers or state
  // across remounts.
  const failureCountRef = useRef(0);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const offlineToastShownRef = useRef(false);
  const wasConnectedRef = useRef(false);
  const reconnectingRef = useRef(false);
  // Per-session (uid, reason) telemetry dedupe — see handleFailure.
  const reportedFailureKeysRef = useRef<Set<string>>(new Set());
  // Hub handle for the current subscription; null when unsubscribed.
  const hubRef = useRef<Hub | null>(null);
  // Idempotent release function for the current hub hold.
  const releaseRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    let cancelled = false;
    // Credentials for the status listener — reset on each (re)subscribe.
    let subUid: string | null = null;

    const clearRetry = () => {
      if (retryTimerRef.current) {
        clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
    };

    const scheduleRetry = (uid: string) => {
      if (cancelled) return;
      const idx = Math.min(failureCountRef.current - 1, BACKOFF_STEPS_MS.length - 1);
      const delay = BACKOFF_STEPS_MS[Math.max(0, idx)];
      clearRetry();
      retryTimerRef.current = setTimeout(() => {
        retryTimerRef.current = null;
        if (cancelled) return;
        reconnectingRef.current = false;
        resyncUserRealtimeHub(uid);
      }, delay);
    };

    const handleFailure = (uid: string, reason: string, err?: unknown) => {
      failureCountRef.current += 1;
      // Report the FIRST failure per (uid, reason) per session. The 46k-log
      // storm came from reporting every retry cycle of every mount while the
      // shared socket flapped — the telemetry that matters (that realtime is
      // flapping at all) is preserved by the first report; the offline toast
      // and backoff below already tell the user.
      const reportKey = `${uid}:${reason}`;
      if (!reportedFailureKeysRef.current.has(reportKey)) {
        reportedFailureKeysRef.current.add(reportKey);
        void reportClientError({
          source: "realtimenotifications",
          message: `Realtime subscription ${reason}`,
          stack: err instanceof Error ? err.stack : null,
          context: {
            reason,
            consecutiveFailures: failureCountRef.current,
            userId: uid,
          },
        });
      }
      if (failureCountRef.current >= OFFLINE_THRESHOLD && !offlineToastShownRef.current) {
        offlineToastShownRef.current = true;
        toast.error("Notifications offline. Tap to reconnect.", {
          duration: Infinity,
          id: "realtime-notifications-offline",
          action: {
            label: "Reconnect",
            onClick: () => {
              if (reconnectingRef.current) return;
              reconnectingRef.current = true;
              failureCountRef.current = 0;
              offlineToastShownRef.current = false;
              toast.dismiss("realtime-notifications-offline");
              clearRetry();
              resyncUserRealtimeHub(uid);
            },
          },
        });
      }
      scheduleRetry(uid);
    };

    const handleSuccess = () => {
      clearRetry();
      const wasOffline = offlineToastShownRef.current;
      failureCountRef.current = 0;
      reconnectingRef.current = false;
      if (wasOffline) {
        toast.dismiss("realtime-notifications-offline");
        offlineToastShownRef.current = false;
      }
      if (wasOffline && !cancelled) {
        // Stable id so a flapping reconnect can't stack duplicate toasts.
        toast.success("Notifications restored", {
          id: "realtime-notifications-restored",
          duration: 3000,
        });
      }
      wasConnectedRef.current = true;
    };

    const onInsert = (payload: { new: Record<string, unknown> }) => {
      const n = payload.new as unknown as NotificationRow;
      if (!n || seen.current.has(n.id)) return;
      seen.current.add(n.id);

      const isMvp = n.type === "mvp_award" || n.type === "mvp_revoked";
      const isWeather = n.type === "weather_alert";
      const flavor =
        n.type === "mvp_award"
          ? toast.success
          : n.type === "mvp_revoked"
            ? toast.warning
            : isWeather
              ? toast.warning
              : toast;

      const displayTitle = isWeather ? n.title.replace(/^weather:[^·]*·\s*/, "") : n.title;

      flavor(displayTitle, {
        description: n.body ?? undefined,
        duration: isMvp || isWeather ? 8000 : 5000,
        action: n.link
          ? {
              label: "View",
              onClick: () => {
                if (typeof window !== "undefined") {
                  window.location.assign(n.link!);
                }
              },
            }
          : undefined,
      });

      if (isMvp) {
        qc.invalidateQueries({ queryKey: ["mvp-awards"] });
        qc.invalidateQueries({ queryKey: ["mvp-history"] });
        qc.invalidateQueries({ queryKey: ["rewards"] });
        qc.invalidateQueries({ queryKey: ["xp-feed"] });
        qc.invalidateQueries({ queryKey: ["achievements-rewards"] });
      }
      qc.invalidateQueries({ queryKey: ["notifications"] });
    };

    const subscribeFor = (uid: string) => {
      if (cancelled) return;
      if (userIdRef.current === uid && hubRef.current) return;
      // Release a previous hub hold if the user changed.
      if (userIdRef.current && userIdRef.current !== uid) {
        releaseRef.current?.();
        hubRef.current = null;
        releaseRef.current = null;
      }
      userIdRef.current = uid;
      const { hub, release } = acquireUserRealtimeHub(uid);
      releaseRef.current = release;
      hubRef.current = hub;
      subUid = uid;
      hub.onNotificationsInsert.add(onInsert);
      const onStatus = (status: string, err?: Error) => {
        if (cancelled || subUid !== uid) return;
        if (status === "SUBSCRIBED") {
          handleSuccess();
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
          handleFailure(uid, status, err);
        }
      };
      hub.onStatus.add(onStatus);
      // Track for cleanup below.
      listenersRef.current = { onStatus, onInsert };
    };

    const listenersRef = { current: null as null | { onStatus: (s: string, e?: Error) => void; onInsert: (p: { new: Record<string, unknown> }) => void } };

    const subscribe = async () => {
      const uid = await currentUserId();
      if (!uid || cancelled) return;
      subscribeFor(uid);
    };

    void subscribe();

    const { data: authSub } = supabase.auth.onAuthStateChange((_e, session) => {
      const nextId = session?.user?.id ?? null;
      if (nextId !== userIdRef.current) {
        clearRetry();
        failureCountRef.current = 0;
        if (offlineToastShownRef.current) {
          toast.dismiss("realtime-notifications-offline");
          offlineToastShownRef.current = false;
        }
        if (userIdRef.current && hubRef.current && listenersRef.current) {
          hubRef.current.onNotificationsInsert.delete(listenersRef.current.onInsert);
          hubRef.current.onStatus.delete(listenersRef.current.onStatus);
          releaseRef.current?.();
        }
        hubRef.current = null;
        userIdRef.current = null;
        releaseRef.current = null;
        if (nextId) subscribeFor(nextId);
      }
    });

    return () => {
      cancelled = true;
      clearRetry();
      authSub.subscription.unsubscribe();
      const uid = userIdRef.current;
      if (uid && hubRef.current && listenersRef.current) {
        hubRef.current.onNotificationsInsert.delete(listenersRef.current.onInsert);
        hubRef.current.onStatus.delete(listenersRef.current.onStatus);
      }
      releaseRef.current?.();
      hubRef.current = null;
      userIdRef.current = null;
      releaseRef.current = null;
      if (offlineToastShownRef.current) {
        toast.dismiss("realtime-notifications-offline");
        offlineToastShownRef.current = false;
      }
    };
  }, [qc]);
}
