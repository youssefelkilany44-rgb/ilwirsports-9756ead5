import { useEffect } from "react";
import type { QueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { safeSubscribe, safeRemoveChannel } from "@/integrations/supabase/safe-channel";
import { logManageSession } from "@/lib/debug/manage-session-log";

/**
 * Realtime subscription for /sessions/$sessionId.
 *
 * Extracted verbatim from the route on 2026-09-16 (Spec 012 Phase 8 route
 * recovery). Flips QR pass + cards when a payment is approved or venue
 * confirmation lands, mirrors access-request changes, and patches the
 * session row in the query cache in place (no refetch, no RLS race).
 *
 * `loadedSessionId` is the id of the session currently in hand (fresh or
 * last-known-good); the channel is only opened once both the viewer and a
 * session are known, exactly as before.
 */
export function useSessionDetailRealtime({
  sessionId,
  meId,
  loadedSessionId,
  isHost,
  qc,
}: {
  sessionId: string;
  meId: string | null | undefined;
  loadedSessionId: string | null | undefined;
  isHost: boolean;
  qc: QueryClient;
}) {
  useEffect(() => {
    if (!meId || !loadedSessionId) return;
    const ch = supabase
      .channel(`detail-${sessionId}-${meId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "participant_payments",
          filter: `session_id=eq.${sessionId}`,
        },
        (payload: any) => {
          const row = payload.new ?? payload.old;
          if (row?.user_id === meId || isHost) {
            qc.invalidateQueries({ queryKey: ["session", sessionId] });
            qc.invalidateQueries({ queryKey: ["attendance-pass", sessionId] });
          }
        },
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "session_participants",
          filter: `session_id=eq.${sessionId}`,
        },
        () => {
          qc.invalidateQueries({ queryKey: ["session", sessionId] });
          qc.invalidateQueries({ queryKey: ["attendance-pass", sessionId] });
        },
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "session_access_requests",
          filter: `session_id=eq.${sessionId}`,
        },
        (payload: any) => {
          const row = payload.new ?? payload.old;
          if (row?.user_id === meId || isHost) {
            qc.invalidateQueries({ queryKey: ["my-access-request", sessionId, meId] });
            qc.invalidateQueries({ queryKey: ["my-access-requests"] });
            qc.invalidateQueries({ queryKey: ["session-access-requests", sessionId] });
          }
        },
      )
      .on(
        // Host/co-host edits to the session row (lock joins, reschedule,
        // venue change, fee, capacity, visibility…) propagate live to
        // every viewer with the detail page open.
        //
        // ROOT-CAUSE FIX (lock ejects host to "Session not found"):
        // previously this called `invalidateQueries(["session", …])` which
        // triggered a background refetch. Right after a lock/unlock the
        // server occasionally returned `{ session: null }` (RLS/replication
        // race between the UPDATE committing and the follow-up SELECT
        // through the fresh publishable client), which blanked the host
        // to "Session not ready / Session not found".
        // The realtime payload already carries `payload.new` with the
        // fresh row — patch the cache in place. Zero refetch, zero race.
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "sessions", filter: `id=eq.${sessionId}` },
        (payload: any) => {
          const fresh = payload?.new;
          logManageSession(sessionId, "realtime:sessions", {
            event: payload?.eventType ?? "UPDATE",
            joins_locked: fresh?.joins_locked ?? null,
            status: fresh?.status ?? null,
          });
          if (fresh && fresh.id === sessionId) {
            qc.setQueryData(["session", sessionId], (prev: any) => {
              if (!prev?.session) return prev;
              return { ...prev, session: { ...prev.session, ...fresh } };
            });
            logManageSession(sessionId, "cache:patch", {
              key: ["session", sessionId],
              joins_locked: fresh?.joins_locked ?? null,
            });
          }
          qc.invalidateQueries({ queryKey: ["session-change-history", sessionId] });
        },
      );
    safeSubscribe(ch);
    return () => {
      safeRemoveChannel(ch);
    };
  }, [meId, sessionId, qc, isHost, loadedSessionId]);
}
