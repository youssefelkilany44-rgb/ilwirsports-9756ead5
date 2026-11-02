/**
 * ArenaLauncher — host console "Arena" tab.
 * - Big "Open ILWIR Arena" CTA → /sessions/{id}/arena
 * - Config preview (duration, theme, buzzer) with Pro-gated controls
 * - Scorekeeper manager (Pro)
 * - Free-tier "Try Pro Arena free for this session" trial button
 */
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";
import { ArenaLoadError } from "@/components/sessions/ArenaLoadError";
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { ArrowRight, Lock, ShieldCheck, X } from "lucide-react";
import {
  getArenaState,
  setArenaConfig,
  appointScorekeeper,
  removeScorekeeper,
  startProArenaTrial,
} from "@/lib/session-arena.functions";

const DURATIONS = [5 * 60, 7 * 60, 10 * 60];

export function ArenaLauncher({ sessionId }: { sessionId: string }) {
  const qc = useQueryClient();
  const fnGet = useServerFn(getArenaState);
  const fnCfg = useServerFn(setArenaConfig);
  const fnAdd = useServerFn(appointScorekeeper);
  const fnRm = useServerFn(removeScorekeeper);
  const fnTrial = useServerFn(startProArenaTrial);

  const { data, error, isError, isLoading, isFetching, refetch } = useQuery({
    queryKey: ["arena-state", sessionId],
    queryFn: () => fnGet({ data: { session_id: sessionId } }),
    throwOnError: false,
  });

  const invalidate = () => qc.invalidateQueries({ queryKey: ["arena-state", sessionId] });

  const setDuration = useMutation({
    mutationFn: (sec: number) => fnCfg({ data: { session_id: sessionId, duration_seconds: sec } }),
    onSuccess: invalidate,
    onError: (e: any) => toast.error(e?.message ?? "Could not update"),
  });

  const setTheme = useMutation({
    mutationFn: (theme: "obsidian" | "gold" | "emerald") =>
      fnCfg({ data: { session_id: sessionId, theme } }),
    onSuccess: invalidate,
    onError: (e: any) => toast.error(e?.message ?? "Pro feature"),
  });

  const setBuzzer = useMutation({
    mutationFn: (buzzer: "horn" | "whistle" | "chime") =>
      fnCfg({ data: { session_id: sessionId, buzzer } }),
    onSuccess: invalidate,
    onError: (e: any) => toast.error(e?.message ?? "Pro feature"),
  });

  const addSk = useMutation({
    mutationFn: (user_id: string) => fnAdd({ data: { session_id: sessionId, user_id } }),
    onSuccess: () => {
      invalidate();
      toast.success("Scorekeeper added");
    },
    onError: (e: any) => toast.error(e?.message ?? "Could not add"),
  });

  const rmSk = useMutation({
    mutationFn: (user_id: string) => fnRm({ data: { session_id: sessionId, user_id } }),
    onSuccess: () => {
      invalidate();
      toast.success("Scorekeeper removed");
    },
  });

  const trial = useMutation({
    mutationFn: () => fnTrial({ data: { session_id: sessionId } }),
    onSuccess: (r: any) => {
      if (r?.trialStarted) {
        toast.success("Pro Arena trial unlocked for this session");
        invalidate();
      } else if (r?.used) {
        toast.error("You've already used your free Arena trial");
      } else if (r?.alreadyPro) {
        toast.info("You already have Pro Arena");
      }
    },
    onError: (e: any) => toast.error(e?.message ?? "Could not start trial"),
  });

  if (!data || isError) {
    return isLoading || isFetching ? (
      <div className="grid place-items-center py-16 text-mist">Loading Arena…</div>
    ) : (
      <ArenaLoadError error={error} onRetry={() => { void refetch(); }} />
    );
  }

  const isPro = !!data.hasProArena;
  const state = data.state;
  const duration = state?.duration_seconds ?? 420;
  const theme = state?.theme ?? "obsidian";
  const buzzer = state?.buzzer ?? "horn";
  const cfg = (data as any).arenaConfig as
    | {
        engine: "clock_goal" | "target_set" | "solo_none";
        scoreUnitLabel: string;
        targetScore: number | null;
        setsToWin: number | null;
        hasClock: boolean;
      }
    | undefined;
  const sportLabel = (data as any).session?.sport ?? "This sport";

  // Solo sports: no scoreboard. Teaching card instead.
  if (cfg?.engine === "solo_none") {
    return (
      <div className="space-y-4 pb-8">
        <div className="rounded-3xl border border-emerald-glow/40 bg-gradient-onyx p-5">
          <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-emerald-glow">
            No scoreboard needed
          </p>
          <p className="mt-2 font-display text-xl font-bold text-pearl">
            {sportLabel} runs on check-in, not a scoreboard.
          </p>
          <p className="mt-2 text-sm text-mist">
            Use the SCAN QR flow to verify attendance — that drives streaks, XP and community
            leaderboards for {sportLabel}.
          </p>
          <Link
            to="/sessions/$sessionId"
            params={{ sessionId }}
            className="mt-4 inline-flex items-center gap-2 rounded-full border border-emerald-glow/60 px-4 py-2 text-xs font-bold uppercase tracking-[0.22em] text-emerald-glow"
          >
            <ShieldCheck className="h-4 w-4" /> Open roster &amp; scan
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5 pb-8">
      {/* CTA */}
      <Link
        to="/sessions/$sessionId/arena"
        params={{ sessionId }}
        className="group flex items-center justify-between gap-3 rounded-3xl border border-emerald-glow/60 bg-gradient-emerald p-5 text-onyx shadow-emerald-soft focus-visible:ring-2 focus-visible:ring-emerald-glow"
      >
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.3em] opacity-80">ILWIR Arena</p>
          <p className="font-display text-2xl font-bold">Open Arena display</p>
          <p className="mt-1 text-xs opacity-80">
            {cfg?.engine === "target_set"
              ? `Best-of-${(cfg.setsToWin ?? 2) * 2 - 1} · first to ${cfg.targetScore} ${cfg.scoreUnitLabel.toLowerCase()}s`
              : "Full-screen timer + scoreboard. Cast to iPad / TV."}
          </p>
        </div>
        <ArrowRight className="h-7 w-7 transition group-hover:translate-x-1" aria-hidden />
      </Link>

      {/* Duration */}
      <section className="rounded-2xl border border-border bg-card p-4">
        <h3 className="mb-3 text-[11px] font-bold uppercase tracking-[0.24em] text-mist">
          Game duration
        </h3>
        <div className="flex flex-wrap gap-2">
          {DURATIONS.map((sec) => (
            <button
              key={sec}
              onClick={() => setDuration.mutate(sec)}
              className={`min-h-[44px] rounded-full px-4 text-sm font-bold tabular-nums transition ${
                duration === sec
                  ? "bg-gradient-emerald text-onyx shadow-emerald-soft"
                  : "border border-border bg-background text-pearl"
              }`}
            >
              {Math.floor(sec / 60)}:00
            </button>
          ))}
          <button
            onClick={() => setDuration.mutate(Math.max(30, duration - 30))}
            className="min-h-[44px] rounded-full border border-border bg-background px-3 text-pearl"
            aria-label="Decrease 30s"
          >
            −30s
          </button>
          <button
            onClick={() => setDuration.mutate(duration + 30)}
            className="min-h-[44px] rounded-full border border-border bg-background px-3 text-pearl"
            aria-label="Increase 30s"
          >
            +30s
          </button>
        </div>
      </section>

      {/* Theme + Buzzer (Pro) */}
      <section className="rounded-2xl border border-border bg-card p-4">
        <header className="mb-3 flex items-center justify-between">
          <h3 className="text-[11px] font-bold uppercase tracking-[0.24em] text-mist">
            Theme &amp; buzzer
          </h3>
          {!isPro && (
            <span className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-[0.24em] text-gold">
              <Lock className="h-3 w-3" /> Pro
            </span>
          )}
        </header>
        <div className="flex flex-wrap gap-2">
          {(["obsidian", "emerald", "gold"] as const).map((t) => (
            <button
              key={t}
              disabled={!isPro}
              onClick={() => setTheme.mutate(t)}
              className={`min-h-[44px] rounded-full px-4 text-sm font-bold capitalize transition disabled:opacity-50 ${
                theme === t
                  ? "bg-gradient-emerald text-onyx"
                  : "border border-border bg-background text-pearl"
              }`}
            >
              {t}
            </button>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {(["horn", "whistle", "chime"] as const).map((b) => (
            <button
              key={b}
              disabled={!isPro}
              onClick={() => setBuzzer.mutate(b)}
              className={`min-h-[44px] rounded-full px-4 text-sm font-bold capitalize transition disabled:opacity-50 ${
                buzzer === b
                  ? "bg-gradient-emerald text-onyx"
                  : "border border-border bg-background text-pearl"
              }`}
            >
              {b}
            </button>
          ))}
        </div>
        {!isPro && (
          <p className="mt-3 text-xs text-mist">
            Pro unlocks themes, custom team names &amp; colors, live mirror to all phones,
            scorekeepers, and King Stay rotation.
          </p>
        )}
      </section>

      {/* Scorekeepers (Pro) */}
      <section className="rounded-2xl border border-border bg-card p-4">
        <header className="mb-3 flex items-center justify-between">
          <h3 className="text-[11px] font-bold uppercase tracking-[0.24em] text-mist">
            Scorekeepers
          </h3>
          {!isPro && (
            <span className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-[0.24em] text-gold">
              <Lock className="h-3 w-3" /> Pro
            </span>
          )}
        </header>
        <ScorekeeperManager
          sessionId={sessionId}
          isPro={isPro}
          current={data.scorekeepers ?? []}
          onAdd={(uid) => addSk.mutate(uid)}
          onRemove={(uid) => rmSk.mutate(uid)}
        />
      </section>

      {/* Trial / upsell */}
      {!isPro && data.trialAvailable && (
        <button
          onClick={() => trial.mutate()}
          disabled={trial.isPending}
          className="flex w-full items-center justify-center gap-2 rounded-2xl border border-gold/60 bg-gradient-onyx p-4 text-sm font-bold uppercase tracking-[0.22em] text-gold shadow-emerald-soft focus-visible:ring-2 focus-visible:ring-gold"
        >
          <DiamondIcon className="h-4 w-4" />
          Try Pro Arena free for this session
        </button>
      )}
      {!isPro && !data.trialAvailable && (
        <div className="rounded-2xl border border-border bg-card p-4 text-xs text-mist">
          <p className="font-bold text-pearl">You've used your free Arena trial.</p>
          <p className="mt-1">Upgrade to Pro+ to keep live mirror, scorekeepers &amp; rotation.</p>
        </div>
      )}
      {isPro && (
        <div className="flex items-center gap-2 rounded-2xl border border-emerald-glow/40 bg-gradient-onyx p-3 text-xs text-emerald-glow">
          <ShieldCheck className="h-4 w-4" />
          Pro Arena features active for this session.
        </div>
      )}
    </div>
  );
}

function ScorekeeperManager({
  sessionId,
  isPro,
  current,
  onAdd,
  onRemove,
}: {
  sessionId: string;
  isPro: boolean;
  current: Array<{ user_id: string }>;
  onAdd: (uid: string) => void;
  onRemove: (uid: string) => void;
}) {
  const [participants, setParticipants] = useState<
    Array<{ user_id: string; display_name: string | null }>
  >([]);
  const [loaded, setLoaded] = useState(false);
  // Lazy fetch participants when expanded.
  const load = async () => {
    if (loaded) return;
    const { supabase } = await import("@/integrations/supabase/client");
    const { data } = await supabase
      .from("session_participants")
      .select("user_id,profiles(display_name)")
      .eq("session_id", sessionId)
      .in("status", ["joined", "attended"]);
    setParticipants(
      ((data as any[]) ?? []).map((r) => ({
        user_id: r.user_id,
        display_name: r.profiles?.display_name ?? null,
      })),
    );
    setLoaded(true);
  };

  const currentIds = new Set(current.map((c) => c.user_id));

  return (
    <div>
      {current.length === 0 ? (
        <p className="text-xs text-mist">No scorekeepers appointed yet.</p>
      ) : (
        <ul className="mb-3 space-y-2">
          {current.map((c) => (
            <li
              key={c.user_id}
              className="flex items-center justify-between rounded-lg border border-border bg-background px-3 py-2 text-sm text-pearl"
            >
              <span className="truncate font-mono text-xs">{c.user_id.slice(0, 8)}…</span>
              <button
                onClick={() => onRemove(c.user_id)}
                className="grid h-8 w-8 place-items-center rounded-full border border-border text-mist hover:text-rose-400"
                aria-label="Remove scorekeeper"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <button
        onClick={load}
        disabled={!isPro}
        className="w-full rounded-full border border-border bg-background px-3 py-2 text-xs font-bold uppercase tracking-[0.2em] text-mist disabled:opacity-50"
      >
        {loaded ? "Refresh list" : "Show participants"}
      </button>
      {loaded && (
        <ul className="mt-2 max-h-56 space-y-1 overflow-y-auto">
          {participants
            .filter((p) => !currentIds.has(p.user_id))
            .map((p) => (
              <li key={p.user_id}>
                <button
                  disabled={!isPro}
                  onClick={() => onAdd(p.user_id)}
                  className="flex w-full items-center justify-between rounded-lg border border-border bg-card px-3 py-2 text-left text-sm text-pearl disabled:opacity-50"
                >
                  <span className="truncate">{p.display_name ?? p.user_id.slice(0, 8)}</span>
                  <span className="text-[10px] font-bold uppercase tracking-[0.22em] text-emerald-glow">
                    Appoint
                  </span>
                </button>
              </li>
            ))}
        </ul>
      )}
    </div>
  );
}
