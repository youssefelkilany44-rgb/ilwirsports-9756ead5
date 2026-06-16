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
 *   cancelled) so CTAs can show "You're in", "On waitlist", "Manage", etc.
 * - Falls back gracefully to the seed values passed in (joinedSeed,
 *   capacitySeed) so the UI never flickers while the first fetch resolves.
 */
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { createSafeChannel } from "@/integrations/supabase/safe-channel";
import { useAuth } from "@/lib/auth";
import { computeCapacity, type CapacityState } from "@/lib/capacity";

export type MyParticipation =
  | "joined"
  | "waitlist"
  | "cancelled"
  | "attended"
  | null;

export type ParticipationState = CapacityState & {
  joined: number;
  myStatus: MyParticipation;
  isHost: boolean;
  isParticipating: boolean; // joined or waitlist
  loaded: boolean;
};

export function useSessionParticipation(opts: {
  sessionId: string | null | undefined;
  hostId?: string | null;
  joinedSeed?: number | null;
  capacitySeed?: number | null;
}): ParticipationState {
  const { sessionId, hostId, joinedSeed, capacitySeed } = opts;
  const { user } = useAuth();
  const [joined, setJoined] = useState<number>(joinedSeed ?? 0);
  const [myStatus, setMyStatus] = useState<MyParticipation>(null);
  const [loaded, setLoaded] = useState(false);
  const instanceIdRef = useRef<string>(Math.random().toString(36).slice(2));

  useEffect(() => {
    if (typeof joinedSeed === "number") setJoined(joinedSeed);
  }, [joinedSeed]);

  useEffect(() => {
    if (!sessionId) return;
    let cancelled = false;

    const refetch = async () => {
      try {
        const { count } = await supabase
          .from("session_participants")
          .select("user_id", { count: "exact", head: true })
          .eq("session_id", sessionId)
          .in("status", ["joined", "attended"]);
        if (!cancelled && typeof count === "number") setJoined(count);
        if (user?.id) {
          const { data: mine } = await supabase
            .from("session_participants")
            .select("status")
            .eq("session_id", sessionId)
            .eq("user_id", user.id)
            .maybeSingle();
          if (!cancelled) setMyStatus((mine?.status as MyParticipation) ?? null);
        } else if (!cancelled) {
          setMyStatus(null);
        }
      } catch {
        /* swallow — UI keeps last good values */
      } finally {
        if (!cancelled) setLoaded(true);
      }
    };

    refetch();
    // Unique per-instance suffix: if two surfaces on the same page mount
    // this hook for the same session, they'd otherwise collide on
    // `participation:${sessionId}` and Realtime would reject the second
    // `.on()` with "cannot add postgres_changes callbacks after subscribe()".
    const ch = supabase
      .channel(`participation:${sessionId}:${instanceIdRef.current}`)
      .on(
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
      )
      .subscribe();

    return () => {
      cancelled = true;
      try {
        supabase.removeChannel(ch);
      } catch {
        /* noop */
      }
    };
  }, [sessionId, user?.id]);

  const cap = computeCapacity({ capacity: capacitySeed ?? null, joinedCount: joined });
  const isHost = !!user?.id && !!hostId && user.id === hostId;
  const isParticipating = myStatus === "joined" || myStatus === "waitlist";

  return { ...cap, joined, myStatus, isHost, isParticipating, loaded };
}
