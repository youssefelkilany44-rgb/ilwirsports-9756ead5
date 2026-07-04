/**
 * Session growth moments — Batch 1C · Slice 1C-C.
 *
 * Two source-backed celebrations, no fake data, no new tables:
 *
 * 1. FirstJoinMoment (player-facing, session detail)
 *    Fires when the current user has exactly ONE row in `session_participants`
 *    with status in (joined, attended) across their lifetime — i.e. this is
 *    their first (and only) join. Query, not a stored flag; dismissible
 *    per-session via sessionStorage so it never reappears in the same tab.
 *
 * 2. FirstFillMoment (host-facing, host overview)
 *    Fires when the hosted session's current active roster count
 *    (status in joined,attended) equals `sessions.max_players` — the session
 *    is full right now. Historical "first" claim is intentionally avoided
 *    since we have no persisted "first fill" flag; the label reads truthfully
 *    as "Session is full" rather than "first fill ever".
 *
 * Non-goals (do-not-regress):
 * - no XP grant, no achievement unlock
 * - no push / email / notification write
 * - no share sheet
 * - no new column, no new table, no RLS change
 */
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { PartyPopper, Trophy, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

// ─── Player: first-join moment ────────────────────────────────────────

export function FirstJoinMoment({
  userId,
  sessionId,
}: {
  userId: string | null | undefined;
  sessionId: string;
}) {
  const dismissKey = `ilwir:firstJoin:dismissed:${sessionId}`;
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    setDismissed(sessionStorage.getItem(dismissKey) === "1");
  }, [dismissKey]);

  const lifetime = useQuery({
    queryKey: ["growth", "lifetime-joins", userId],
    enabled: !!userId && !dismissed,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { count, error } = await supabase
        .from("session_participants")
        .select("session_id", { count: "exact", head: true })
        .eq("user_id", userId as string)
        .in("status", ["joined", "attended"]);
      if (error) throw error;
      return count ?? 0;
    },
  });

  if (!userId || dismissed || lifetime.data !== 1) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="relative overflow-hidden rounded-2xl border border-emerald-core/30 bg-gradient-to-br from-emerald-core/12 via-black/30 to-transparent p-4"
    >
      <button
        type="button"
        onClick={() => {
          if (typeof window !== "undefined") sessionStorage.setItem(dismissKey, "1");
          setDismissed(true);
        }}
        aria-label="Dismiss first-join moment"
        className="absolute right-2 top-2 grid h-7 w-7 place-items-center rounded-full border border-white/10 bg-black/40 text-mist hover:text-pearl"
      >
        <X className="h-3.5 w-3.5" />
      </button>
      <div className="flex items-start gap-3">
        <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-emerald-core/40 bg-emerald-core/10 text-emerald-glow">
          <PartyPopper className="h-4 w-4" />
        </div>
        <div className="min-w-0">
          <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-emerald-glow">
            First session joined
          </p>
          <p className="mt-1 text-sm font-semibold text-pearl">
            Welcome to ILWIR. This is your first session.
          </p>
          <p className="mt-1 text-[11px] leading-relaxed text-mist">
            You will meet the roster in the session chat once the host opens it.
          </p>
        </div>
      </div>
    </div>
  );
}

// ─── Host: session-full moment ────────────────────────────────────────

export function FirstFillMoment({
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
            Every confirmed slot is taken. Additional interest goes to the waitlist,
            which does not consume capacity.
          </p>
        </div>
      </div>
    </div>
  );
}
