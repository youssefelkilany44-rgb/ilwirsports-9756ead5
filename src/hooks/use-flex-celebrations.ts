/**
 * Flex League celebration detector (4a).
 *
 * Watches the authenticated user's `flex_rating_history` inserts in realtime
 * and emits one-shot celebration events when:
 *   - the user's FIRST confirmed result in a season lands (a single
 *     flex_rating_history row exists for this user + season after the insert);
 *   - the user's rating crosses one of the milestone thresholds
 *     (1600 / 1700 / 1800 / 1900 / 2000) from below to at-or-above.
 *
 * Strictly additive, READ-ONLY against the flex engine. Dedupes fired events
 * in localStorage so a refresh never re-fires the same celebration.
 *
 * Division promotion / season champion takeovers are NOT in 4a — they need
 * a season-close event surface and ship with 4d.
 */
import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/integrations/supabase/client";
import { createSafeChannel } from "@/integrations/supabase/safe-channel";

export type FlexCelebrationKind = "first_win" | "rating_milestone";

export interface FlexCelebrationEvent {
  kind: FlexCelebrationKind;
  /** Stable key used for dedupe in localStorage. */
  key: string;
  seasonId: string;
  matchId: string | null;
  /** For rating milestones: the threshold crossed (e.g. 1800). */
  milestone?: number;
  ratingAfter: number;
}

const MILESTONES = [1600, 1700, 1800, 1900, 2000] as const;
const STORAGE_KEY = "ilwir.flex.celebrations.fired.v1";

function readFired(): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return new Set(Array.isArray(arr) ? arr : []);
  } catch {
    return new Set();
  }
}

function persistFired(set: Set<string>) {
  if (typeof window === "undefined") return;
  try {
    // Cap the set at the last 200 keys to avoid unbounded growth.
    const arr = Array.from(set).slice(-200);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(arr));
  } catch {
    /* quota / private-mode — silent */
  }
}

export function useFlexCelebrations() {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const firedRef = useRef<Set<string>>(readFired());
  const [event, setEvent] = useState<FlexCelebrationEvent | null>(null);

  useEffect(() => {
    if (!userId) return;
    return createSafeChannel(
      `flex-celebrations:${userId}`,
      (ch) =>
        ch.on(
          "postgres_changes",
          {
            event: "INSERT",
            schema: "public",
            table: "flex_rating_history",
            filter: `user_id=eq.${userId}`,
          },
          async (payload) => {
            const row = payload.new as {
              user_id: string;
              season_id: string;
              match_id: string | null;
              rating_before: number | null;
              rating_after: number | null;
            };
            const before = Number(row.rating_before ?? 0);
            const after = Number(row.rating_after ?? 0);
            const seasonId = row.season_id;

            // 1) Rating-milestone crossings (highest crossed wins).
            const crossed = MILESTONES.filter(
              (m) => before < m && after >= m,
            );
            if (crossed.length > 0) {
              const top = crossed[crossed.length - 1];
              const key = `milestone:${userId}:${top}`;
              if (!firedRef.current.has(key)) {
                firedRef.current.add(key);
                persistFired(firedRef.current);
                setEvent({
                  kind: "rating_milestone",
                  key,
                  seasonId,
                  matchId: row.match_id,
                  milestone: top,
                  ratingAfter: after,
                });
                return;
              }
            }

            // 2) First confirmed result in this season → first-win takeover
            //    (only when the insert reflects a win, i.e. rating went up).
            if (after > before) {
              const key = `first_win:${userId}:${seasonId}`;
              if (!firedRef.current.has(key)) {
                // Confirm by counting rows for this user+season.
                const { count } = await supabase
                  .from("flex_rating_history")
                  .select("id", { count: "exact", head: true })
                  .eq("user_id", userId)
                  .eq("season_id", seasonId);
                if ((count ?? 0) <= 1) {
                  firedRef.current.add(key);
                  persistFired(firedRef.current);
                  setEvent({
                    kind: "first_win",
                    key,
                    seasonId,
                    matchId: row.match_id,
                    ratingAfter: after,
                  });
                }
              }
            }
          },
        ),
    );
  }, [userId]);

  return { event, dismiss: () => setEvent(null) };
}
