import { Link } from "@tanstack/react-router";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  AlertTriangle,
  Calendar,
  Clock,
  Compass,
  HelpCircle,
  Lock,
  LogIn,
  RefreshCw,
  SearchX,
  WifiOff,
} from "lucide-react";
import { BackButton } from "@/components/navigation/BackButton";
import { AvatarTier, asDisplayTier } from "@/components/identity/AvatarTier";
import { useOpenPlayer } from "@/components/identity/PlayerIdentityProvider";
import { VerifiedTick, getVerifiedVariant } from "@/components/identity/VerifiedTick";
import { MutualContextChip } from "@/components/identity/MutualContextChip";
import { useMutualContext } from "@/hooks/use-mutual-context";
import { getRosterReliability } from "@/lib/session-attendance.functions";
import { Popover, PopoverTrigger, PopoverContent } from "@/components/ui/popover";
import { useStaffPermissions } from "@/hooks/use-staff-permissions";
import { isDebugSurfaceVisible } from "@/lib/debug-visibility";
import { ManageSessionDebugDrawer } from "@/components/sessions/ManageSessionDebugDrawer";
import { formatTimeZone, formatDateLocalized, formatTimeLocalized } from "@/lib/format-datetime";
import { useI18n } from "@/lib/i18n";

/* ------------------------------------------------------------------ *
 * T083 — session recovery experience
 *
 * These are the only non-success surfaces the session detail route may
 * render once the T081 classifier has settled. Every string below is
 * authored product copy: no backend message, PostgREST detail, Supabase
 * code, stack trace or debug identifier is ever rendered here.
 * ------------------------------------------------------------------ */

export type SessionRecoveryKind =
  | "NOT_FOUND"
  | "OFFLINE"
  | "RETRYABLE_ERROR"
  | "TERMINAL_ERROR"
  | "AUTH_REQUIRED"
  | "PRIVATE_OR_INVITE_REQUIRED";

export type SessionRecoveryCopy = {
  /** Small uppercase eyebrow above the headline. */
  eyebrow: string;
  /** Headline. Short, honest, never blames the user. */
  title: string;
  /** One or two sentences telling the player what is true and what to do. */
  body: string;
  /** Which primary affordance is meaningful for this state. */
  primary: "retry" | "signIn" | "discover" | "none";
  /** Label for the primary affordance. */
  primaryLabel: string;
  /** Assistive-technology severity. Errors interrupt; absences do not. */
  live: "polite" | "assertive";
  /** Visual tone token group. */
  tone: "neutral" | "amber" | "rose" | "emerald";
};

/**
 * Pure copy/affordance map. Kept free of React so it can be unit-tested
 * without a renderer, and so the "never leak a backend string" invariant
 * is provable by inspection of a single function.
 */
export function sessionRecoveryCopy(kind: SessionRecoveryKind): SessionRecoveryCopy {
  switch (kind) {
    case "NOT_FOUND":
      return {
        eyebrow: "sd.rec.notFound.eyebrow",
        title: "sd.rec.notFound.title",
        body: "sd.rec.notFound.body",
        primary: "discover",
        primaryLabel: "sd.rec.notFound.primary",
        live: "polite",
        tone: "neutral",
      };
    case "OFFLINE":
      return {
        eyebrow: "sd.rec.offline.eyebrow",
        title: "sd.rec.offline.title",
        body: "sd.rec.offline.body",
        primary: "retry",
        primaryLabel: "sd.rec.offline.primary",
        live: "polite",
        tone: "amber",
      };
    case "RETRYABLE_ERROR":
      return {
        eyebrow: "sd.rec.retry.eyebrow",
        title: "sd.rec.retry.title",
        body: "sd.rec.retry.body",
        primary: "retry",
        primaryLabel: "sd.rec.retry.primary",
        live: "assertive",
        tone: "amber",
      };
    case "TERMINAL_ERROR":
      return {
        eyebrow: "sd.rec.terminal.eyebrow",
        title: "sd.rec.terminal.title",
        body: "sd.rec.terminal.body",
        primary: "discover",
        primaryLabel: "sd.rec.terminal.primary",
        live: "assertive",
        tone: "rose",
      };
    case "AUTH_REQUIRED":
      return {
        eyebrow: "sd.rec.auth.eyebrow",
        title: "sd.rec.auth.title",
        body: "sd.rec.auth.body",
        primary: "signIn",
        primaryLabel: "sd.rec.auth.primary",
        live: "polite",
        tone: "emerald",
      };
    case "PRIVATE_OR_INVITE_REQUIRED":
      return {
        eyebrow: "sd.rec.private.eyebrow",
        title: "sd.rec.private.title",
        body: "sd.rec.private.body",
        primary: "none",
        primaryLabel: "",
        live: "polite",
        tone: "neutral",
      };
  }
}

const TONE_STYLES: Record<
  SessionRecoveryCopy["tone"],
  { ring: string; icon: string; glow: string }
> = {
  neutral: {
    ring: "border-border",
    icon: "bg-white/5 text-mist",
    glow: "from-white/[0.04]",
  },
  amber: {
    ring: "border-amber-400/30",
    icon: "bg-amber-500/10 text-amber-200",
    glow: "from-amber-500/[0.07]",
  },
  rose: {
    ring: "border-rose-400/30",
    icon: "bg-rose-500/10 text-rose-200",
    glow: "from-rose-500/[0.07]",
  },
  emerald: {
    ring: "border-emerald-400/30",
    icon: "bg-emerald-500/10 text-emerald-200",
    glow: "from-emerald-500/[0.08]",
  },
};

function RecoveryIcon({ kind }: { kind: SessionRecoveryKind }) {
  const cls = "h-5 w-5";
  switch (kind) {
    case "NOT_FOUND":
      return <SearchX className={cls} aria-hidden />;
    case "OFFLINE":
      return <WifiOff className={cls} aria-hidden />;
    case "RETRYABLE_ERROR":
      return <RefreshCw className={cls} aria-hidden />;
    case "TERMINAL_ERROR":
      return <AlertTriangle className={cls} aria-hidden />;
    case "AUTH_REQUIRED":
      return <LogIn className={cls} aria-hidden />;
    case "PRIVATE_OR_INVITE_REQUIRED":
      return <Lock className={cls} aria-hidden />;
  }
}

/** Shared control sizing: >=44px touch target, visible keyboard focus. */
const CONTROL_BASE =
  "inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full px-5 text-sm font-bold uppercase tracking-[0.18em] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-60";

/**
 * SessionDetailRecovery — the single settled-failure surface for
 * /sessions/$sessionId.
 *
 * Layout notes:
 * - bottom padding clears BottomNav (--bottom-nav-h) and the floating
 *   Ask ILWIR pill, plus the iOS safe-area inset;
 * - the card is width-capped and uses logical spacing only, so it is
 *   safe under RTL and cannot overflow horizontally at 320px;
 * - no entrance animation, so there is no layout shift and nothing to
 *   suppress under prefers-reduced-motion.
 */
export function SessionDetailRecovery({
  kind,
  message,
  onRetry,
  retrying = false,
  signInRedirect,
}: {
  kind: SessionRecoveryKind;
  /** Optional authored override. Never pass a backend message here. */
  message?: string;
  onRetry?: () => void;
  retrying?: boolean;
  /** Deep link (including any ?invite=) to resume after sign-in. */
  signInRedirect?: string;
}) {
  const { t } = useI18n();
  const copy = sessionRecoveryCopy(kind);
  const tone = TONE_STYLES[copy.tone];
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [online, setOnline] = useState(true);

  // Move focus to the headline so keyboard and screen-reader users land on
  // the explanation rather than back at the top of the document.
  useEffect(() => {
    headingRef.current?.focus();
  }, [kind]);

  // Connectivity is only consulted for the offline state, where retrying
  // while still disconnected would just fail again.
  useEffect(() => {
    if (kind !== "OFFLINE" || typeof window === "undefined") return;
    const sync = () => setOnline(window.navigator.onLine);
    sync();
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    return () => {
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
    };
  }, [kind]);

  const retryBlocked = kind === "OFFLINE" && !online;
  const showRetry = copy.primary === "retry" && typeof onRetry === "function";

  return (
    <div className="min-h-screen bg-background pb-[calc(var(--bottom-nav-h)+6rem+env(safe-area-inset-bottom))]">
      <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-border bg-background/80 px-5 py-3 backdrop-blur">
        <BackButton fallbackTo="/sessions" />
        <h1 className="flex-1 truncate font-display text-base font-bold text-pearl">{t("sd.session")}</h1>
      </header>

      <main className="px-5 pt-10">
        <section
          role={copy.live === "assertive" ? "alert" : "status"}
          aria-live={copy.live}
          className={`mx-auto max-w-sm overflow-hidden rounded-3xl border bg-gradient-to-b to-transparent p-6 shadow-elegant ${tone.ring} ${tone.glow}`}
        >
          <div className={`grid h-12 w-12 place-items-center rounded-2xl ${tone.icon}`}>
            <RecoveryIcon kind={kind} />
          </div>

          <p className="mt-4 text-[10px] font-bold uppercase tracking-[0.3em] text-mist">
            {t(copy.eyebrow)}
          </p>
          <h2
            ref={headingRef}
            tabIndex={-1}
            className="mt-1.5 font-display text-xl font-bold leading-tight text-pearl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow"
          >
            {t(copy.title)}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-mist">{message ?? t(copy.body)}</p>

          {retryBlocked ? (
            <p className="mt-4 text-xs font-semibold text-amber-200/90">
              {t("sd.rec.waitingForConnection")}
            </p>
          ) : null}

          <div className="mt-6 flex flex-col gap-2.5">
            {showRetry ? (
              <button
                type="button"
                onClick={onRetry}
                disabled={retrying || retryBlocked}
                aria-busy={retrying || undefined}
                className={`${CONTROL_BASE} bg-primary text-primary-foreground hover:bg-primary/90`}
              >
                <RefreshCw className={`h-4 w-4 ${retrying ? "animate-spin" : ""}`} aria-hidden />
                {retrying ? t("sd.rec.retrying") : copy.primaryLabel ? t(copy.primaryLabel) : ""}
              </button>
            ) : null}

            {copy.primary === "signIn" ? (
              <Link
                to="/login"
                search={(signInRedirect ? { redirect: signInRedirect } : {}) as never}
                className={`${CONTROL_BASE} bg-gradient-to-r from-emerald-core to-emerald-glow text-background`}
              >
                <LogIn className="h-4 w-4" aria-hidden />
                {copy.primaryLabel ? t(copy.primaryLabel) : ""}
              </Link>
            ) : null}

            {copy.primary === "discover" ? (
              <Link
                to="/sessions"
                className={`${CONTROL_BASE} bg-primary text-primary-foreground hover:bg-primary/90`}
              >
                <Compass className="h-4 w-4" aria-hidden />
                {copy.primaryLabel ? t(copy.primaryLabel) : ""}
              </Link>
            ) : null}

            {copy.primary === "discover" ? null : (
              <Link
                to="/sessions"
                className={`${CONTROL_BASE} border border-border text-pearl hover:border-emerald-glow/60`}
              >
                {t("sd.backToSessions")}
              </Link>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}

/**
 * Backward-compatible wrapper.
 *
 * The session detail route currently calls this with an authored message
 * and an optional retry handler. It keeps compiling unchanged while the
 * route's own T083/T084 wiring commit lands, at which point call sites
 * move to <SessionDetailRecovery kind=... />.
 */
export function SessionDetailUnavailable({
  message,
  onRetry,
  kind,
  retrying,
  signInRedirect,
}: {
  message: string;
  onRetry?: () => void;
  kind?: SessionRecoveryKind;
  retrying?: boolean;
  signInRedirect?: string;
}) {
  return (
    <SessionDetailRecovery
      kind={kind ?? (onRetry ? "RETRYABLE_ERROR" : "NOT_FOUND")}
      message={message}
      onRetry={onRetry}
      retrying={retrying}
      signInRedirect={signInRedirect}
    />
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
  const { t, locale } = useI18n();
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
    countdownLabel = t("sd.kickoff.ended");
    countdownTone = "border-white/10 bg-white/5 text-mist";
  } else if (isLive) {
    countdownLabel = t("sd.kickoff.live");
    countdownTone = "border-emerald-400/40 bg-emerald-500/15 text-emerald-200";
  } else {
    {
    const left = Math.max(0, msToStart);
    const days = Math.floor(left / 86400_000);
    const hours = Math.floor((left % 86400_000) / 3600_000);
    const mins = Math.floor((left % 3600_000) / 60_000);
    const parts: string[] = [];
    if (days > 0) parts.push(t("sd.cd.d", { n: days }));
    if (days > 0 || hours > 0) parts.push(t("sd.cd.h", { n: hours }));
    parts.push(t("sd.cd.m", { n: mins }));
    countdownLabel = t("sd.kickoff.startsIn", { time: parts.join(" ") });
  }
    countdownTone = "border-emerald-400/30 bg-emerald-500/10 text-emerald-100";
  }

  const dateLabel = formatDateLocalized(startIso ?? null, locale);
  const timeLabel = formatTimeLocalized(startIso ?? null, locale);
  const timeEndLabel = endIso ? formatTimeLocalized(endIso, locale) : null;
  const tz = formatTimeZone(startIso ?? null);

  const rangeLabel = (timeEndLabel
    ? t("sd.kickoff.rangeSpan", { date: dateLabel, from: timeLabel, to: timeEndLabel, tz })
    : t("sd.kickoff.rangeAt", { date: dateLabel, time: timeLabel, tz })
  ).trim();

  return (
    <section
      role="group"
      aria-label={t("sd.kickoff.aria", { range: rangeLabel, countdown: countdownLabel })}
      className="mt-5 rounded-3xl border border-emerald-400/25 bg-gradient-to-br from-emerald-500/10 via-white/[0.02] to-transparent p-4"
    >
      <div className="flex items-start gap-3">
        <div className="rounded-2xl border border-emerald-400/30 bg-emerald-500/10 p-2.5">
          <Clock className="h-5 w-5 text-emerald-200" aria-hidden />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-medium uppercase tracking-wider text-emerald-200/70">
            {t("sd.kickoff.label")}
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
            aria-label={t("sd.kickoff.untilAria", { countdown: countdownLabel })}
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
  const { t } = useI18n();
  const openPlayer = useOpenPlayer();
  // Normalise once. A caller that hands over anything but an array used to take
  // the whole section down with "b is not iterable" - the heading counted one
  // shape while the buckets assumed another. One array, one count, and a single
  // record of what actually arrived so the next occurrence names its own cause.
  const rows: any[] = Array.isArray(participants) ? participants : [];
  // A departed row is not a participant. `left` and `kicked` stay in the payload
  // because the page reads the viewer own row for the left/removed banners;
  // only rows still in the game belong in the roster heading and list.
  const visibleRows = rows.filter(
    (row) =>
      row.status === "joined" ||
      row.status === "attended" ||
      row.status === "waitlist",
  );
  useEffect(() => {
    console.info("[participants] rows", rows.length, "statuses", Array.from(new Set(rows.map((r) => r?.status ?? "unknown"))));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows.length]);
  const otherIds = rows
    .map((p) => p.user_id)
    .filter((id): id is string => !!id && id !== meId);
  const { data: mutualMap } = useMutualContext(otherIds);
  const activeRosterParticipants = rows.filter(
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
  const buckets = rows.reduce(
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
        {t("sd.participants", { n: visibleRows.length })}
      </h3>
      {isHost && (
        <div
          className="mb-3 flex flex-wrap items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider"
          aria-label={t("sd.rsvpBuckets.aria")}
        >
          <span className="rounded-full border border-emerald-core/40 bg-emerald-core/10 px-2.5 py-1 text-emerald-300">
            {t("sd.rsvp.in", { n: buckets.in })}
          </span>
          <span className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-amber-300">
            {t("sd.rsvp.late", { n: buckets.late })}
          </span>
          <span className="rounded-full border border-border bg-card px-2.5 py-1 text-mist">
            {t("sd.rsvp.pending", { n: buckets.pending })}
          </span>
          <span className="rounded-full border border-rose-500/40 bg-rose-500/10 px-2.5 py-1 text-rose-300">
            {t("sd.rsvp.out", { n: buckets.out })}
          </span>
          <ReliabilityLegend />
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {visibleRows.map((p) => {
          const isSelf = p.user_id === meId;
          const ctx = !isSelf ? mutualMap?.[p.user_id] : undefined;
          const rel = isHost ? reliabilityMap?.get(p.user_id) : undefined;
          // Attendance (a self check-in) is not identity verification. getVerifiedVariant reads
          // verified_trigger and returns the pin for attendance, the tick for identity, null for
          // neither - so a checked-in player never shows an identity tick again.
          const verifiedVariant = getVerifiedVariant(p.profiles as any);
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
                {p.profiles?.display_name ?? t("sd.lineup.playerFallback")}
                {verifiedVariant ? <VerifiedTick size="xs" variant={verifiedVariant} /> : null}
              </span>
              {/* Host-only: what this player bought and what they paid. The server attaches
                  these to the participant only for the host (see getSessionDetail), so a
                  player never receives another player's package or amount. Additive: when
                  neither is present the pill renders exactly as before. */}
              {isHost && (p.package_halves != null || p.payment != null) && (
                <span
                  title={
                    p.payment
                      ? "Package chosen at join and the payment recorded against it"
                      : "Package chosen at join. No payment recorded yet."
                  }
                  className={`shrink-0 rounded-full border px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider ${
                    p.payment
                      ? "border-emerald-core/50 bg-emerald-core/10 text-emerald-300"
                      : "border-gold/40 bg-gold/10 text-gold"
                  }`}
                >
                  {[
                    p.package_halves != null
                      ? p.halves_count && p.package_halves === p.halves_count
                        ? "FULL"
                        : `${p.package_halves}H`
                      : null,
                    p.payment
                      ? `${p.payment.currency} ${(p.payment.amount_cents / 100).toFixed(2)}`
                      : "unpaid",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              )}
              {p.status === "waitlist" && (
                <span className="text-[9px] font-bold uppercase tracking-[0.2em] text-gold">
                  {t("sd.rsvp.waitChip")}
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
            // Tapping a player opens their quick profile inside the session
            // (global PlayerQuickSheet) — it never navigates away from the page.
            <button
              key={p.id}
              type="button"
              onClick={() => openPlayer(p.user_id)}
              className={`${baseClass} transition hover:border-emerald-glow/60 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow`}
              aria-label={`View ${p.profiles?.display_name ?? "player"}'s profile`}
            >
              {pillInner}
            </button>
          );
        })}
      </div>
    </>
  );
}

export function ReliabilityLegend() {
  const { t } = useI18n();
  // Accessible popover: Radix handles Esc to close, focus-return to the
  // trigger, focus-trap inside the panel, and aria-expanded/aria-controls
  // wiring. Trigger has an explicit aria-label for screen readers; the
  // panel uses role="dialog" via PopoverContent + an aria-labelledby title.
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={t("sd.badges.triggerAria")}
          className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-mist hover:border-emerald-glow focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-glow"
        >
          <HelpCircle className="h-3 w-3" aria-hidden />
          <span>{t("sd.badges.trigger")}</span>
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={6}
        aria-labelledby="reliability-legend-title"
        className="w-72 text-left text-[11px] normal-case tracking-normal text-mist"
      >
        <p id="reliability-legend-title" className="mb-2 font-bold text-pearl">
          {t("sd.badges.title")}
        </p>
        <p className="mb-2">
          {t("sd.badges.explainer")}
        </p>
        <ul className="space-y-1.5" aria-label={t("sd.badges.meaningsAria")}>
          <li>
            <span className="mr-1.5 rounded-full border border-emerald-core/50 bg-emerald-core/10 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-emerald-300">
              {t("sd.badges.onTime")}
            </span>
            <span className="sr-only">: </span>{t("sd.badges.onTimeDef")}
          </li>
          <li>
            <span className="mr-1.5 rounded-full border border-emerald-core/30 bg-emerald-core/5 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-emerald-200">
              {t("sd.badges.reliable")}
            </span>
            <span className="sr-only">: </span>{t("sd.badges.reliableDef")}
          </li>
          <li>
            <span className="mr-1.5 rounded-full border border-rose-500/50 bg-rose-500/10 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-rose-300">
              N no-shows
            </span>
            <span className="sr-only">: </span>{t("sd.badges.noShowsDef")}
          </li>
          <li>
            <span className="mr-1.5 rounded-full border border-border bg-card px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-mist">
              {t("sd.badges.new")}
            </span>
            <span className="sr-only">: </span>{t("sd.badges.newDef")}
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
