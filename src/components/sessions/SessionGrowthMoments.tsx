/**
 * Session growth moments — Batch 1C correction.
 *
 * Truth-only surface:
 *
 * 1. FirstJoinMoment has been REMOVED. The previous implementation counted
 *    only rows whose CURRENT status is (joined, attended); a row later
 *    transitioning to left/kicked would drop from the count, so it was not
 *    a durable "first-ever" proof. No durable first-participation history
 *    table exists yet, so we do not claim a first milestone at all.
 *
 * 2. SessionFullMoment (host-facing, formerly FirstFillMoment) fires when the
 *    hosted session's CURRENT active roster count (status in joined,attended)
 *    equals `sessions.capacity`. It is a present-state fact — the session is
 *    full right now — not a first-ever claim.
 *
 * Non-goals (do-not-regress):
 * - no XP grant, no achievement unlock, no tier reward
 * - no push / email / notification write
 * - no share sheet
 * - no new column, new table, or RLS change
 * - sessionStorage is used only to dismiss the presentation locally; it is
 *   not treated as globally consumed event truth.
 */
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Trophy, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

// ─── Host: session-full moment (present-state, not "first ever") ──────

export function SessionFullMoment({
  sessionId,
  maxPlayers,
  isHost,
}: {
  sessionId: string;
  maxPlayers: number | null | undefined;
  isHost: boolean;
}) {
  const dismissKey = `ilwir:sessionFull:dismissed:${sessionId}`;
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    setDismissed(sessionStorage.getItem(dismissKey) === "1");
  }, [dismissKey]);

  const roster = useQuery({
    queryKey: ["growth", "session-roster-count", sessionId],
    enabled: isHost && !dismissed && !!maxPlayers && maxPlayers > 0,
    staleTime: 30_000,
    queryFn: async () => {
      const { count, error } = await supabase
        .from("session_participants")
        .select("user_id", { count: "exact", head: true })
        .eq("session_id", sessionId)
        .in("status", ["joined", "attended"]);
      if (error) throw error;
      return count ?? 0;
    },
  });

  if (!isHost || dismissed) return null;
  if (!maxPlayers || maxPlayers <= 0) return null;
  if (roster.data == null || roster.data < maxPlayers) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="relative overflow-hidden rounded-2xl border border-amber-300/40 bg-gradient-to-br from-amber-300/10 via-black/30 to-transparent p-4"
    >
      <button
        type="button"
        onClick={() => {
          if (typeof window !== "undefined") sessionStorage.setItem(dismissKey, "1");
          setDismissed(true);
        }}
        aria-label="Dismiss session-full moment"
        className="absolute right-2 top-2 grid h-7 w-7 place-items-center rounded-full border border-white/10 bg-black/40 text-mist hover:text-pearl"
      >
        <X className="h-3.5 w-3.5" />
      </button>
      <div className="flex items-start gap-3">
        <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-amber-300/40 bg-amber-300/10 text-amber-100">
          <Trophy className="h-4 w-4" />
        </div>
        <div className="min-w-0">
          <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-amber-100">
            Session is full
          </p>
          <p className="mt-1 text-sm font-semibold text-pearl">
            Active roster · {roster.data}/{maxPlayers}
          </p>
          <p className="mt-1 text-[11px] leading-relaxed text-mist">
            Every confirmed slot is taken. Additional interest goes to the waitlist, which does not
            consume capacity.
          </p>
        </div>
      </div>
    </div>
  );
}
