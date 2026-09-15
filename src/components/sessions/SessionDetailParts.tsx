import { Link } from "@tanstack/react-router";
import { type ReactNode, useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Calendar, Clock, HelpCircle } from "lucide-react";
import { BackButton } from "@/components/navigation/BackButton";
import { AvatarTier, asDisplayTier } from "@/components/identity/AvatarTier";
import { VerifiedTick } from "@/components/identity/VerifiedTick";
import { MutualContextChip } from "@/components/identity/MutualContextChip";
import { useMutualContext } from "@/hooks/use-mutual-context";
import { getRosterReliability } from "@/lib/session-attendance.functions";
import { Popover, PopoverTrigger, PopoverContent } from "@/components/ui/popover";
import { useStaffPermissions } from "@/hooks/use-staff-permissions";
import { isDebugSurfaceVisible } from "@/lib/debug-visibility";
import { ManageSessionDebugDrawer } from "@/components/sessions/ManageSessionDebugDrawer";
import { formatCountdown } from "@/lib/countdown";
import { formatDate, formatTime, formatTimeZone } from "@/lib/format-datetime";

export function SessionDetailUnavailable({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="min-h-screen bg-background pb-[calc(var(--bottom-nav-h)+2rem)]">
      <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-border bg-background/80 px-5 py-3 backdrop-blur">
        <BackButton fallbackTo="/sessions" />
        <h1 className="flex-1 truncate font-display text-base font-bold text-pearl">Session</h1>
      </header>
      <main className="flex min-h-[60vh] items-center justify-center px-5 text-center">
        <div className="max-w-sm rounded-3xl border border-border bg-gradient-onyx p-6 shadow-elegant">
          <div className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-emerald-core/15 text-emerald-glow">
            <Calendar className="h-5 w-5" />
          </div>
          <h2 className="mt-4 font-display text-xl font-bold text-pearl">Session not ready</h2>
          <p className="mt-2 text-sm leading-relaxed text-mist">{message}</p>
          <div className="mt-5 flex flex-col items-center gap-2">
            {onRetry ? (
              <button
                type="button"
                onClick={onRetry}
                className="inline-flex rounded-full bg-primary px-5 py-2 text-sm font-bold uppercase tracking-[0.18em] text-primary-foreground"
              >
                Try again
              </button>
            ) : null}
            <Link
              to="/sessions"
              className="inline-flex rounded-full border border-border px-5 py-2 text-sm font-bold uppercase tracking-[0.18em] text-pearl"
            >
              Back to sessions
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}

export function Row({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-center gap-2.5">
      {icon}
      <span>{children}</span>
    </div>
  );
}

/**
 * KickoffHero — prominent, glanceable kickoff time + live countdown chip.
 * Time hierarchy: bold time (larger), date underneath, timezone suffix, and
 * an honest live countdown ("Starts in 3d 6h" / "Starts in 2h 14m" /
 * "Live now" between start–end / "Ended"). Ticks per-minute in general and
 * per-second during the last minute before kickoff. Reduced-motion safe:
 * no looping animation, just a static premium chip.
 */
export function KickoffHero({
  startIso,
  endIso,
}: {
  startIso: string | null | undefined;
  endIso: string | null | undefined;
}) {
  const startMs = startIso ? new Date(startIso).getTime() : NaN;
  const endMs = endIso ? new Date(endIso).getTime() : NaN;
  const [now, setNow] = useState<number>(() => Date.now());

  useEffect(() => {
    if (!Number.isFinite(startMs)) return;
    const tick = () => setNow(Date.now());
    const scheduleNext = (): number => {
      const msToStart = startMs - Date.now();
      // Per-second inside the final minute before kickoff; per-minute otherwise.
      const interval = msToStart > 0 && msToStart <= 60_000 ? 1_000 : 60_000;
      return window.setTimeout(() => {
        tick();
        id = scheduleNext();
      }, interval);
    };
    let id = scheduleNext();
    return () => window.clearTimeout(id);
  }, [startMs]);

  if (!Number.isFinite(startMs)) return null;

  const msToStart = startMs - now;
  const isLive = msToStart <= 0 && (!Number.isFinite(endMs) || now < endMs);
  const isEnded = Number.isFinite(endMs) && now >= endMs;

  let countdownLabel: string;
  let countdownTone: string;
  if (isEnded) {
    countdownLabel = "Ended";
    countdownTone = "border-white/10 bg-white/5 text-mist";
  } else if (isLive) {
    countdownLabel = "Live now";
    countdownTone = "border-emerald-400/40 bg-emerald-500/15 text-emerald-200";
  } else {
    countdownLabel = `Starts in ${formatCountdown(msToStart)}`;
    countdownTone = "border-emerald-400/30 bg-emerald-500/10 text-emerald-100";
  }

  const dateLabel = formatDate(startIso ?? null);
  const timeLabel = formatTime(startIso ?? null);
  const timeEndLabel = endIso ? formatTime(endIso) : null;
  const tz = formatTimeZone(startIso ?? null);

  const rangeLabel = timeEndLabel
    ? `${dateLabel} from ${timeLabel} to ${timeEndLabel}${tz ? ` ${tz}` : ""}`
    : `${dateLabel} at ${timeLabel}${tz ? ` ${tz}` : ""}`;

  return (
    <section
      role="group"
      aria-label={`Session kickoff — ${rangeLabel}. ${countdownLabel}.`}
      className="mt-5 rounded-3xl border border-emerald-400/25 bg-gradient-to-br from-emerald-500/10 via-white/[0.02] to-transparent p-4"
    >
      <div className="flex items-start gap-3">
        <div className="rounded-2xl border border-emerald-400/30 bg-emerald-500/10 p-2.5">
          <Clock className="h-5 w-5 text-emerald-200" aria-hidden />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-medium uppercase tracking-wider text-emerald-200/70">
            Kickoff
          </p>
          <p className="mt-0.5 font-display text-2xl font-bold leading-tight text-pearl sm:text-3xl">
            <time dateTime={startIso ?? undefined}>{timeLabel}</time>
            {timeEndLabel && endIso ? (
              <>
                <span aria-hidden className="text-mist/80">
                  {" "}
                  –{" "}
                </span>
                <time dateTime={endIso} className="text-mist/80">
                  {timeEndLabel}
                </time>
              </>
            ) : null}
          </p>
          <p className="mt-1 text-xs text-mist">
            {dateLabel}
            {tz ? <span className="text-mist"> · {tz}</span> : null}
          </p>
          <p
            role="status"
            aria-live="polite"
            aria-label={`Time until kickoff: ${countdownLabel}`}
            className={`mt-3 inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${countdownTone}`}
          >
            <span
              aria-hidden
              className={`h-1.5 w-1.5 rounded-full ${isEnded ? "bg-mist/60" : "bg-emerald-300"}`}
            />
            {countdownLabel}
          </p>
        </div>
      </div>
    </section>
  );
}

export function ParticipantsSection({
  participants,
  meId,
  isHost,
  sessionId,
}: {
  participants: any[];
  meId: string | null;
  isHost: boolean;
  sessionId: string;
}) {
  const otherIds = participants
    .map((p) => p.user_id)
    .filter((id): id is string => !!id && id !== meId);
  const { data: mutualMap } = useMutualContext(otherIds);
  const activeRosterParticipants = participants.filter(
    (p) => p.status === "joined" || p.status === "attended",
  );

  // Reliability lookup — host-only, batched, derived from the same DIS signal
  // the canonical reputation engine uses. Read-only chip on each pill.
  const reliabilityFn = useServerFn(getRosterReliability);
  const rosterIds = activeRosterParticipants
    .map((p) => p.user_id)
    .filter((id): id is string => !!id);
  const { data: reliabilityMap } = useQuery({
    queryKey: ["roster-reliability", sessionId, rosterIds.slice().sort().join(",")],
    enabled: isHost && rosterIds.length > 0,
    staleTime: 60_000,
    queryFn: async () => {
      const rows = await reliabilityFn({ data: { user_ids: rosterIds.slice(0, 50) } });
      const map = new Map<string, (typeof rows)[number]>();
      for (const r of rows) map.set(r.user_id, r);
      return map;
    },
  });

  // Host-only RSVP buckets — surfaces who's confirmed vs still pending so
  // the host can see roster health without nagging anyone.
  const buckets = participants.reduce(
    (acc, p) => {
      if (p.status !== "joined" && p.status !== "attended") return acc;
      const key = ((p.rsvp_status as string) ?? "pending") as "in" | "late" | "out" | "pending";
      acc[key] = (acc[key] ?? 0) + 1;
      return acc;
    },
    { in: 0, late: 0, out: 0, pending: 0 } as Record<string, number>,
  );

  return (
    <>
      <h3 className="mb-3 text-[10px] font-bold uppercase tracking-[0.3em] text-mist">
        Participants ({participants.length})
      </h3>
      {isHost && (
        <div
          className="mb-3 flex flex-wrap items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider"
          aria-label="RSVP buckets"
        >
          <span className="rounded-full border border-emerald-core/40 bg-emerald-core/10 px-2.5 py-1 text-emerald-300">
            In · {buckets.in}
          </span>
          <span className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-amber-300">
            Late · {buckets.late}
          </span>
          <span className="rounded-full border border-border bg-card px-2.5 py-1 text-mist">
            Pending · {buckets.pending}
          </span>
          <span className="rounded-full border border-rose-500/40 bg-rose-500/10 px-2.5 py-1 text-rose-300">
            Out · {buckets.out}
          </span>
          <ReliabilityLegend />
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {participants.map((p) => {
          const isSelf = p.user_id === meId;
          const ctx = !isSelf ? mutualMap?.[p.user_id] : undefined;
          const rel = isHost ? reliabilityMap?.get(p.user_id) : undefined;
          const relTone =
            rel?.bucket === "great"
              ? "border-emerald-core/50 bg-emerald-core/10 text-emerald-300"
              : rel?.bucket === "good"
                ? "border-emerald-core/30 bg-emerald-core/5 text-emerald-200"
                : rel?.bucket === "risk"
                  ? "border-rose-500/50 bg-rose-500/10 text-rose-300"
                  : "border-border bg-card text-mist";
          const pillInner = (
            <>
              <AvatarTier
                userId={p.user_id}
                avatarUrl={p.profiles?.avatar_url ?? null}
                displayName={p.profiles?.display_name ?? null}
                tier={asDisplayTier(p.profiles?.display_tier)}
                size={24}
                noOpen
              />
              <span className="inline-flex items-center gap-0.5 text-[11px] text-pearl">
                {p.profiles?.display_name ?? "Player"}
                {p.profiles?.is_verified ? <VerifiedTick size="xs" /> : null}
              </span>
              {p.status === "waitlist" && (
                <span className="text-[9px] font-bold uppercase tracking-[0.2em] text-gold">
                  WAIT
                </span>
              )}
              {p.status === "attended" && (
                <span className="text-[9px] font-bold uppercase tracking-[0.2em] text-emerald-glow">
                  ✓
                </span>
              )}
              {ctx && <MutualContextChip ctx={ctx} />}
              {rel && (
                <span
                  title={`${rel.attended}/${rel.joined} attended in last 60 days${rel.noShows ? ` · ${rel.noShows} no-show${rel.noShows === 1 ? "" : "s"}` : ""}`}
                  className={`rounded-full border px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider ${relTone}`}
                >
                  {rel.label}
                </span>
              )}
            </>
          );

          const baseClass =
            "flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1.5";
          if (isHost && !isSelf) {
            return (
              <Link
                key={p.id}
                to="/sessions/$sessionId/dm/$participantUserId"
                params={{ sessionId, participantUserId: p.user_id }}
                className={`${baseClass} transition hover:border-emerald-glow/60`}
                aria-label={`Message ${p.profiles?.display_name ?? "player"}`}
              >
                {pillInner}
              </Link>
            );
          }
          return (
            <div key={p.id} className={baseClass}>
              {pillInner}
            </div>
          );
        })}
      </div>
    </>
  );
}

export function ReliabilityLegend() {
  // Accessible popover: Radix handles Esc to close, focus-return to the
  // trigger, focus-trap inside the panel, and aria-expanded/aria-controls
  // wiring. Trigger has an explicit aria-label for screen readers; the
  // panel uses role="dialog" via PopoverContent + an aria-labelledby title.
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label="Explain the reliability badges"
          className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-mist hover:border-emerald-glow focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-glow"
        >
          <HelpCircle className="h-3 w-3" aria-hidden />
          <span>Badges</span>
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={6}
        aria-labelledby="reliability-legend-title"
        className="w-72 text-left text-[11px] normal-case tracking-normal text-mist"
      >
        <p id="reliability-legend-title" className="mb-2 font-bold text-pearl">
          Reliability badges
        </p>
        <p className="mb-2">
          Computed from each player's joined-vs-attended rate over the last 60 days (the same DIS
          signal the reputation engine uses).
        </p>
        <ul className="space-y-1.5" aria-label="Badge meanings">
          <li>
            <span className="mr-1.5 rounded-full border border-emerald-core/50 bg-emerald-core/10 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-emerald-300">
              Always on time
            </span>
            <span className="sr-only">: </span>≥ 90% attended, 0 no-shows
          </li>
          <li>
            <span className="mr-1.5 rounded-full border border-emerald-core/30 bg-emerald-core/5 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-emerald-200">
              Reliable
            </span>
            <span className="sr-only">: </span>70–89% attended
          </li>
          <li>
            <span className="mr-1.5 rounded-full border border-rose-500/50 bg-rose-500/10 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-rose-300">
              N no-shows
            </span>
            <span className="sr-only">: </span>below 70% attended
          </li>
          <li>
            <span className="mr-1.5 rounded-full border border-border bg-card px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-mist">
              New
            </span>
            <span className="sr-only">: </span>fewer than 3 sessions in window
          </li>
        </ul>
      </PopoverContent>
    </Popover>
  );
}

/**
 * Admin-only wrapper for the manage-session debug drawer. Renders nothing
 * for non-staff (the useStaffPermissions hook returns isAdmin=false), so
 * there is zero UI impact on regular users.
 */
export function AdminManageSessionDebug({ sessionId }: { sessionId: string }) {
  const { isAdmin } = useStaffPermissions();
  // Dev-gated: this drawer surfaces raw event names / JSON / query keys and
  // is a debugging aid only. Never render in the normal founder/staff view;
  // require dev build OR an explicit `?debug=1` URL flag.
  if (!isAdmin) return null;
  if (!isDebugSurfaceVisible()) return null;
  return <ManageSessionDebugDrawer sessionId={sessionId} />;
}
