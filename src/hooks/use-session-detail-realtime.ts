import { useEffect } from "react";
import type { QueryClient } from "@tanstack/react-query";
import { createSafeChannel } from "@/integrations/supabase/safe-channel";
import { logManageSession } from "@/lib/debug/manage-session-log";

/**
 * Realtime subscription for /sessions/$sessionId.
 *
 * Extracted verbatim from the route on 2026-09-16 (Spec 012 Phase 8 route
 * recovery). Flips QR pass + cards when a payment is approved or venue
 * confirmation lands, mirrors access-request changes, and patches the
 * session row in the query cache in place (no refetch, no RLS race).
 *
 * Spec 027 US2 adds the missing live-roster cases: a join or leave is an
 * INSERT/DELETE, not an UPDATE, and lineup claims/settings changes have their
 * own tables. Every one of them only invalidates the authoritative query —
 * private roster state is never rebuilt from a realtime payload.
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
    if (!loadedSessionId) return;

    // The public lineup query is safe for guests too. DELETE events on an RLS
    // table may only contain the primary key, so a session filter can miss them.
    // Refetch only the active lineup; the full session read records a view.
    const lineupReconcileTimer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void qc.invalidateQueries(
          { queryKey: ["session-lineup", sessionId] },
          { cancelRefetch: false },
        );
      }
    }, 1500);

    // Anonymous viewers use the public lineup query without a private channel.
    if (!meId) return () => window.clearInterval(lineupReconcileTimer);

    /** Refetch the authoritative session and lineup after a gap in events. */
    const reconcile = () => {
      qc.invalidateQueries({ queryKey: ["session", sessionId] });
      qc.invalidateQueries({ queryKey: ["session-lineup", sessionId] });
    };

    // A tab that was hidden may have missed events entirely; one refetch on
    // return is cheaper and safer than trusting a stale roster.
    const onVisible = () => {
      if (document.visibilityState === "visible") reconcile();
    };
    document.addEventListener("visibilitychange", onVisible);

    const cleanup = createSafeChannel(
      `detail-${sessionId}-${meId}`,
      (ch) => {
        ch.on(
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
              // INSERT is a join, DELETE is a leave/kick, UPDATE is a status
              // change. Listening to UPDATE alone left the roster stale.
              event: "*",
              schema: "public",
              table: "session_participants",
              filter: `session_id=eq.${sessionId}`,
            },
            () => {
              qc.invalidateQueries({ queryKey: ["session", sessionId] });
              qc.invalidateQueries({ queryKey: ["session-lineup", sessionId] });
              qc.invalidateQueries({ queryKey: ["attendance-pass", sessionId] });
            },
          )
          .on(
            "postgres_changes",
            {
              event: "*",
              schema: "public",
              table: "session_lineup_spots",
              filter: `session_id=eq.${sessionId}`,
            },
            (payload: any) => {
              // RLS-protected DELETE payloads may contain only the primary key.
              // The visible-page reconciliation above covers filtered-out events.
              const sid = payload?.new?.session_id ?? payload?.old?.session_id;
              if (!sid || sid === sessionId) {
                qc.invalidateQueries({ queryKey: ["session-lineup", sessionId] });
                qc.invalidateQueries({ queryKey: ["session", sessionId] });
              }
            },
          )
          .on(
            "postgres_changes",
            {
              event: "*",
              schema: "public",
              table: "session_lineup_settings",
              filter: `session_id=eq.${sessionId}`,
            },
            () => {
              qc.invalidateQueries({ queryKey: ["session-lineup", sessionId] });
              qc.invalidateQueries({ queryKey: ["session", sessionId] });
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
      },
      (status) => {
        // Covers a reconnect: events sent while the socket was down are gone.
        if (status === "SUBSCRIBED") reconcile();
      },
    );

    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.clearInterval(lineupReconcileTimer);
      cleanup();
    };
  }, [meId, sessionId, qc, isHost, loadedSessionId]);
}
