/**
 * Centralised live session participation state.
 *
 * Combines realtime joined count + the current user's participation row so
 * Quick Open, the Discovery Map sheet, and any future surfaces always
 * reflect the latest capacity / "already joined" status without a manual
 * refresh.
 *
 * - Subscribes to `session_participants` postgres_changes for the session
 *   and refetches the joined count on every change.
 * - Tracks the caller's own participation status (joined / waitlist /
 *   left / kicked / attended) so CTAs can show "You're in", "On waitlist",
 *   "Manage", etc. Participant enum truth:
 *     joined | waitlist | left | kicked | attended
 *   (no "cancelled" — a participant leaving maps to "left").
 * - Falls back gracefully to the seed values passed in (joinedSeed,
 *   capacitySeed) so the UI never flickers while the first fetch resolves.
 * - Validates `sessionId` is a UUID before any PostgREST call (a non-UUID
 *   triggers a 400 on `session_participants`); surfaces a one-time toast +
 *   `error` flag so callers can render a clear empty state.
 */
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { createSafeChannel } from "@/integrations/supabase/safe-channel";
import { useAuth } from "@/lib/auth";
import { computeCapacity, type CapacityState } from "@/lib/capacity";
import { looksLikeUuid } from "@/lib/routes";
import { readSessionOccupancy } from "@/lib/session-occupancy";

export type MyParticipation = "joined" | "waitlist" | "left" | "kicked" | "attended" | null;

export type ParticipationError =
  | { kind: "invalid_id"; sessionId: string; message: string }
  | { kind: "bad_request"; sessionId: string; message: string; code?: string }
  | { kind: "fetch_failed"; message: string }
  | null;

export type ParticipationState = CapacityState & {
  joined: number | null;
  myStatus: MyParticipation;
  isHost: boolean;
  isParticipating: boolean; // joined or waitlist
  loaded: boolean;
  error: ParticipationError;
  retry: () => void;
};

export function useSessionParticipation(opts: {
  sessionId: string | null | undefined;
  hostId?: string | null;
  joinedSeed?: number | null;
  capacitySeed?: number | null;
  /** When true (default), surface a sonner toast once per invalid id. */
  notifyOnError?: boolean;
}): ParticipationState {
  const { sessionId, hostId, joinedSeed, capacitySeed, notifyOnError = true } = opts;
  const { user } = useAuth();
  const scope = `${sessionId ?? ""}:${user?.id ?? "guest"}`;
  const [stateScope, setStateScope] = useState(scope);
  const [joined, setJoined] = useState<number | null>(joinedSeed ?? null);
  const [myStatus, setMyStatus] = useState<MyParticipation>(null);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<ParticipationError>(null);
  const [retryTick, setRetryTick] = useState(0);
  const toastedFor = useRef<string | null>(null);
  const retry = () => {
    toastedFor.current = null;
    setRetryTick((n) => n + 1);
  };

  useEffect(() => {
    setStateScope(scope);
    setJoined(joinedSeed ?? null);
  }, [scope, joinedSeed]);

  useEffect(() => {
    if (!sessionId) {
      setError(null);
      return;
    }
    // Guard: PostgREST returns 400 if sessionId isn't a valid uuid.
    if (!looksLikeUuid(sessionId)) {
      const msg = `Couldn't load players — "${sessionId}" isn't a valid session id.`;
      setError({ kind: "invalid_id", sessionId, message: msg });
      setLoaded(true);
      if (notifyOnError && toastedFor.current !== sessionId) {
        toastedFor.current = sessionId;
        toast.error(msg, {
          action: { label: "Retry", onClick: () => retry() },
        });
      }
      return;
    }
    setError(null);
    setMyStatus(null);
    setLoaded(false);
    let cancelled = false;
    let latestRequest = 0;

    const refetch = async () => {
      const request = ++latestRequest;
      try {
        const counts = await readSessionOccupancy(supabase, [sessionId], user?.id ?? "guest");
        if (cancelled || request !== latestRequest) return;
        const count = counts.get(sessionId);
        if (count === undefined) throw new Error("Session capacity is unavailable");
        setJoined(count);
        if (user?.id) {
          const { data: mine, error: mineError } = await supabase
            .from("session_participants")
            .select("status")
            .eq("session_id", sessionId)
            .eq("user_id", user.id)
            .maybeSingle();
          if (mineError) throw mineError;
          if (!cancelled && request === latestRequest) setMyStatus((mine?.status as MyParticipation) ?? null);
        } else if (!cancelled) {
          setMyStatus(null);
        }
        if (!cancelled && request === latestRequest) setError(null);
      } catch (e: any) {
        if (!cancelled && request === latestRequest) {
          setJoined(null);
          const message = e?.message ?? "Failed to load participants";
          // PostgREST surfaces invalid-uuid / bad-filter as HTTP 400 with code 22P02.
          const status = Number(e?.status ?? e?.code);
          const pgCode = typeof e?.code === "string" ? e.code : undefined;
          const isBadRequest = status === 400 || pgCode === "22P02" || pgCode === "PGRST100";
          if (isBadRequest) {
            const friendly = `Couldn't load players — session id "${sessionId}" was rejected by the server.`;
            setError({ kind: "bad_request", sessionId, message: friendly, code: pgCode });
            if (notifyOnError && toastedFor.current !== `bad:${sessionId}`) {
              toastedFor.current = `bad:${sessionId}`;
              toast.error(friendly, {
                description: message,
                action: { label: "Retry", onClick: () => retry() },
              });
            }
          } else {
            setError({ kind: "fetch_failed", message });
            if (notifyOnError && toastedFor.current !== `err:${sessionId}`) {
              toastedFor.current = `err:${sessionId}`;
              toast.error("Couldn't load players for this session.", {
                description: message,
                action: { label: "Retry", onClick: () => retry() },
              });
            }
          }
        }
      } finally {
        if (!cancelled && request === latestRequest) setLoaded(true);
      }
    };

    refetch();
    const onFocus = () => void refetch();
    window.addEventListener("focus", onFocus);
    const cleanup = user?.id ? createSafeChannel(`participation:${sessionId}`, (ch) =>
      ch.on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "session_participants",
          filter: `session_id=eq.${sessionId}`,
        },
        () => {
          if (!cancelled) refetch();
        },
      ),
    ) : () => {};

    return () => {
      cancelled = true;
      window.removeEventListener("focus", onFocus);
      cleanup();
    };
  }, [sessionId, user?.id, notifyOnError, retryTick]);

  const current = stateScope === scope;
  const visibleJoined = current ? joined : joinedSeed ?? null;
  const visibleStatus = current ? myStatus : null;
  const cap = computeCapacity({ capacity: capacitySeed ?? null, joinedCount: visibleJoined });
  const isHost = !!user?.id && !!hostId && user.id === hostId;
  const isParticipating = visibleStatus === "joined" || visibleStatus === "waitlist";

  return { ...cap, joined: visibleJoined, myStatus: visibleStatus, isHost, isParticipating, loaded: current && loaded, error: current ? error : null, retry };
}
