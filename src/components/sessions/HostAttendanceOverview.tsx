/**
 * HostAttendanceOverview — host-only at-a-glance RSVP breakdown.
 *
 * Reuses getSessionRsvpSummary (the single canonical reputation/RSVP
 * compute) and highlights confirmed-not-reconfirmed players as needing
 * re-confirm inside the re-confirm window (≤75m to kickoff).
 *
 * No new tables, no new analytics — pure presentation over the existing
 * server fn.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  Activity,
  AlertTriangle,
  Check,
  Clock,
  Loader2,
  Navigation,
  Users,
  X as XIcon,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { getSessionRsvpSummary, type RsvpSummary, type RsvpFace } from "@/lib/rsvp.functions";
import { AvatarTier, asDisplayTier } from "@/components/identity/AvatarTier";

const RECONFIRM_WINDOW_MIN = 75;

export function HostAttendanceOverview({
  sessionId,
  startAt,
}: {
  sessionId: string;
  startAt: string | null | undefined;
}) {
  const fetchSummary = useServerFn(getSessionRsvpSummary);
  const [summary, setSummary] = useState<RsvpSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    fetchSummary({ data: { session_id: sessionId } })
      .then((s) => {
        setSummary(s);
        setError(null);
      })
      .catch((e) => setError(e?.message ?? "Couldn't load RSVP overview."))
      .finally(() => setLoading(false));
  }, [fetchSummary, sessionId]);

  useEffect(() => {
    load();
    const ch = supabase
      .channel(`rsvp-overview:${sessionId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "session_participants",
          filter: `session_id=eq.${sessionId}`,
        },
        () => load(),
      )
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [sessionId, load]);

  const minsUntilStart = useMemo(() => {
    if (!startAt) return null;
    return (new Date(startAt).getTime() - Date.now()) / 60_000;
  }, [startAt]);
  const nearKickoff =
    minsUntilStart != null && minsUntilStart <= RECONFIRM_WINDOW_MIN && minsUntilStart >= -10;
  const needsConfirmFaces: RsvpFace[] = summary?.buckets.confirmed_not_reconfirmed ?? [];
  const needsConfirm = nearKickoff && needsConfirmFaces.length > 0;

  return (
    <section
      aria-label="Host attendance overview"
      className="rounded-3xl border border-border bg-card p-4 pb-[calc(env(safe-area-inset-bottom)+1rem)]"
    >
      <header className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Activity className="h-4 w-4 text-emerald-glow" aria-hidden />
          <h3 className="font-display text-sm font-bold text-pearl">Attendance overview</h3>
        </div>
        {summary && (
          <span className="text-[10px] uppercase tracking-wider text-mist">
            Roster {summary.counts.total}
            {summary.min_confirmed != null && (
              <>
                {" "}
                · min {summary.min_confirmed}{" "}
                <span className={summary.ready ? "text-emerald-glow" : "text-amber-300"}>
                  {summary.ready ? "ready" : "underwater"}
                </span>
              </>
            )}
          </span>
        )}
      </header>
      <p className="mt-1 text-[11px] leading-relaxed text-mist">
        Your live roster pulse — who's on the way, confirmed, running late, still to reply, or out.
        Updates as players respond.
      </p>

      {loading && (
        <div className="mt-3 flex items-center gap-2 text-xs text-mist">
          <Loader2
            className="h-3.5 w-3.5 animate-spin motion-reduce:[animation:none]"
            aria-hidden
          />
          Loading…
        </div>
      )}
      {error && (
        <p role="alert" className="mt-3 text-xs text-coral">
          {error}
        </p>
      )}

      {summary && !loading && (
        <>
          <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
            <Stat
              icon={<Navigation className="h-3.5 w-3.5" aria-hidden />}
              label="On the way"
              value={summary.counts.en_route}
              tone="emerald"
              hint="Confirmed players who tapped 'on my way' — actively travelling to the venue right now."
            />
            <Stat
              icon={<Check className="h-3.5 w-3.5" aria-hidden />}
              label="Confirmed"
              value={summary.counts.in + summary.counts.late}
              tone="emerald-soft"
              hint="Players who said yes and are locked in. Count on them to show up."
            />
            <Stat
              icon={<AlertTriangle className="h-3.5 w-3.5" aria-hidden />}
              label="Needs re-confirm"
              value={summary.counts.confirmed_not_reconfirmed}
              tone={needsConfirm ? "amber-alert" : "amber"}
              hint="Said yes earlier but haven't tapped 'on my way' in the last 75 minutes before kickoff — worth a nudge."
            />
            <Stat
              icon={<Clock className="h-3.5 w-3.5" aria-hidden />}
              label="Running late"
              value={summary.counts.late}
              tone="amber"
              hint="Still coming — they've flagged themselves as a few minutes behind."
            />
            <Stat
              icon={<Users className="h-3.5 w-3.5" aria-hidden />}
              label="Pending"
              value={summary.counts.pending}
              tone="mist"
              hint="Invited but haven't replied yet. Our reminders will nudge them automatically — no action needed from you."
            />
            <Stat
              icon={<XIcon className="h-3.5 w-3.5" aria-hidden />}
              label="Out"
              value={summary.counts.out}
              tone="rose"
              hint="Politely dropped out for this session. Their seat is available for the waitlist."
            />
          </ul>

          {needsConfirm && (
            <div
              role="alert"
              className="mt-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3"
            >
              <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-200">
                <AlertTriangle className="h-3.5 w-3.5" aria-hidden />
                Needs re-confirm near kickoff ({needsConfirmFaces.length})
              </p>
              <p className="mt-1 text-[11px] text-amber-100/90">
                Said yes but hasn't tapped "on my way" inside the {RECONFIRM_WINDOW_MIN}m re-confirm
                window.
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                {needsConfirmFaces.slice(0, 10).map((f) => (
                  <div
                    key={f.user_id}
                    className="flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-background/60 px-2 py-1"
                  >
                    <AvatarTier
                      userId={f.user_id}
                      avatarUrl={f.avatar_url}
                      displayName={f.display_name}
                      tier={asDisplayTier(f.tier)}
                      size={18}
                      noOpen
                    />
                    <span className="max-w-[120px] truncate text-[11px] text-pearl">
                      {f.display_name ?? "Player"}
                    </span>
                  </div>
                ))}
                {needsConfirmFaces.length > 10 && (
                  <span className="text-[10px] text-amber-100/80">
                    +{needsConfirmFaces.length - 10} more
                  </span>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}

function Stat({
  icon,
  label,
  value,
  tone,
  hint,
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
  tone: "emerald" | "emerald-soft" | "amber" | "amber-alert" | "rose" | "mist";
  hint?: string;
}) {
  const cls =
    tone === "emerald"
      ? "border-emerald-core/50 bg-emerald-core/10 text-emerald-200"
      : tone === "emerald-soft"
        ? "border-emerald-core/30 bg-emerald-core/5 text-emerald-100"
        : tone === "amber"
          ? "border-amber-500/30 bg-amber-500/5 text-amber-200"
          : tone === "amber-alert"
            ? "border-amber-400 bg-amber-500/15 text-amber-100 ring-1 ring-amber-400/40"
            : tone === "rose"
              ? "border-rose-500/30 bg-rose-500/5 text-rose-200"
              : "border-border bg-background/40 text-mist";
  return (
    <li
      title={hint}
      aria-label={hint ? `${label}: ${value}. ${hint}` : undefined}
      className={`flex items-center justify-between gap-2 rounded-2xl border px-3 py-2 ${cls}`}
    >
      <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider">
        {icon}
        {label}
      </span>
      <span className="font-display text-base font-bold tabular-nums">{value}</span>
    </li>
  );
}
