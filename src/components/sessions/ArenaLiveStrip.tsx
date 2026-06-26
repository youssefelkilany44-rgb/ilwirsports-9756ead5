/**
 * ArenaLiveStrip — pulsing LIVE score + clock + "Open Arena" button.
 * Shown on session detail when session.status === 'live' and a match_state
 * row exists with status running/paused. Realtime-subscribed; computes the
 * remaining clock locally (state-transition sync — no per-tick writes).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Radio } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { safeSubscribe, safeRemoveChannel } from "@/integrations/supabase/safe-channel";

type State = {
  status: "idle" | "running" | "paused" | "ended";
  duration_seconds: number;
  started_at_ms: number | null;
  accumulated_paused_ms: number;
  left_label: string;
  right_label: string;
  left_color: string;
  right_color: string;
  left_score: number;
  right_score: number;
};

function fmt(sec: number) {
  const s = Math.max(0, sec | 0);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, "0")}`;
}

export function ArenaLiveStrip({ sessionId }: { sessionId: string }) {
  const [state, setState] = useState<State | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const tickRef = useRef<number | null>(null);

  // Load + subscribe.
  useEffect(() => {
    let active = true;
    const load = async () => {
      const { data } = await supabase
        .from("session_match_state")
        .select(
          "status,duration_seconds,started_at_ms,accumulated_paused_ms,left_label,right_label,left_color,right_color,left_score,right_score",
        )
        .eq("session_id", sessionId)
        .maybeSingle();
      if (!active) return;
      setState((data as any) ?? null);
    };
    load();
    const ch = supabase
      .channel(`arena-strip:${sessionId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "session_match_state",
          filter: `session_id=eq.${sessionId}`,
        },
        () => load(),
      );
    safeSubscribe(ch);
    return () => {
      active = false;
      safeRemoveChannel(ch);
    };
  }, [sessionId]);

  // Local 250ms tick — ONLY when running.
  useEffect(() => {
    if (state?.status !== "running") {
      if (tickRef.current) window.clearInterval(tickRef.current);
      tickRef.current = null;
      return;
    }
    tickRef.current = window.setInterval(() => setNow(Date.now()), 250);
    return () => {
      if (tickRef.current) window.clearInterval(tickRef.current);
      tickRef.current = null;
    };
  }, [state?.status]);

  const remaining = useMemo(() => {
    if (!state) return 0;
    if (state.status === "idle") return state.duration_seconds;
    if (state.status === "ended") return 0;
    if (state.status === "paused") {
      return Math.max(
        0,
        state.duration_seconds -
          Math.floor(Number(state.accumulated_paused_ms ?? 0) / 1000),
      );
    }
    // running — see comment in session-arena.functions.ts
    const startedAt = Number(state.started_at_ms ?? now);
    const elapsedMs = now - startedAt - Number(state.accumulated_paused_ms ?? 0);
    return Math.max(0, state.duration_seconds - Math.floor(elapsedMs / 1000));
  }, [state, now]);

  if (!state || state.status === "idle" || state.status === "ended") return null;

  return (
    <Link
      to="/sessions/$sessionId/arena"
      params={{ sessionId }}
      className="mx-5 mt-4 flex items-center gap-3 rounded-2xl border border-emerald-glow/50 bg-gradient-onyx px-4 py-3 shadow-emerald-soft transition hover:scale-[1.01] focus-visible:ring-2 focus-visible:ring-emerald-glow"
      aria-label="Open live arena"
    >
      <span className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.28em] text-emerald-glow">
        <Radio className="h-3 w-3 animate-pulse" aria-hidden /> LIVE
      </span>
      <div className="flex-1 flex items-center justify-center gap-3 font-display text-base font-bold text-pearl tabular-nums">
        <span style={{ color: state.left_color }} className="truncate max-w-[28%]">{state.left_label}</span>
        <span>{state.left_score}</span>
        <span className="text-mist">—</span>
        <span>{state.right_score}</span>
        <span style={{ color: state.right_color }} className="truncate max-w-[28%]">{state.right_label}</span>
      </div>
      <span className="font-mono text-sm font-bold tabular-nums text-gold">{fmt(remaining)}</span>
      <ArrowRight className="h-4 w-4 text-emerald-glow" aria-hidden />
    </Link>
  );
}
