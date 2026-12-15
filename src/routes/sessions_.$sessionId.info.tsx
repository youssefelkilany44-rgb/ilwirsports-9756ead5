import { createFileRoute, redirect, Link } from "@tanstack/react-router";
import { formatSessionRange } from "@/lib/format-datetime";
import { buildSessionShareUrl } from "@/lib/routes";
import { useEffect, useMemo, useState } from "react";
import { useUserId } from "@/hooks/use-user-id";
import { motion } from "framer-motion";
import { ArrowLeft, Calendar, Clock, MapPin, Users, Crown, Loader2, Radio, Trophy, ChevronRight, Share2, Navigation, LogIn, LogOut, CheckCircle2, CircleDot, Flag, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { openVenueDirections } from "@/lib/venue-directions";
import { getVenueDirectionsLink } from "@/lib/venue-model";
import { supabase } from "@/integrations/supabase/client";
import { safeSubscribe, safeRemoveChannel } from "@/integrations/supabase/safe-channel";
import { requireAuthClient } from "@/lib/require-auth-client";
import { transitions, tapStrong } from "@/lib/motion";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { PlayerChip } from "@/components/identity/PlayerChip";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";
import { useOnceAction } from "@/hooks/use-once-action";
import { BackButton } from "@/components/navigation/BackButton";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";

export const Route = createFileRoute("/sessions_/$sessionId/info")({
  beforeLoad: async () => {
    await requireAuthClient();
  },
  head: () => ({ meta: [{ title: "Session Info — ILWIR" }] }),
  component: SessionInfoPage,
});

type SessionRow = {
  id: string;
  title: string | null;
  start_at: string | null;
  venue_name: string | null;
  venue_address: string | null;
  status: string | null;
  host_id: string | null;
  capacity: number | null;
};

type ParticipantRow = {
  user_id: string;
  status: string;
  display_name: string | null;
  avatar_url: string | null;
  is_host?: boolean;
};

const PAGE_SIZE = 8;

function SessionInfoPage() {
  const { sessionId } = Route.useParams();
  const [session, setSession] = useState<SessionRow | null>(null);
  const [participants, setParticipants] = useState<ParticipantRow[]>([]);
  const [waitlist, setWaitlist] = useState<ParticipantRow[]>([]);
  const [hostName, setHostName] = useState<string | null>(null);
  const [hostAvatar, setHostAvatar] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const me = useUserId() ?? null;
  const [busy, setBusy] = useState(false);
  const [showAllParticipants, setShowAllParticipants] = useState(false);
  const [confirmLeaveOpen, setConfirmLeaveOpen] = useState(false);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  // Hydrate participants from DB (joined/attended + waitlist, ordered by joined_at)
  async function reloadParticipants(hostId: string | null) {
    const { data: parts } = await supabase
      .from("session_participants")
      .select("user_id, status, joined_at")
      .eq("session_id", sessionId)
      .in("status", ["joined", "attended", "waitlist"])
      .order("joined_at", { ascending: true });

    const ids = Array.from(new Set((parts ?? []).map((p) => p.user_id)));
    const profileMap = new Map<
      string,
      { display_name: string | null; avatar_url: string | null }
    >();
    if (ids.length) {
      const { data: profs } = await supabase
        .from("profiles")
        .select("id, display_name, avatar_url")
        .in("id", ids);
      for (const p of profs ?? []) {
        profileMap.set(p.id, { display_name: p.display_name, avatar_url: p.avatar_url });
      }
    }
    const mapped = (parts ?? []).map((p) => {
      const prof = profileMap.get(p.user_id);
      return {
        user_id: p.user_id,
        status: p.status,
        display_name: prof?.display_name ?? null,
        avatar_url: prof?.avatar_url ?? null,
        is_host: p.user_id === hostId,
      } satisfies ParticipantRow;
    });
    setParticipants(mapped.filter((p) => p.status === "joined" || p.status === "attended"));
    setWaitlist(mapped.filter((p) => p.status === "waitlist"));
  }

  useEffect(() => {
    let active = true;
    (async () => {
      const { data: s, error: sessionError } = await supabase
        .from("sessions")
        .select("id, title, start_at, venue_name, venue_address, status, host_id, capacity")
        .eq("id", sessionId)
        .maybeSingle();
      if (!active) return;
      if (sessionError) {
        // A read that failed is not a session that was deleted.
        setLoadError(true);
        setLoading(false);
        return;
      }
      setLoadError(false);
      setSession((s as SessionRow) ?? null);

      if (s?.host_id) {
        const { data: hp } = await supabase
          .from("profiles")
          .select("display_name, avatar_url")
          .eq("id", s.host_id)
          .maybeSingle();
        if (active && hp) {
          setHostName(hp.display_name ?? null);
          setHostAvatar(hp.avatar_url ?? null);
        }
      }

      await reloadParticipants(s?.host_id ?? null);
      if (active) setLoading(false);
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId, reloadKey]);

  // Realtime: subscribe to session_participants changes for this session
  useEffect(() => {
    if (!session) return;
    const channel = supabase
      .channel(`session-info:${sessionId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "session_participants",
          filter: `session_id=eq.${sessionId}`,
        },
        () => {
          reloadParticipants(session.host_id ?? null);
        },
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "sessions",
          filter: `id=eq.${sessionId}`,
        },
        (payload) => {
          setSession((prev) => (prev ? { ...prev, ...(payload.new as any) } : prev));
        },
      );
    safeSubscribe(channel);
    return () => {
      safeRemoveChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId, session?.host_id]);

  const myStatus = useMemo(
    () => (me ? (participants.find((p) => p.user_id === me)?.status ?? null) : null),
    [participants, me],
  );
  const isHost = !!(me && session?.host_id && me === session.host_id);
  const joined = myStatus === "joined" || myStatus === "attended";
  const isFull = !!(session?.capacity && participants.length >= session.capacity);
  const myWaitlistIndex = useMemo(
    () => (me ? waitlist.findIndex((p) => p.user_id === me) : -1),
    [waitlist, me],
  );
  const onWaitlist = myWaitlistIndex >= 0;
  const myWaitlistPosition = onWaitlist ? myWaitlistIndex + 1 : null;

  async function handleJoin() {
    if (busy) return;
    // Astra blocker 3: kicked is a moderation removal, not a state the player
    // can leave. The DB RPC also refuses (pending NOT_APPLIED migration); the
    // client stops the call with a truthful message either way.
    if (myStatus === "kicked") {
      toast.error("You were removed from this session.");
      return;
    }
    setBusy(true);
    try {
      const { error } = await supabase.rpc("join_session", { _session_id: sessionId });
      if (error) throw error;
      toast.success("You're in. See you on the pitch.");
      await reloadParticipants(session?.host_id ?? null);
    } catch (e: any) {
      toast.error(e?.message ?? "Could not join session");
    } finally {
      setBusy(false);
    }
  }

  async function handleLeave() {
    if (busy || !me) return;
    setBusy(true);
    try {
      const { error } = await supabase
        .from("session_participants")
        .update({ status: "left" })
        .eq("session_id", sessionId)
        .eq("user_id", me);
      if (error) throw error;
      toast.success("You've left this session.");
      await reloadParticipants(session?.host_id ?? null);
    } catch (e: any) {
      toast.error(e?.message ?? "Could not leave session");
    } finally {
      setBusy(false);
    }
  }

  async function handleShare() {
    // Premium canonical URL — never the sandbox / preview host. Drops the
    // `/info` tail because `/session/<slug>` is the shareable surface.
    const url = buildSessionShareUrl({ id: sessionId, slug: (session as any)?.slug ?? null });
    const startsLine = session?.start_at
      ? ` · ${new Date(session.start_at).toLocaleString(undefined, {
          weekday: "short",
          month: "short",
          day: "numeric",
          hour: "numeric",
          minute: "2-digit",
          hour12: true,
        })}`
      : "";
    const shareData = {
      title: session?.title ?? "ILWIR Session",
      text: `Join us: ${session?.title ?? "ILWIR Session"}${startsLine}`,
      url,
    };
    try {
      if (navigator.share) {
        await navigator.share(shareData);
        return;
      }
    } catch {
      // fall through to clipboard
    }
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Session link copied.");
    } catch {
      toast.error("Couldn't copy link.");
    }
  }

  // Tap-locked wrappers — swallow rapid double-taps that would otherwise
  // race the `busy` state guard (React state updates are async, so two
  // taps in the same frame both see busy=false and fire twice).
  const onJoin = useOnceAction(handleJoin, 900);
  const onLeave = useOnceAction(handleLeave, 900);
  const onShare = useOnceAction(handleShare, 600);

  // FR-079f — Navigate must NEVER fail silently. When the handoff cannot
  // resolve a destination (no coordinates, no confirmed address), the surface
  // shows the full address inline with a copy action — never just a toast that
  // vanishes, and never a tap that appears to do nothing.
  const [showNavigateFallback, setShowNavigateFallback] = useState(false);

  function openInMaps() {
    const link = getVenueDirectionsLink({
      venueId: null,
      name: session?.venue_name ?? null,
      formattedAddress: session?.venue_address ?? null,
      coordinates: null,
      placeIdentity: null,
      city: null,
      state: null,
      country: null,
      indoor: null,
    });
    if (!link.available) {
      setShowNavigateFallback(true);
      toast.error("Directions are available after a venue location is confirmed.");
      return;
    }
    const ok = openVenueDirections({
      formattedAddress: session?.venue_address ?? null,
      venueName: session?.venue_name ?? null,
    });
    if (!ok) {
      // Handoff itself failed (popup blocked, no handler) — same honest fallback.
      setShowNavigateFallback(true);
      toast.error("Couldn't open maps. The full address is shown below.");
    }
  }

  async function copyVenueAddress() {
    const addr = session?.venue_address ?? session?.venue_name;
    if (!addr) return;
    try {
      await navigator.clipboard.writeText(addr);
      toast.success("Address copied.");
    } catch {
      toast.error("Couldn't copy address.");
    }
  }

  if (loading) {
    return (
      <div className="grid min-h-screen place-items-center bg-background text-mist">
        <Loader2 className="h-5 w-5 animate-spin" />
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="grid min-h-screen place-items-center bg-background text-mist">
        <div className="rounded-2xl border border-white/10 bg-white/[0.04] px-6 py-8 text-center">
          <p className="font-display text-lg text-pearl">Couldn't load this session</p>
          <p className="mt-2 text-xs text-mist">Check your connection and try again.</p>
          <button
            type="button"
            onClick={() => {
              setLoadError(false);
              setLoading(true);
              setReloadKey((k) => k + 1);
            }}
            className="mt-3 inline-flex items-center gap-1 text-xs uppercase tracking-[0.2em] text-[var(--emerald-glow)]"
          >
            Try again
          </button>
        </div>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="grid min-h-screen place-items-center bg-background text-mist">
        <div className="rounded-2xl border border-white/10 bg-white/[0.04] px-6 py-8 text-center">
          <p className="font-display text-lg text-pearl">Session not found</p>
          <Link
            to="/sessions"
            className="mt-3 inline-flex items-center gap-1 text-xs uppercase tracking-[0.2em] text-[var(--emerald-glow)]"
          >
            Back to sessions <ChevronRight className="h-3 w-3" />
          </Link>
        </div>
      </div>
    );
  }

  const isLive = session.status === "live";
  const isCompleted = session.status === "completed";
  const isCancelled = session.status === "cancelled";
  const startMs = session.start_at ? new Date(session.start_at).getTime() : null;
  const endMs = (session as any).end_at ? new Date((session as any).end_at).getTime() : null;
  // Past = explicitly cancelled/completed, or end time (or +3h fallback) is behind us.
  // Disables join/leave actions while keeping the detail view readable.
  const isPastSession =
    isCancelled ||
    isCompleted ||
    (endMs ? Date.now() > endMs : startMs ? Date.now() > startMs + 3 * 60 * 60 * 1000 : false);
  const diffMs = startMs ? startMs - now : null;
  const countdown = formatCountdown(diffMs);
  const dateStr = session.start_at
    ? new Date(session.start_at).toLocaleDateString(undefined, {
        weekday: "long",
        month: "long",
        day: "numeric",
      })
    : null;
  const timeStr = session.start_at
    ? new Date(session.start_at).toLocaleTimeString(undefined, {
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
      })
    : null;
  const tzLabel = (() => {
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const short = session.start_at
        ? new Intl.DateTimeFormat(undefined, { timeZoneName: "short" })
            .formatToParts(new Date(session.start_at))
            .find((p) => p.type === "timeZoneName")?.value
        : null;
      return short ? `${short} · ${tz}` : tz;
    } catch {
      return null;
    }
  })();

  const stage: "scheduled" | "live" | "completed" = isCompleted
    ? "completed"
    : isLive
      ? "live"
      : "scheduled";

  return (
    <>
      <div data-tab-accent="chats" className="relative min-h-screen bg-background pb-32">
        {/* Ambient glow */}
        <div
          aria-hidden
          className="pointer-events-none absolute -top-24 left-1/2 h-80 w-[120%] -translate-x-1/2 blur-3xl opacity-70"
          style={{
            background:
              "radial-gradient(60% 60% at 50% 30%, color-mix(in oklab, var(--emerald-glow) 30%, transparent), transparent 70%)",
          }}
        />
        <div
          aria-hidden
          className="pointer-events-none absolute top-32 -right-24 h-72 w-72 rounded-full opacity-40 blur-3xl"
          style={{
            background:
              "radial-gradient(circle, color-mix(in oklab, var(--gold) 30%, transparent), transparent 70%)",
          }}
        />

        {/* Header */}
        <header className="sticky top-0 z-20 border-b border-white/10 bg-background/70 px-3 py-3 backdrop-blur-xl">
          <div className="flex items-center gap-3">
            <BackButton fallbackTo={`/sessions/${sessionId}`} />
            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-semibold uppercase tracking-[0.28em] text-mist">
                Session info
              </p>
              <h1 className="truncate font-display text-lg font-bold text-pearl tracking-tight">
                {session.title ?? "Session"}
              </h1>
            </div>
            <motion.button
              whileTap={tapStrong}
              transition={transitions.spring}
              onClick={onShare}
              className="grid h-10 w-10 place-items-center rounded-2xl border border-white/10 bg-white/[0.04] text-pearl backdrop-blur-xl"
              aria-label="Share session"
            >
              <Share2 className="h-4 w-4" />
            </motion.button>
            <Link
              to="/sessions/$sessionId"
              params={{ sessionId }}
              className="grid h-10 w-10 place-items-center rounded-2xl border border-[var(--gold)]/20 bg-gradient-to-br from-[var(--gold)]/[0.08] to-transparent text-[var(--gold)] backdrop-blur-xl"
              aria-label="Open full session"
            >
              <DiamondIcon className="h-4 w-4" />
            </Link>
          </div>
        </header>

        <main className="relative z-10 px-4 pt-5 space-y-4">
          {/* Status hero */}
          <motion.section
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={transitions.spring}
            className="relative overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-br from-white/[0.06] to-white/[0.015] p-5 backdrop-blur-xl"
          >
            <div className="flex items-center gap-2">
              {isLive ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--emerald-core)]/20 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.2em] text-[var(--emerald-glow)] ring-1 ring-[var(--emerald-glow)]/30">
                  <span className="relative inline-flex h-1.5 w-1.5">
                    <span className="absolute inset-0 animate-ping rounded-full bg-[var(--emerald-glow)] opacity-70" />
                    <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-[var(--emerald-glow)]" />
                  </span>
                  Live now
                </span>
              ) : countdown ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.06] px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.2em] text-pearl ring-1 ring-white/10">
                  <Radio className="h-3 w-3 text-[var(--gold)]" /> {countdown}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.04] px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.2em] text-mist ring-1 ring-white/10">
                  <Trophy className="h-3 w-3" /> {session.status ?? "Scheduled"}
                </span>
              )}
            </div>
            <h2 className="mt-3 font-display text-2xl text-pearl tracking-tight">
              {session.title}
            </h2>
            {hostName && (
              <div className="mt-3">
                <PlayerChip
                  userId={(session as any).host_id ?? null}
                  displayName={hostName}
                  avatarUrl={hostAvatar}
                  size="sm"
                  subline={
                    <span className="text-[10px] uppercase tracking-[0.2em] text-mist">Host</span>
                  }
                  meta={<Crown className="h-3 w-3 text-[var(--gold)]" />}
                />
              </div>
            )}

            {/* Status timeline */}
            <StatusTimeline stage={stage} />

            {/* Live "starts in" countdown */}
            {!isLive && !isCompleted && diffMs != null && diffMs > 0 && (
              <div className="mt-4 rounded-2xl border border-[var(--gold)]/20 bg-gradient-to-br from-[var(--gold)]/10 to-transparent p-3">
                <p className="text-[10px] font-semibold uppercase tracking-[0.24em] text-mist">
                  Starts in
                </p>
                <p className="mt-1 font-display text-2xl text-pearl tracking-tight tabular-nums">
                  {formatLiveCountdown(diffMs)}
                </p>
                {tzLabel && (
                  <p className="mt-1 text-[10px] uppercase tracking-[0.18em] text-mist">
                    Your local time · {tzLabel}
                  </p>
                )}
              </div>
            )}

            {/* Waitlist position banner */}
            {onWaitlist && myWaitlistPosition != null && (
              <div className="mt-3 flex items-center gap-3 rounded-2xl border border-[var(--gold)]/30 bg-[var(--gold)]/10 p-3">
                <div className="grid h-10 w-10 place-items-center rounded-xl bg-[var(--gold)]/20 text-[var(--gold)] font-display text-lg font-bold tabular-nums">
                  #{myWaitlistPosition}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[10px] font-bold uppercase tracking-[0.24em] text-[var(--gold)]">
                    You're on the waitlist
                  </p>
                  <p className="mt-0.5 text-xs text-pearl">
                    Position {myWaitlistPosition} of {waitlist.length} · we'll bump you up
                    automatically.
                  </p>
                </div>
              </div>
            )}
          </motion.section>

          {/* Detail tiles */}
          <section className="grid grid-cols-2 gap-3">
            <DetailTile
              icon={Calendar}
              label="Date"
              value={dateStr ?? "Not scheduled"}
              accent="emerald"
            />
            <DetailTile
              icon={Clock}
              label={tzLabel ? `Start · ${tzLabel.split(" · ")[0]}` : "Start"}
              value={timeStr ?? "—"}
              accent="gold"
            />
            <DetailTile
              icon={Users}
              label="Players"
              value={`${participants.length}${session.capacity ? ` / ${session.capacity}` : ""}`}
              accent="emerald"
            />
            <DetailTile
              icon={MapPin}
              label="Venue"
              value={session.venue_name ?? "TBD"}
              accent="gold"
            />
          </section>

          {/* Address with Open in Maps */}
          {(session.venue_address || session.venue_name) && (
            <motion.section
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ ...transitions.spring, delay: 0.05 }}
              className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 backdrop-blur-xl"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.24em] text-mist">
                    Address
                  </p>
                  <p className="mt-1 text-sm text-pearl">
                    {session.venue_address ?? session.venue_name}
                  </p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1.5">
                  <motion.button
                    whileTap={tapStrong}
                    transition={transitions.spring}
                    onClick={openInMaps}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[var(--emerald-glow)]/30 bg-[var(--emerald-core)]/15 px-3 py-2 text-[10px] font-bold uppercase tracking-[0.18em] text-[var(--emerald-glow)]"
                  >
                    <Navigation className="h-3.5 w-3.5" />
                    Maps
                  </motion.button>
                  {/* FR-079d — the venue address always has a copy action. */}
                  <button
                    type="button"
                    onClick={copyVenueAddress}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-[10px] font-bold uppercase tracking-[0.18em] text-mist transition hover:text-pearl"
                  >
                    Copy
                  </button>
                </div>
              </div>

              {/* FR-079f — never a tap that does nothing: when the handoff
                  fails, the full address plus a copy button are already on
                  screen. This notice makes the failure explicit. */}
              {showNavigateFallback && (
                <div
                  role="alert"
                  className="mt-3 rounded-xl border border-amber-400/30 bg-amber-400/10 p-3"
                >
                  <p className="text-[11px] font-semibold text-amber-100">
                    Maps handoff unavailable
                  </p>
                  <p className="mt-0.5 text-[11px] text-amber-100/80">
                    {session.venue_address ?? session.venue_name}
                  </p>
                  <button
                    type="button"
                    onClick={copyVenueAddress}
                    className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-amber-300/40 bg-amber-300/10 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-amber-100"
                  >
                    Copy address
                  </button>
                </div>
              )}

              {/* FR-079c — an inaccurate venue location is reportable from the
                  session surface. Opens a pre-filled report to the host. */}
              <button
                type="button"
                onClick={async () => {
                  try {
                    const { error } = await supabase.from("session_change_log").insert({
                      session_id: sessionId,
                      actor_id: me,
                      field: "venue_report",
                      prev_value: null,
                      new_value: "reported_inaccurate_location",
                      summary: "Viewer reported the venue location as inaccurate",
                      priority: "low",
                    } as any);
                    if (error) throw error;
                    toast.success(
                      "Thanks — the host has been told this location may be inaccurate.",
                    );
                  } catch {
                    toast.error("Couldn't send that report. Try again shortly.");
                  }
                }}
                className="mt-2 text-[10px] uppercase tracking-[0.18em] text-mist transition hover:text-pearl"
              >
                Report incorrect location
              </button>
            </motion.section>
          )}

          {/* Participants */}
          <section>
            <div className="flex items-center justify-between px-1 mb-2">
              <p className="text-[10px] font-semibold uppercase tracking-[0.24em] text-mist">
                Squad ({participants.length})
              </p>
              <span className="inline-flex items-center gap-1.5 text-[10px] uppercase tracking-[0.2em] text-[var(--emerald-glow)]">
                <span className="relative inline-flex h-1.5 w-1.5">
                  <span className="absolute inset-0 animate-ping rounded-full bg-[var(--emerald-glow)] opacity-70" />
                  <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-[var(--emerald-glow)]" />
                </span>
                Live
              </span>
            </div>
            {participants.length === 0 ? (
              <div className="rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-6 text-center backdrop-blur-xl">
                <p className="text-sm text-mist">No players have joined yet.</p>
              </div>
            ) : (
              <>
                <ul className="space-y-2">
                  {(showAllParticipants ? participants : participants.slice(0, PAGE_SIZE)).map(
                    (p, i) => (
                      <motion.li
                        key={p.user_id}
                        layout
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ ...transitions.spring, delay: Math.min(i * 0.02, 0.2) }}
                        className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.03] px-3 py-2.5 backdrop-blur-xl"
                      >
                        <PlayerChip
                          userId={p.user_id}
                          displayName={p.display_name ?? "Player"}
                          avatarUrl={p.avatar_url}
                          size="md"
                          subline={
                            <span className="text-[10px] uppercase tracking-[0.2em] text-mist">
                              {p.status === "attended" ? "Attended" : "Joined"}
                            </span>
                          }
                          meta={
                            <div className="flex items-center gap-1">
                              {p.is_host && (
                                <span className="inline-flex items-center gap-0.5 rounded-full bg-[var(--gold)]/15 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.16em] text-[var(--gold)]">
                                  <Crown className="h-2.5 w-2.5" /> Host
                                </span>
                              )}
                              {p.user_id === me && (
                                <span className="inline-flex items-center rounded-full bg-[var(--emerald-core)]/20 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.16em] text-[var(--emerald-glow)]">
                                  You
                                </span>
                              )}
                            </div>
                          }
                        />
                      </motion.li>
                    ),
                  )}
                </ul>
                {participants.length > PAGE_SIZE && (
                  <button
                    onClick={() => setShowAllParticipants((v) => !v)}
                    className="mt-2 w-full rounded-2xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-[11px] font-bold uppercase tracking-[0.2em] text-[var(--emerald-glow)] backdrop-blur-xl"
                  >
                    {showAllParticipants ? "Show less" : `View all ${participants.length} players`}
                  </button>
                )}
              </>
            )}

            {/* Waitlist preview */}
            {waitlist.length > 0 && (
              <div className="mt-5">
                <div className="flex items-center justify-between px-1 mb-2">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.24em] text-mist">
                    Waitlist ({waitlist.length})
                  </p>
                </div>
                <ul className="space-y-2">
                  {waitlist.slice(0, 5).map((p, i) => (
                    <li
                      key={p.user_id}
                      className="flex items-center gap-3 rounded-2xl border border-[var(--gold)]/15 bg-[var(--gold)]/[0.04] px-3 py-2 backdrop-blur-xl"
                    >
                      <span className="grid h-7 w-7 place-items-center rounded-lg bg-[var(--gold)]/15 text-[var(--gold)] text-[10px] font-bold tabular-nums">
                        #{i + 1}
                      </span>
                      <div className="flex-1">
                        <PlayerChip
                          userId={p.user_id}
                          displayName={p.display_name ?? "Player"}
                          avatarUrl={p.avatar_url}
                          size="sm"
                          meta={
                            p.user_id === me ? (
                              <span className="text-[9px] uppercase tracking-[0.16em] text-[var(--gold)]">
                                You
                              </span>
                            ) : undefined
                          }
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          {/* Open full session CTA */}
          <motion.div whileTap={tapStrong} transition={transitions.spring}>
            <Link
              to="/sessions/$sessionId"
              params={{ sessionId }}
              className="flex items-center justify-between rounded-2xl border border-[var(--emerald-glow)]/30 bg-gradient-to-br from-[var(--emerald-core)]/15 to-[var(--gold)]/10 px-4 py-3.5 backdrop-blur-xl"
            >
              <span className="inline-flex items-center gap-2 text-sm font-semibold text-pearl">
                <DiamondIcon className="h-4 w-4 text-[var(--gold)]" />
                Open full session page
              </span>
              <ChevronRight className="h-4 w-4 text-mist" />
            </Link>
          </motion.div>
        </main>

        {/* Sticky join/leave action bar — hidden entirely once the session is past or cancelled. */}
        {!isPastSession && (
          <div
            data-session-action-bar
            className="fixed inset-x-0 z-30 border-t border-white/10 bg-background/85 px-4 pt-3 backdrop-blur-md transition-[bottom] duration-300 ease-[var(--ease-spring)]"
            style={{
              bottom: "calc(var(--action-bar-offset) + var(--kb-inset, 0px))",
              paddingBottom: "var(--action-bar-pad-bottom, max(env(safe-area-inset-bottom), 0.75rem))",
              boxShadow: "var(--action-bar-shadow)",
            }}
          >
            <div className="mx-auto flex max-w-screen-md items-center gap-2">
              <motion.button
                whileTap={tapStrong}
                transition={transitions.spring}
                onClick={onShare}
                className="grid h-12 w-12 place-items-center rounded-2xl border border-white/10 bg-white/[0.04] text-pearl"
                aria-label="Share"
              >
                <Share2 className="h-4 w-4" />
              </motion.button>
              {isHost ? (
                <div className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-2xl border border-[var(--gold)]/30 bg-[var(--gold)]/10 px-4 py-3 text-[11px] font-bold uppercase tracking-[0.2em] text-[var(--gold)]">
                  <Crown className="h-3.5 w-3.5" /> You're hosting
                </div>
              ) : joined ? (
                <motion.button
                  whileTap={tapStrong}
                  transition={transitions.spring}
                  onClick={() => setConfirmLeaveOpen(true)}
                  disabled={busy}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-2xl border border-white/15 bg-white/[0.04] px-4 py-3 text-[11px] font-bold uppercase tracking-[0.2em] text-pearl disabled:opacity-60"
                >
                  {busy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <LogOut className="h-3.5 w-3.5" />
                  )}
                  Leave session
                </motion.button>
              ) : (
                <motion.button
                  whileTap={tapStrong}
                  transition={transitions.spring}
                  onClick={onJoin}
                  disabled={busy || isFull}
                  className={cn(
                    "flex-1 inline-flex items-center justify-center gap-1.5 rounded-2xl px-4 py-3 text-[11px] font-bold uppercase tracking-[0.2em] text-onyx disabled:opacity-60",
                    isFull
                      ? "bg-white/10 text-mist"
                      : "bg-gradient-to-r from-[var(--emerald-core)] to-[var(--emerald-glow)] glow-emerald-sm",
                  )}
                >
                  {busy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <LogIn className="h-3.5 w-3.5" />
                  )}
                  {isFull ? "Session full · Join waitlist" : "Join session"}
                </motion.button>
              )}
            </div>
          </div>
        )}
        {isPastSession &&
          (() => {
            const endIso = (session as any).end_at ?? session.start_at;
            const endLabel = formatSessionRange(session.start_at, endIso);
            return (
              <div
                data-session-action-bar
                className="fixed inset-x-0 z-30 border-t border-white/10 bg-background/85 px-4 pt-3 backdrop-blur-md transition-[bottom] duration-300 ease-[var(--ease-spring)]"
                style={{
                  bottom: "calc(var(--action-bar-offset) + var(--kb-inset, 0px))",
                  paddingBottom: "var(--action-bar-pad-bottom, max(env(safe-area-inset-bottom), 0.75rem))",
                  boxShadow: "var(--action-bar-shadow)",
                }}
              >
                <div
                  role="status"
                  aria-live="polite"
                  className="mx-auto flex max-w-screen-md flex-col items-center gap-0.5 rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3 text-center"
                >
                  <span className="text-[11px] font-bold uppercase tracking-[0.2em] text-pearl">
                    {isCancelled ? "Session cancelled" : "Session ended"}
                  </span>
                  <span className="text-[11px] text-mist">
                    {isCancelled
                      ? `Joining and chat are closed. Originally ${endLabel}.`
                      : `Joining and chat are closed. Ended ${endLabel}.`}
                  </span>
                </div>
              </div>
            );
          })()}

        {/* Confirm Leave dialog */}
        <AlertDialog open={confirmLeaveOpen} onOpenChange={setConfirmLeaveOpen}>
          <AlertDialogContent className="border border-white/10 bg-background/95 backdrop-blur-md">
            <AlertDialogHeader>
              <AlertDialogTitle className="flex items-center gap-2 font-display text-pearl">
                <AlertTriangle className="h-4 w-4 text-[var(--gold)]" />
                Leave this session?
              </AlertDialogTitle>
              <AlertDialogDescription className="text-mist">
                You'll lose your spot{onWaitlist ? " on the waitlist" : ""} and the squad will be
                notified.
                {isFull && !onWaitlist
                  ? " The next player on the waitlist will be promoted automatically."
                  : ""}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel className="border-white/10 bg-white/[0.04] text-pearl hover:bg-white/[0.08]">
                Stay in
              </AlertDialogCancel>
              <AlertDialogAction
                onClick={() => {
                  setConfirmLeaveOpen(false);
                  onLeave();
                }}
                className="bg-gradient-to-r from-[var(--gold)] to-[var(--gold)]/80 text-onyx hover:opacity-90"
              >
                <LogOut className="mr-1.5 h-3.5 w-3.5" />
                Leave session
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </>
  );
}

function StatusTimeline({ stage }: { stage: "scheduled" | "live" | "completed" }) {
  const steps: { id: typeof stage; label: string; icon: typeof CircleDot }[] = [
    { id: "scheduled", label: "Scheduled", icon: CircleDot },
    { id: "live", label: "Live", icon: Radio },
    { id: "completed", label: "Completed", icon: Flag },
  ];
  const currentIdx = steps.findIndex((s) => s.id === stage);
  return (
    <div className="mt-5 rounded-2xl border border-white/10 bg-onyx/40 p-3">
      <div className="relative flex items-center justify-between">
        <span
          aria-hidden
          className="absolute left-3 right-3 top-1/2 h-0.5 -translate-y-1/2 bg-white/10"
        />
        <span
          aria-hidden
          className="absolute left-3 top-1/2 h-0.5 -translate-y-1/2 bg-gradient-to-r from-[var(--emerald-core)] to-[var(--emerald-glow)] transition-[width] duration-500"
          style={{ width: `calc(${currentIdx === 0 ? 0 : currentIdx === 1 ? 50 : 100}% - 1.5rem)` }}
        />
        {steps.map((s, i) => {
          const passed = i < currentIdx;
          const active = i === currentIdx;
          const Icon = passed ? CheckCircle2 : s.icon;
          return (
            <div key={s.id} className="relative flex flex-col items-center gap-1.5">
              <span
                className={cn(
                  "grid h-8 w-8 place-items-center rounded-full border backdrop-blur-xl transition-colors",
                  active
                    ? "border-[var(--emerald-glow)]/60 bg-gradient-to-br from-[var(--emerald-core)] to-[var(--emerald-glow)] text-onyx glow-emerald-sm"
                    : passed
                      ? "border-[var(--emerald-glow)]/40 bg-[var(--emerald-core)]/30 text-[var(--emerald-glow)]"
                      : "border-white/10 bg-white/[0.03] text-mist",
                )}
              >
                {active && s.id === "live" ? (
                  <span className="relative inline-flex h-2 w-2">
                    <span className="absolute inset-0 animate-ping rounded-full bg-onyx opacity-70" />
                    <span className="relative inline-flex h-2 w-2 rounded-full bg-onyx" />
                  </span>
                ) : (
                  <Icon className="h-3.5 w-3.5" />
                )}
              </span>
              <span
                className={cn(
                  "text-[9px] font-bold uppercase tracking-[0.18em]",
                  active ? "text-pearl" : passed ? "text-[var(--emerald-glow)]" : "text-mist",
                )}
              >
                {s.label}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function DetailTile({
  icon: Icon,
  label,
  value,
  accent,
}: {
  icon: typeof Calendar;
  label: string;
  value: string;
  accent: "emerald" | "gold";
}) {
  return (
    <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03] p-3.5 backdrop-blur-xl">
      <div
        aria-hidden
        className="pointer-events-none absolute -top-6 -right-6 h-20 w-20 rounded-full opacity-50 blur-2xl"
        style={{
          background:
            accent === "emerald"
              ? "radial-gradient(circle, color-mix(in oklab, var(--emerald-glow) 35%, transparent), transparent 70%)"
              : "radial-gradient(circle, color-mix(in oklab, var(--gold) 30%, transparent), transparent 70%)",
        }}
      />
      <div className="relative flex items-center gap-2">
        <span
          className={
            accent === "emerald"
              ? "grid h-7 w-7 place-items-center rounded-xl bg-[var(--emerald-core)]/20 text-[var(--emerald-glow)]"
              : "grid h-7 w-7 place-items-center rounded-xl bg-[var(--gold)]/15 text-[var(--gold)]"
          }
        >
          <Icon className="h-3.5 w-3.5" />
        </span>
        <p className="text-[10px] font-semibold uppercase tracking-[0.24em] text-mist">{label}</p>
      </div>
      <p className="relative mt-2 truncate text-base font-semibold text-pearl">{value}</p>
    </div>
  );
}

function formatCountdown(diffMs: number | null): string | null {
  if (diffMs == null || diffMs <= 0) return null;
  const m = Math.floor(diffMs / 60000);
  if (m < 1) return "Starts now";
  if (m < 60) return `In ${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `In ${h}h`;
  const d = Math.floor(h / 24);
  return `In ${d}d`;
}

function formatLiveCountdown(diffMs: number): string {
  if (diffMs <= 0) return "Starting now";
  const totalSec = Math.floor(diffMs / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  const pad = (n: number) => n.toString().padStart(2, "0");
  if (days > 0) return `${days}d ${pad(hours)}h ${pad(minutes)}m`;
  if (hours > 0) return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  return `${pad(minutes)}:${pad(seconds)}`;
}
