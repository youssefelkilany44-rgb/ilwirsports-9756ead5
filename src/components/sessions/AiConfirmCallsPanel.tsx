/**
 * AiConfirmCallsPanel — host dashboard panel for the AI Confirm Calls feature.
 *
 * - Pro+ toggle to enable AI calls for this session (free/Plus see locked
 *   card with "try once free" trial).
 * - "Call now" button to fire calls to unconfirmed players immediately.
 * - LIVE status list (realtime on session_call_attempts).
 * - Per-player report with answer + summary.
 *
 * Reduced-motion safe, no looping animations.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  Loader2,
  Lock,
  Phone,
  PhoneCall,
  PhoneMissed,
  Voicemail,
  Check,
  X as XIcon,
  RefreshCw,
} from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { useMembership } from "@/hooks/use-membership";
import { useFeatureFlag } from "@/lib/feature-flags";
import { useI18n } from "@/lib/i18n";
import { getCallReport, setSessionAiCallsEnabled } from "@/lib/bland-calls.functions";
import { callNowForSession } from "@/lib/bland-call-now.functions";

type ReportPlayer = {
  user_id: string;
  display_name: string;
  latest_status: string;
  try_number: number;
  tries_used: number;
  tries_remaining: number;
  retry_scheduled: boolean;
  skip_reason: string | null;
  bland_call_id: string | null;
  answer: string | null;
  summary: string | null;
  updated_at: string;
};

type Allowance = {
  tier: string;
  has_pro: boolean;
  trial_available: boolean;
  trial_claimed_here: boolean;
  session_cap: number;
  session_used: number;
  session_remaining: number;
  per_player_cap: number;
  can_call_now: boolean;
};

function StatusBadge({ status, tries }: { status: string; tries: number }) {
  if (status === "calling") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 px-2 py-0.5 text-[11px] font-semibold text-amber-200">
        <Loader2 className="h-3 w-3 motion-safe:animate-spin" /> ringing…
      </span>
    );
  }
  if (status === "answered") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-200">
        <Check className="h-3 w-3" /> answered
      </span>
    );
  }
  if (status === "voicemail") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/10 px-2 py-0.5 text-[11px] font-semibold text-sky-200">
        <Voicemail className="h-3 w-3" /> voicemail
      </span>
    );
  }
  if (status === "no_answer") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/10 px-2 py-0.5 text-[11px] font-semibold text-rose-200">
        <PhoneMissed className="h-3 w-3" /> no answer ({tries}/3)
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-mist/10 px-2 py-0.5 text-[11px] font-semibold text-mist">
      <XIcon className="h-3 w-3" /> {status}
    </span>
  );
}

export function AiConfirmCallsPanel({
  sessionId,
  initialEnabled,
}: {
  sessionId: string;
  initialEnabled: boolean;
}) {
  const { t } = useI18n();
  const { has, isResolved, isError } = useMembership();
  const aiCallsFlag = useFeatureFlag("ai_calls");
  const proPlus = has("calls.aiConfirm");
  const setEnabled = useServerFn(setSessionAiCallsEnabled);
  const callNow = useServerFn(callNowForSession);
  const loadReport = useServerFn(getCallReport);

  const [enabled, setEnabledState] = useState(initialEnabled);
  const [toggling, setToggling] = useState(false);
  const [calling, setCalling] = useState(false);
  const [players, setPlayers] = useState<ReportPlayer[]>([]);
  const [allowance, setAllowance] = useState<Allowance | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [stats, setStats] = useState<{ fired: number; skipped: number } | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [autoPoll, setAutoPoll] = useState(false);
  const [lastRefreshedAt, setLastRefreshedAt] = useState<number | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const refresh = useCallback(
    (opts?: { manual?: boolean }) => {
      if (opts?.manual) setRefreshing(true);
      return loadReport({ data: { session_id: sessionId } })
        .then((r) => {
          setPlayers(r.players as ReportPlayer[]);
          setAllowance((r as any).allowance ?? null);
          setLastRefreshedAt(Date.now());
        })
        .catch((e) => setError(e?.message ?? "Couldn't load call report."))
        .finally(() => {
          if (opts?.manual) setRefreshing(false);
        });
    },
    [loadReport, sessionId],
  );

  useEffect(() => {
    refresh();
  }, [refresh]);

  // Realtime: any insert/update on session_call_attempts for this session
  // refreshes the report.
  useEffect(() => {
    const channel = supabase
      .channel(`ai-calls:${sessionId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "session_call_attempts",
          filter: `session_id=eq.${sessionId}`,
        },
        () => refresh(),
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [sessionId, refresh]);

  // Optional 10s polling when toggled on — covers waiting-webhook windows where
  // realtime didn't fire (e.g. Bland queued the call but DB hasn't updated yet).
  useEffect(() => {
    if (!autoPoll) {
      if (pollRef.current) {
        clearInterval(pollRef.current);
        pollRef.current = null;
      }
      return;
    }
    pollRef.current = setInterval(() => {
      void refresh();
    }, 10_000);
    return () => {
      if (pollRef.current) {
        clearInterval(pollRef.current);
        pollRef.current = null;
      }
    };
  }, [autoPoll, refresh]);

  const onToggle = async () => {
    setToggling(true);
    setError(null);
    try {
      const res = await setEnabled({ data: { session_id: sessionId, enabled: !enabled } });
      setEnabledState(res.enabled);
    } catch (e: any) {
      setError(e?.message ?? "Couldn't update setting.");
    } finally {
      setToggling(false);
    }
  };

  const onCallNow = async () => {
    setCalling(true);
    setError(null);
    setStats(null);
    try {
      const res = await callNow({ data: { session_id: sessionId } });
      setStats({ fired: res.fired, skipped: res.skipped });
      refresh();
    } catch (e: any) {
      setError(e?.message ?? "Couldn't place calls.");
    } finally {
      setCalling(false);
    }
  };

  const summary = useMemo(() => {
    const answered = players.filter((p) => p.latest_status === "answered").length;
    const noAns = players.filter((p) => p.latest_status === "no_answer").length;
    const vm = players.filter((p) => p.latest_status === "voicemail").length;
    return { answered, noAns, vm, total: players.length };
  }, [players]);

  // Global kill switch (feature_flags.ai_calls). When OFF, render tasteful notice.
  if (!aiCallsFlag?.enabled) {
    return (
      <div className="rounded-2xl border border-gold/25 bg-gradient-to-br from-onyx/60 via-onyx/40 to-emerald-500/[0.04] p-4">
        <div className="flex items-center gap-2">
          <PhoneCall className="h-4 w-4 text-gold" />
          <div className="font-display text-sm font-bold text-pearl">
            🎙️ AI Confirm Calls — coming soon
          </div>
        </div>
        <p className="mt-1 text-[12px] leading-relaxed text-mist">
          ILWIR will call players who don't reply, so you never chase anyone. Warm, short, in their
          language. Enabling for hosts shortly.
        </p>
      </div>
    );
  }

  if (isError || !isResolved) {
    return (
      <div
        role="status"
        className="rounded-2xl border border-pearl/10 bg-onyx/40 p-4 text-sm text-mist"
      >
        {isError ? t("membership.statusBeforeAi") : t("membership.statusChecking")}
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-pearl/10 bg-onyx/40 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <PhoneCall className="h-4 w-4 text-gold" />
          <div>
            <div className="font-display text-sm font-bold text-pearl">
              AI Confirm Calls
              {!proPlus && (
                <span className="ml-2 inline-flex items-center gap-1 rounded-full border border-gold/40 bg-gold/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.18em] text-gold">
                  <Lock className="h-3 w-3" /> Pro+ · 1 free try
                </span>
              )}
            </div>
            <p className="text-[11px] text-mist">
              When players ignore every nudge, ILWIR calls them — warm, short, in their language.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onToggle}
          disabled={toggling}
          className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-bold uppercase tracking-[0.15em] transition-colors ${
            enabled
              ? "bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30"
              : "bg-pearl/10 text-pearl hover:bg-pearl/15"
          }`}
          aria-pressed={enabled}
        >
          {toggling ? "…" : enabled ? "ON" : "OFF"}
        </button>
      </div>

      {error && (
        <p
          role="alert"
          className="mt-3 rounded-lg bg-rose-500/10 px-3 py-2 text-[12px] text-rose-200"
        >
          {error}
        </p>
      )}

      {allowance && (
        <div className="mt-3 rounded-lg border border-pearl/10 bg-pearl/[0.03] px-3 py-2 text-[11px] text-mist">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>
              <span className="font-semibold text-pearl">{allowance.session_remaining}</span> of{" "}
              {allowance.session_cap} calls left this session · max {allowance.per_player_cap}{" "}
              tries/player
            </span>
            <span className="rounded-full border border-pearl/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.15em]">
              {allowance.has_pro
                ? `${allowance.tier} · unlimited sessions`
                : allowance.trial_available
                  ? allowance.trial_claimed_here
                    ? "Free trial — this session"
                    : "Free trial available"
                  : "Pro+ required"}
            </span>
          </div>
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onCallNow}
          disabled={calling || (allowance ? !allowance.can_call_now : false)}
          className="inline-flex items-center gap-2 rounded-full bg-gold px-4 py-1.5 text-[11px] font-bold uppercase tracking-[0.18em] text-onyx hover:bg-gold/90 disabled:opacity-50"
        >
          {calling ? (
            <Loader2 className="h-3 w-3 motion-safe:animate-spin" />
          ) : (
            <Phone className="h-3 w-3" />
          )}
          Call now
        </button>
        <button
          type="button"
          onClick={() => void refresh({ manual: true })}
          disabled={refreshing}
          className="inline-flex items-center gap-1.5 rounded-full border border-pearl/15 bg-pearl/[0.04] px-3 py-1.5 text-[11px] font-semibold text-pearl hover:bg-pearl/10 disabled:opacity-50"
          title="Re-fetch status from the server (waiting webhook / retry scheduled rows will update)"
        >
          <RefreshCw className={`h-3 w-3 ${refreshing ? "motion-safe:animate-spin" : ""}`} />
          Refresh statuses
        </button>
        <label className="inline-flex items-center gap-1.5 text-[11px] text-mist">
          <input
            type="checkbox"
            checked={autoPoll}
            onChange={(e) => setAutoPoll(e.target.checked)}
          />
          Auto every 10s
        </label>
        {lastRefreshedAt && (
          <span className="text-[10px] text-mist">
            updated {new Date(lastRefreshedAt).toLocaleTimeString()}
          </span>
        )}

        {stats && (
          <p className="text-[11px] text-mist">
            Placed {stats.fired} · skipped {stats.skipped}
          </p>
        )}
        {allowance && !allowance.can_call_now && (
          <p className="text-[11px] text-amber-200">
            {allowance.session_remaining <= 0
              ? "Session cap reached."
              : "Upgrade to Pro to place AI calls."}
          </p>
        )}
      </div>

      {players.length > 0 ? (
        <div className="mt-4 space-y-2">
          <p className="text-[11px] uppercase tracking-[0.18em] text-mist">
            Live status — {summary.answered} answered · {summary.vm} voicemail · {summary.noAns} no
            answer
          </p>
          <ul className="space-y-1">
            {players.map((p) => (
              <li key={p.user_id} className="rounded-lg bg-pearl/[0.03] px-3 py-2">
                <button
                  type="button"
                  onClick={() => setExpanded(expanded === p.user_id ? null : p.user_id)}
                  className="flex w-full items-center justify-between gap-3 text-left"
                >
                  <span className="truncate text-[13px] font-medium text-pearl">
                    {p.display_name}
                    {p.answer && (
                      <span className="ml-2 text-[11px] text-mist">
                        — said{" "}
                        <span className="font-semibold text-pearl">
                          {p.answer === "yes"
                            ? "on the way"
                            : p.answer === "late"
                              ? "running late"
                              : "can't make it"}
                        </span>
                      </span>
                    )}
                  </span>
                  <StatusBadge status={p.latest_status} tries={p.try_number} />
                </button>
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-mist/80">
                  <span>tries {p.tries_used}/3</span>
                  {p.latest_status === "calling" && (
                    <span className="text-amber-300">waiting on webhook…</span>
                  )}
                  {p.retry_scheduled && (
                    <span className="text-sky-300">retry scheduled ({p.tries_remaining} left)</span>
                  )}
                  {p.skip_reason && <span className="text-rose-300">skip: {p.skip_reason}</span>}
                  {p.bland_call_id && (
                    <span className="font-mono text-mist">
                      bland:{p.bland_call_id.slice(0, 10)}
                    </span>
                  )}
                </div>
                {expanded === p.user_id && p.summary && (
                  <p className="mt-2 rounded-md bg-onyx/60 px-3 py-2 text-[12px] text-mist">
                    "{p.summary}"
                  </p>
                )}
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="mt-4 text-[12px] text-mist">
          No calls placed yet. Toggle on + "Call now" to confirm players who haven't replied.
        </p>
      )}

      <p className="mt-4 text-[10px] text-mist">
        Max 3 tries per player · 8 calls per session. We never call confirmed players.
      </p>
    </div>
  );
}
