/**
 * Flex match detail — opponent header, QR/self-attest attendance, score
 * submission (sets), confirm/dispute card for the receiver. Pulls match,
 * result, and attendance live.
 */
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Loader2,
  MessageCircle,
  CheckCircle2,
  AlertTriangle,
  Trophy,
  MapPin,
  Clock,
  ChevronLeft,
  Plus,
  Minus,
  ShieldCheck,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AvatarTier, asDisplayTier, type DisplayTier } from "@/components/identity/AvatarTier";
import { useUserId } from "@/hooks/use-user-id";
import {
  recordMatchAttendance,
  acceptFlexMatch,
  declineFlexMatch,
  getFlexScanCode,
  reportFlexScanGeo,
  reportFlexResult,
  confirmFlexResult,
  disputeFlexResult,
  rescheduleFlexMatch,
  reportFlexWalkover,
} from "@/lib/flex-leagues.functions";
import { toast } from "sonner";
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
import { StaffFlexMatchChip } from "@/components/staff/StaffFlexMatchChip";
import { BackButton } from "@/components/navigation/BackButton";
import { QuickGuideButton } from "@/components/leagues/LeagueQuickGuide";
import { FlexMatchPath } from "@/components/leagues/FlexMatchPath";
import { FlexHeadToHead } from "@/components/leagues/FlexHeadToHead";
import { PremiumCard } from "@/components/competitive/PremiumSurfaceKit";
import { HonoursCodeOfConductModal } from "@/components/leagues/HonoursCodeOfConductModal";
import { hasAcceptedHonoursCode } from "@/lib/honours-code";
import {
  deuceFormatLabel,
  formatSet,
  matchWinner,
  needsTiebreak,
  validateReport,
  type SetScore,
} from "@/lib/flex-set-score";

export const Route = createFileRoute("/flexmatch/$leagueId/$matchId")({
  head: () => ({ meta: [{ title: "Match — ILWIR" }] }),
  component: FlexMatchDetail,
});

type Side = "a" | "b";
type Participant = {
  user_id: string;
  side: Side;
  isPartner: boolean;
  rating: number;
  /** The club this player represents this season. Null reads as Independent. */
  club: { id: string; name: string } | null;
  profile: {
    display_name: string | null;
    avatar_url: string | null;
    display_tier: string | null;
  } | null;
};

function FlexMatchDetail() {
  const { leagueId, matchId } = Route.useParams();
  const me = useUserId();
  const qc = useQueryClient();

  const { data, isLoading, refetch } = useQuery({
    queryKey: ["flex-match-detail", matchId],
    queryFn: async () => {
      const [{ data: matchRow }, { data: result }, { data: attendance }] =
        await Promise.all([
        supabase
          .from("flex_matches")
          .select(
            "id, status, scheduled_at, deuce_format, session_id, season_id, division_id, side_a_scanned_at, side_b_scanned_at, " +
              "side_a:flex_players!flex_matches_side_a_player_id_fkey(user_id, rating, clubs:clubs(id, name)), " +
              "side_b:flex_players!flex_matches_side_b_player_id_fkey(user_id, rating, clubs:clubs(id, name)), " +
              "partner_a:flex_players!flex_matches_partner_a_id_fkey(user_id, rating, clubs:clubs(id, name)), " +
              "partner_b:flex_players!flex_matches_partner_b_id_fkey(user_id, rating, clubs:clubs(id, name))",
          )
          .eq("id", matchId)
          .maybeSingle(),
        supabase
          .from("flex_match_results")
          .select(
            "id, status, winner_side, sets, reported_by, confirmed_by, dispute_note, counter_sets, counter_winner_side, reported_at, confirmed_at",
          )
          .eq("match_id", matchId)
          .maybeSingle(),
        supabase
          .from("flex_match_attendance")
          .select("user_id, attended_at")
          .eq("match_id", matchId),
      ]);
      if (!matchRow) return null;
      // T070: the static QR token is retired. The issuer reads a rotating
      // 6-char code through getFlexScanCode (RotatingCodeGate below); the
      // secret never reaches the client.
      const match: any = { ...(matchRow as any) };
      const m: any = match;

      const sides: Array<{ rec: any; side: Side; isPartner: boolean }> = [
        { rec: m.side_a, side: "a" as Side, isPartner: false },
        { rec: m.partner_a, side: "a" as Side, isPartner: true },
        { rec: m.side_b, side: "b" as Side, isPartner: false },
        { rec: m.partner_b, side: "b" as Side, isPartner: true },
      ].filter((x) => x.rec?.user_id);

      const ids = sides.map((s) => s.rec.user_id);
      const { data: profs } = ids.length
        ? await supabase
            .from("profiles")
            .select("id, display_name, avatar_url, display_tier")
            .in("id", ids)
        : { data: [] as any[] };
      const pm: Record<string, any> = {};
      (profs ?? []).forEach((p: any) => {
        pm[p.id] = p;
      });

      const participants: Participant[] = sides.map((s) => ({
        user_id: s.rec.user_id,
        side: s.side,
        isPartner: s.isPartner,
        rating: s.rec.rating ?? 1500,
        club: (s.rec.clubs as { id: string; name: string } | null) ?? null,
        profile: pm[s.rec.user_id] ?? null,
      }));

      const attendanceSet = new Set((attendance ?? []).map((a: any) => a.user_id));
      return { match, result, participants, attendanceSet };
    },
    refetchInterval: (q) => {
      const d: any = q.state.data;
      if (!d) return false;
      const s = d.match?.status;
      if (s === "accepted") {
        if (d.match?.side_a_scanned_at && d.match?.side_b_scanned_at) return false;
        return 3_000;
      }
      return false;
    },
  });

  // Realtime: refresh as soon as the opponent scans
  useEffect(() => {
    if (!matchId) return;
    const ch = supabase
      .channel(`flex-match-detail:${matchId}`)
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "flex_matches", filter: `id=eq.${matchId}` },
        () => {
          refetch();
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [matchId, refetch]);

  if (isLoading) {
    return (
      <div className="min-h-screen grid place-items-center">
        <Loader2 className="size-5 animate-spin" />
      </div>
    );
  }
  if (!data) {
    return <div className="p-8 text-center text-muted-foreground">Match not found.</div>;
  }

  const { match: rawMatch, result, participants, attendanceSet } = data;
  const match = rawMatch as any;
  const mySide = participants.find((p) => p.user_id === me)?.side ?? null;
  const opponentSide: Side | null = mySide ? (mySide === "a" ? "b" : "a") : null;
  const opponents = participants.filter((p) => p.side !== mySide);
  const isParticipant = !!mySide;
  const attended =
    match.status === "attended" ||
    match.status === "reported" ||
    match.status === "confirmed" ||
    match.status === "auto_confirmed";
  const opponentMain = opponents.find((p) => !p.isPartner) ?? opponents[0];

  // Doubles is a property of the match, not of the league: a flex_doubles
  // season still books the occasional singles match.
  const isDoubles = !!(match.partner_a || match.partner_b);

  const refresh = () => {
    refetch();
    qc.invalidateQueries({ queryKey: ["flex-match-detail", matchId] });
  };

  return (
    <div className="min-h-screen bg-background pb-[calc(var(--bottom-nav-h)+1.25rem)]">
      <div className="sticky top-0 z-30 flex items-center gap-2 border-b border-white/8 bg-background/90 px-4 py-3 backdrop-blur-md">
        <BackButton fallbackTo={`/leagues/${leagueId}`} />
        <h1 className="font-display text-sm font-bold text-pearl">Match</h1>
        <div className="ml-auto flex items-center gap-3">
          <QuickGuideButton topic="report" isDoubles={isDoubles} label="How to report" />
          <QuickGuideButton topic="scoring" isDoubles={isDoubles} label="Scoring" />
        </div>
      </div>
      <StaffFlexMatchChip
        matchId={matchId}
        status={match.status}
        currentScheduledAt={match.scheduled_at}
        onDone={refresh}
      />

      <FlexMatchPath
        matchStatus={match.status}
        resultStatus={result?.status ?? null}
        className="mx-4 mt-4"
      />
      {result ? (
        <FlexHeadToHead
          nameA={participants.find((p) => p.side === "a" && !p.isPartner)?.profile?.display_name ?? "Side A"}
          nameB={participants.find((p) => p.side === "b" && !p.isPartner)?.profile?.display_name ?? "Side B"}
          sets={
            Array.isArray(result.sets)
              ? (result.sets as unknown[]).filter(
                  (s): s is SetScore =>
                    !!s &&
                    typeof s === "object" &&
                    typeof (s as SetScore).a === "number" &&
                    typeof (s as SetScore).b === "number",
                )
              : null
          }
          winnerSide={result.winner_side === "a" || result.winner_side === "b" ? result.winner_side : null}
        />
      ) : null}

      {match.status === "proposed" && isParticipant ? (
        <FlexProposalActions
          matchId={matchId}
          canRespond={mySide === "b"}
          onDone={refresh}
        />
      ) : null}

      {/* Opponent header */}
      <div className="px-4 mt-4">
        <PremiumCard
          tone={opponentMain?.profile?.display_tier === "elite" ? "elite" : "default"}
          className="p-4 flex items-center gap-3"
        >
          {opponentMain ? (
            <>
              <AvatarTier
                userId={opponentMain.user_id}
                avatarUrl={opponentMain.profile?.avatar_url ?? null}
                displayName={opponentMain.profile?.display_name ?? "Opponent"}
                tier={asDisplayTier(opponentMain.profile?.display_tier ?? "free") as DisplayTier}
                size={44}
              />
              <div className="flex-1 min-w-0">
                <div className="font-semibold truncate">
                  {opponentMain.profile?.display_name ?? "Opponent"}
                </div>
                <div className="text-[11px] text-muted-foreground">
                  Rating {Math.round(opponentMain.rating)} ·{" "}
                  {deuceFormatLabel(match.deuce_format) ?? "—"}
                </div>
                {/* Independent is stated, not left blank — most of a ladder
                    is independent, and an empty line reads as a club name
                    that failed to load. */}
                <div className="truncate text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
                  {opponentMain.club?.name ?? "Independent"}
                </div>
              </div>
              <Link
                to="/dm/$userId"
                params={{ userId: opponentMain.user_id }}
                className="inline-flex items-center gap-1 rounded-full border border-border px-3 py-1.5 text-[11px] font-medium hover:bg-card"
              >
                <MessageCircle className="size-3" /> Coordinate
              </Link>
            </>
          ) : (
            <div className="text-sm text-muted-foreground">Match participants loading…</div>
          )}
        </PremiumCard>
      </div>

      {/* Meta */}
      <div className="px-4 mt-3 grid grid-cols-2 gap-2">
        <Meta
          icon={Clock}
          label="Scheduled"
          value={
            match.scheduled_at
              ? new Date(match.scheduled_at).toLocaleString()
              : "Coordinate in chat"
          }
        />
        <Meta
          icon={MapPin}
          label="Venue / Session"
          value={
            match.session_id ? (
              <Link
                to="/sessions/$sessionId"
                params={{ sessionId: match.session_id }}
                className="text-primary"
              >
                Open session
              </Link>
            ) : (
              "TBD"
            )
          }
        />
      </div>

      {/* FR-042: move a match both players agreed to move. Reachable while the
          match is still proposed/accepted — the server refuses any other state
          and refuses a move only one side asked for. */}
      {isParticipant && (match.status === "proposed" || match.status === "accepted") && (
        <FlexRescheduleCard
          matchId={match.id}
          currentScheduledAt={match.scheduled_at}
          onDone={refresh}
        />
      )}

      {/* Attendance */}
      <SectionCard
        title="Attendance"
        subtitle="Both sides must mark attended before scores can be reported."
      >
        <div className="space-y-1.5">
          {participants.map((p) => {
            const here = attendanceSet.has(p.user_id);
            const isMe = p.user_id === me;
            return (
              <div key={p.user_id} className="flex items-center gap-2.5">
                <AvatarTier
                  userId={p.user_id}
                  avatarUrl={p.profile?.avatar_url ?? null}
                  displayName={p.profile?.display_name ?? "Player"}
                  tier={asDisplayTier(p.profile?.display_tier ?? "free")}
                  size={22}
                  noOpen
                />
                <span className="min-w-0 flex-1 truncate text-sm">
                  {p.profile?.display_name ?? "Player"}
                  {isMe && (
                    <span className="ml-1.5 text-[10px] uppercase tracking-wider text-emerald-glow">
                      You
                    </span>
                  )}
                  <span className="block truncate text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
                    {p.club?.name ?? "Independent"}
                  </span>
                </span>
                {here ? (
                  <span className="inline-flex items-center gap-1 text-[10px] uppercase tracking-wider text-emerald-glow font-semibold">
                    <CheckCircle2 className="size-3" /> Here
                  </span>
                ) : isMe && (match.status === "accepted" || match.status === "attended") ? (
                  <MarkAttendedButton matchId={matchId} userId={p.user_id} onDone={refresh} />
                ) : (
                  <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
                    Waiting
                  </span>
                )}
              </div>
            );
          })}
        </div>
        {!attended && (
          <p className="mt-3 text-[11px] text-muted-foreground leading-relaxed">
            Scan the venue QR code at the session, or tap "I'm here" once you arrive.
          </p>
        )}
      </SectionCard>

      {match.status === "accepted" && mySide === "b" && (
        <RotatingCodeGate
          matchId={match.id}
          aScannedAt={match.side_a_scanned_at}
          bScannedAt={match.side_b_scanned_at}
          aName={
            participants.find((p) => p.side === "a" && !p.isPartner)?.profile?.display_name ??
            "Side A"
          }
          bName={
            participants.find((p) => p.side === "b" && !p.isPartner)?.profile?.display_name ??
            "Side B"
          }
        />
      )}

      {/* Side A (the scanner, incl. their doubles partner) enters side B's
          rotating 6-char code. Without this entry point the verify screen was
          unreachable and score reporting stayed locked on every match. */}
      {match.status === "accepted" && mySide === "a" && !match.side_a_scanned_at && (
        <SectionCard
          title="Verify you played"
          subtitle="Ask your opponent to open this match — their screen shows a 6-character code."
        >
          <Link
            to="/match/$matchId/verify"
            params={{ matchId: match.id }}
            search={{}}
            data-testid="flex-enter-code"
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow"
          >
            <ShieldCheck className="size-4" aria-hidden="true" />
            Enter opponent's code
          </Link>
          <p className="mt-2 text-[11px] text-muted-foreground leading-relaxed">
            Turn on location on both phones. The code changes every 15 seconds — type the one on
            screen now.
          </p>
        </SectionCard>
      )}

      {isParticipant && (
        <div className="px-1 -mt-2 text-right">
          <Link
            to="/match/$matchId/scan-audit"
            params={{ matchId: match.id }}
            className="text-[11px] text-mist hover:text-pearl underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow rounded"
          >
            View my scan history →
          </Link>
        </div>
      )}

      {/* Score / Result */}
      {result ? (
        <ResultCard
          result={result}
          participants={participants}
          mySide={mySide}
          matchId={matchId}
          onDone={refresh}
        />
      ) : isParticipant && (match.status === "accepted" || match.status === "attended") ? (
        <>
          {/* W4: the score form only opens once both sides have scanned in, the same gate the server
              enforces (attendance_required). Until then the walkover card is the only result action. */}
          {match.side_a_scanned_at && match.side_b_scanned_at ? (
            <ReportScoreCard matchId={matchId} onDone={refresh} />
          ) : null}
          {/* FR-042: the no-show path. Without it a player who turned up and
              found nobody there had no way to close the match at all. */}
          <FlexWalkoverCard matchId={matchId} mySide={mySide} onDone={refresh} />
        </>
      ) : isParticipant ? (
        <SectionCard title="Submit result">
          <div className="rounded-xl border border-amber-400/30 bg-amber-500/[0.06] p-3 text-[11px] text-amber-200/90 flex gap-2">
            <AlertTriangle className="size-4 shrink-0 mt-0.5" />
            <span>
              {match.status === "accepted"
                ? "Score reporting unlocks the moment both players scan the QR Trust Gate above. No scan — no score."
                : "Both sides must accept and verify attendance via the QR Trust Gate before scores can be reported."}
            </span>
          </div>
        </SectionCard>
      ) : null}
    </div>
  );
}

function FlexProposalActions({
  matchId,
  canRespond,
  onDone,
}: {
  matchId: string;
  canRespond: boolean;
  onDone: () => void;
}) {
  const accept = useServerFn(acceptFlexMatch);
  const decline = useServerFn(declineFlexMatch);
  const [busy, setBusy] = useState<"accept" | "decline" | null>(null);
  if (!canRespond) {
    return (
      <SectionCard title="Proposal sent" subtitle="Your opponent must accept before attendance opens.">
        <p className="text-sm text-muted-foreground">Waiting for your opponent’s response.</p>
      </SectionCard>
    );
  }
  const respond = async (action: "accept" | "decline") => {
    setBusy(action);
    try {
      const fn = action === "accept" ? accept : decline;
      await fn({ data: { match_id: matchId } });
      toast.success(action === "accept" ? "Match accepted" : "Match declined");
      onDone();
    } catch (error) {
      toast.error("Couldn’t update proposal", { description: (error as Error).message });
    } finally {
      setBusy(null);
    }
  };
  return (
    <SectionCard title="Match proposal" subtitle="Accept to unlock coordination and attendance.">
      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => respond("decline")}
          disabled={busy !== null}
          className="min-h-11 rounded-xl border border-border px-4 text-sm font-semibold disabled:opacity-50"
        >
          {busy === "decline" ? <Loader2 className="mx-auto size-4 animate-spin" /> : "Decline"}
        </button>
        <button
          type="button"
          onClick={() => respond("accept")}
          disabled={busy !== null}
          className="min-h-11 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-50"
        >
          {busy === "accept" ? <Loader2 className="mx-auto size-4 animate-spin" /> : "Accept"}
        </button>
      </div>
    </SectionCard>
  );
}

/**
 * The picker default: the current time, or tomorrow evening when the match has never been given one.
 * Pure, so it can run in an effect (and never in render).
 */
function defaultRescheduleInput(currentScheduledAt: string | null, now: number): string {
  const base = currentScheduledAt ? new Date(currentScheduledAt) : new Date(now);
  if (!currentScheduledAt) base.setDate(base.getDate() + 1);
  base.setSeconds(0, 0);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${base.getFullYear()}-${pad(base.getMonth() + 1)}-${pad(base.getDate())}T${pad(base.getHours())}:${pad(base.getMinutes())}`;
}

const RESCHEDULE_ERROR_TEXT: Record<string, string> = {
  reschedule_cap_reached: "This match has already been moved twice",
  match_locked: "This match can no longer be moved",
  scheduled_at_must_be_future: "Pick a time in the future",
  reschedule_not_recorded: "The change could not be saved, so nothing moved. Please try again.",
  match_changed_retry: "The match changed while you were submitting. Refresh and try again.",
};

const WALKOVER_ERROR_TEXT: Record<string, string> = {
  walkover_scan_required: "Scan in first",
  walkover_winner_must_be_present_side: "Only the side that showed up can win a walkover",
  match_locked: "This match can no longer be reported",
};

/** The message for a known server code, else the fallback. Raw codes never reach a toast. */
function friendlyMessage(e: unknown, table: Record<string, string>, fallback: string): string {
  const code = e instanceof Error ? e.message : "";
  return table[code] ?? fallback;
}

function FlexRescheduleCard({
  matchId,
  currentScheduledAt,
  onDone,
}: {
  matchId: string;
  currentScheduledAt: string | null;
  onDone: () => void;
}) {
  const fn = useServerFn(rescheduleFlexMatch);
  const [busy, setBusy] = useState(false);
  // W4: the picker's default is computed in an effect, never in render. Empty until the effect runs.
  const [when, setWhen] = useState("");
  useEffect(() => {
    setWhen(defaultRescheduleInput(currentScheduledAt, Date.now()));
  }, [currentScheduledAt]);

  const submit = async () => {
    const ms = new Date(when).getTime();
    if (!Number.isFinite(ms)) {
      toast.error("Pick a date and time");
      return;
    }
    setBusy(true);
    try {
      const res = await fn({
        data: { match_id: matchId, scheduled_at: new Date(ms).toISOString() },
      });
      if ((res as any)?.applied) {
        toast.success("Match moved", {
          description: "Both sides agreed on the new time.",
        });
        onDone();
      } else {
        toast.success("Reschedule proposed", {
          description:
            "Your opponent must open this match and submit the same new time. Nothing moves until they do.",
        });
      }
    } catch (e: unknown) {
      // W4: a known code maps to plain words. An unknown code never reaches the screen.
      toast.error(friendlyMessage(e, RESCHEDULE_ERROR_TEXT, "Could not reschedule. Please try again."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SectionCard
      title="Reschedule"
      subtitle="Both players must submit the same new time. A match can be moved twice."
    >
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
        <label className="flex-1">
          <span className="mb-1 block text-[10px] uppercase tracking-wider text-muted-foreground">
            New time
          </span>
          <input
            type="datetime-local"
            value={when}
            onChange={(e) => setWhen(e.target.value)}
            data-testid="flex-reschedule"
            className="min-h-11 w-full rounded-xl border border-border bg-card/40 px-3 text-sm"
          />
        </label>
        <button
          type="button"
          onClick={submit}
          disabled={busy}
          className="min-h-11 rounded-xl border border-border px-4 text-sm font-semibold disabled:opacity-50"
        >
          {busy ? <Loader2 className="mx-auto size-4 animate-spin" /> : "Submit new time"}
        </button>
      </div>
      <p className="mt-2 text-[11px] text-muted-foreground leading-relaxed">
        Submitting a time only proposes it. The move happens when your opponent submits the same
        time — one player cannot move a match on their own.
      </p>
    </SectionCard>
  );
}

function FlexWalkoverCard({
  matchId,
  mySide,
  onDone,
}: {
  matchId: string;
  mySide: "a" | "b" | null;
  onDone: () => void;
}) {
  const fn = useServerFn(reportFlexWalkover);
  const [busy, setBusy] = useState(false);
  // W4: the in-app confirm replaces window.confirm. The report runs only from its action button.
  const [confirmOpen, setConfirmOpen] = useState(false);
  const report = async () => {
    if (!mySide) return;
    setBusy(true);
    try {
      await fn({ data: { match_id: matchId, winner_side: mySide } });
      toast.success("Walkover reported", {
        description: "Your opponent has 48 hours to dispute it.",
      });
      onDone();
    } catch (e: unknown) {
      toast.error(friendlyMessage(e, WALKOVER_ERROR_TEXT, "Could not report the walkover. Please try again."));
    } finally {
      setBusy(false);
    }
  };
  return (
    <SectionCard
      title="Opponent didn't show?"
      subtitle="Report a walkover. You must have scanned in — the QR scan is the evidence you were there."
    >
      <button
        type="button"
        onClick={() => setConfirmOpen(true)}
        disabled={busy}
        data-testid="flex-walkover"
        className="min-h-11 w-full rounded-xl border border-amber-400/40 px-4 text-sm font-semibold text-amber-200 disabled:opacity-50"
      >
        {busy ? <Loader2 className="mx-auto size-4 animate-spin" /> : "Report walkover"}
      </button>
      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Report a walkover?</AlertDialogTitle>
            <AlertDialogDescription>
              Your opponent has 48 hours to dispute it.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-11">Not now</AlertDialogCancel>
            <AlertDialogAction className="min-h-11" onClick={report}>
              Report walkover
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <p className="mt-2 text-[11px] text-muted-foreground leading-relaxed">
        The result is recorded with no sets and counts as a played match for both players. Your
        opponent can dispute it for 48 hours, after which it stands.
      </p>
    </SectionCard>
  );
}

function Meta({ icon: Icon, label, value }: { icon: any; label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-border bg-card/40 p-3">
      <div className="text-[10px] uppercase tracking-wider text-muted-foreground inline-flex items-center gap-1">
        <Icon className="size-3" /> {label}
      </div>
      <div className="mt-1 text-sm">{value}</div>
    </div>
  );
}

function SectionCard({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="px-4 mt-4">
      <PremiumCard className="p-4">
        <div className="text-sm font-semibold text-pearl">{title}</div>
        {subtitle && <div className="text-[11px] text-mist mt-0.5">{subtitle}</div>}
        <div className="mt-3">{children}</div>
      </PremiumCard>
    </div>
  );
}

function MarkAttendedButton({
  matchId,
  userId,
  onDone,
}: {
  matchId: string;
  userId: string;
  onDone: () => void;
}) {
  const fn = useServerFn(recordMatchAttendance);
  const [busy, setBusy] = useState(false);
  return (
    <button
      onClick={async () => {
        setBusy(true);
        try {
          await fn({ data: { match_id: matchId, user_id: userId } });
          toast.success("Marked attended");
          onDone();
        } catch (e: any) {
          toast.error("Couldn't mark attendance", { description: e?.message });
        } finally {
          setBusy(false);
        }
      }}
      disabled={busy}
      className="inline-flex min-h-11 items-center gap-1 rounded-full bg-primary text-primary-foreground px-3 py-2 text-[11px] font-semibold disabled:opacity-50"
    >
      {busy ? <Loader2 className="size-3 animate-spin" /> : <CheckCircle2 className="size-3" />} I'm
      here
    </button>
  );
}

function ReportScoreCard({ matchId, onDone }: { matchId: string; onDone: () => void }) {
  const fn = useServerFn(reportFlexResult);
  const [sets, setSets] = useState<SetScore[]>([{ a: 0, b: 0 }]);
  const [busy, setBusy] = useState(false);
  // The Honours Code gate: shown once, immediately before a player's first
  // reported result. `pendingSubmit` remembers that a submit was interrupted so
  // agreeing resumes it rather than making the player tap twice.
  const [honoursOpen, setHonoursOpen] = useState(false);
  const [pendingSubmit, setPendingSubmit] = useState(false);

  const winnerSide = useMemo<Side | null>(() => matchWinner(sets), [sets]);
  const problem = useMemo(() => validateReport(sets), [sets]);

  const setSet = (i: number, key: "a" | "b" | "ta" | "tb", val: number) => {
    setSets((cur) => cur.map((s, idx) => (idx === i ? { ...s, [key]: Math.max(0, val) } : s)));
  };

  const send = async () => {
    setBusy(true);
    try {
      await fn({
        data: {
          match_id: matchId,
          winner_side: winnerSide as Side,
          sets,
          match_format: "best_of_3_sets",
        },
      });
      toast.success("Score reported", { description: "Your opponent will confirm or dispute." });
      onDone();
    } catch (e: any) {
      toast.error("Couldn't submit", { description: e?.message });
    } finally {
      setBusy(false);
    }
  };

  const submit = async () => {
    if (problem) {
      toast.error(problem);
      return;
    }
    if (!hasAcceptedHonoursCode()) {
      setPendingSubmit(true);
      setHonoursOpen(true);
      return;
    }
    await send();
  };

  return (
    <SectionCard
      title="Submit result"
      subtitle="Games per set, plus the tiebreak where one was played. Your opponent confirms after."
    >
      <div className="space-y-2">
        {sets.map((s, i) => (
          <div key={i} className="rounded-xl border border-border bg-card/40 p-2.5">
            <div className="grid grid-cols-[1fr_auto_auto_auto] items-center gap-2">
              <div className="text-[11px] text-muted-foreground">
                {s.superTb ? "Super TB" : `Set ${i + 1}`}
              </div>
              <SetStepper label="You" value={s.a} onChange={(v) => setSet(i, "a", v)} />
              <span className="text-xs text-muted-foreground">—</span>
              <SetStepper label="Opp" value={s.b} onChange={(v) => setSet(i, "b", v)} />
            </div>

            {/* A 7-6 set is meaningless without its tiebreak, so ask for it the
                moment the games say one was played. */}
            {needsTiebreak(s) && (
              <div className="mt-2 grid grid-cols-[1fr_auto_auto_auto] items-center gap-2 border-t border-border/60 pt-2">
                <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-gold/80">
                  Tiebreak
                </div>
                <SetStepper label="Tiebreak you" value={s.ta ?? 0} onChange={(v) => setSet(i, "ta", v)} />
                <span className="text-xs text-muted-foreground">—</span>
                <SetStepper label="Tiebreak opp" value={s.tb ?? 0} onChange={(v) => setSet(i, "tb", v)} />
              </div>
            )}

            {s.superTb && (
              <p className="mt-1.5 text-[10px] text-muted-foreground">
                Deciding super tie-break — first to 10, win by 2.
              </p>
            )}
          </div>
        ))}

        <div className="flex flex-wrap gap-2">
          {sets.length < 5 && (
            <button
              onClick={() => setSets([...sets, { a: 0, b: 0 }])}
              className="text-[11px] rounded-full border border-border px-3 py-1 text-muted-foreground"
            >
              + Set
            </button>
          )}
          {/* The 3rd-set decider is a different game, not another set — offer it
              explicitly once two sets are on the card. */}
          {sets.length === 2 && !sets.some((s) => s.superTb) && (
            <button
              onClick={() => setSets([...sets, { a: 0, b: 0, superTb: true }])}
              className="text-[11px] rounded-full border border-gold/40 bg-gold/10 px-3 py-1 font-semibold text-gold"
            >
              + Super tie-break
            </button>
          )}
          {sets.length > 1 && (
            <button
              onClick={() => setSets(sets.slice(0, -1))}
              className="text-[11px] rounded-full border border-border px-3 py-1 text-muted-foreground"
            >
              − Set
            </button>
          )}
        </div>

        {problem ? <p className="text-[11px] text-muted-foreground">{problem}</p> : null}

        <button
          onClick={submit}
          disabled={busy || !!problem}
          className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-primary text-primary-foreground py-2.5 text-sm font-semibold disabled:opacity-50"
        >
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Trophy className="size-4" />}
          Submit score
        </button>
      </div>

      <HonoursCodeOfConductModal
        open={honoursOpen}
        onAgree={() => {
          setHonoursOpen(false);
          if (pendingSubmit) {
            setPendingSubmit(false);
            void send();
          }
        }}
        onDecline={() => {
          setHonoursOpen(false);
          setPendingSubmit(false);
        }}
      />
    </SectionCard>
  );
}

function SetStepper({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
}) {
  return (
    <div className="inline-flex items-center gap-1">
      <button
        onClick={() => onChange(value - 1)}
        aria-label={`Decrease ${label}`}
        className="rounded-md border border-border w-7 h-7 grid place-items-center text-muted-foreground"
      >
        <Minus className="size-3" />
      </button>
      <div className="w-8 text-center text-sm font-semibold tabular-nums">{value}</div>
      <button
        onClick={() => onChange(value + 1)}
        aria-label={`Increase ${label}`}
        className="rounded-md border border-border w-7 h-7 grid place-items-center text-muted-foreground"
      >
        <Plus className="size-3" />
      </button>
    </div>
  );
}

function ResultCard({
  result,
  participants,
  mySide,
  matchId,
  onDone,
}: {
  result: any;
  participants: Participant[];
  mySide: Side | null;
  matchId: string;
  onDone: () => void;
}) {
  const confirmFn = useServerFn(confirmFlexResult);
  const disputeFn = useServerFn(disputeFlexResult);
  const me = useUserId();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<"confirm" | "dispute" | null>(null);
  const iAmReceiver = result.status === "pending_confirm" && result.reported_by !== me && mySide;
  const sets: SetScore[] = Array.isArray(result.sets) ? result.sets : [];

  const status = result.status as string;
  const statusLabel: Record<string, { label: string; tone: string }> = {
    pending_confirm: {
      label: "Awaiting confirm",
      tone: "border-amber-400/40 text-amber-200 bg-amber-500/10",
    },
    confirmed: {
      label: "Confirmed",
      tone: "border-emerald-glow/40 text-emerald-glow bg-emerald-glow/10",
    },
    auto_confirmed: {
      label: "Auto-confirmed",
      tone: "border-emerald-glow/40 text-emerald-glow bg-emerald-glow/10",
    },
    disputed: {
      label: "Disputed — organizer",
      tone: "border-red-400/40 text-red-300 bg-red-500/10",
    },
    organizer_resolved: {
      label: "Organizer resolved",
      tone: "border-emerald-glow/40 text-emerald-glow bg-emerald-glow/10",
    },
  };
  const meta = statusLabel[status] ?? {
    label: status,
    tone: "border-border text-muted-foreground",
  };

  return (
    <SectionCard title="Result">
      <div className="flex items-center justify-between">
        <span
          className={`text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full border ${meta.tone}`}
        >
          {meta.label}
        </span>
        <span className="text-[11px] text-muted-foreground">
          Winner: side {String(result.winner_side ?? "").toUpperCase()}
        </span>
      </div>
      <div className="mt-3 grid grid-cols-[auto_1fr] gap-y-1 gap-x-3 text-sm">
        {sets.map((s, i) => (
          <RowSet key={i} label={s.superTb ? "Super TB" : `Set ${i + 1}`} score={formatSet(s)} />
        ))}
      </div>

      {iAmReceiver && (
        <div className="mt-4 space-y-2 border-t border-border/60 pt-3">
          <div className="text-[11px] text-muted-foreground">
            Your opponent reported this score. Confirm if correct, or dispute and add a note for the
            organizer.
          </div>
          <textarea
            placeholder="Optional dispute note (only used if you dispute)"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs"
            rows={2}
          />
          <div className="grid grid-cols-2 gap-2">
            <button
              disabled={!!busy}
              onClick={async () => {
                setBusy("confirm");
                try {
                  await confirmFn({ data: { match_id: matchId } });
                  toast.success("Confirmed");
                  onDone();
                } catch (e: any) {
                  toast.error(e?.message ?? "Failed");
                } finally {
                  setBusy(null);
                }
              }}
              className="rounded-full bg-primary text-primary-foreground py-2 text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
            >
              {busy === "confirm" ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="size-3.5" />
              )}{" "}
              Confirm
            </button>
            <button
              disabled={!!busy || note.trim().length < 2}
              onClick={async () => {
                setBusy("dispute");
                try {
                  await disputeFn({ data: { match_id: matchId, note: note.trim() } });
                  toast.success("Dispute filed");
                  onDone();
                } catch (e: any) {
                  toast.error(e?.message ?? "Failed");
                } finally {
                  setBusy(null);
                }
              }}
              className="rounded-full border border-red-400/40 text-red-300 py-2 text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
            >
              {busy === "dispute" ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <AlertTriangle className="size-3.5" />
              )}{" "}
              Dispute
            </button>
          </div>
        </div>
      )}

      {status === "disputed" && result.dispute_note && (
        <div className="mt-4 rounded-xl border border-red-400/30 bg-red-500/[0.06] p-3 text-[11px] text-red-200/90">
          <div className="font-semibold uppercase tracking-wider text-[9px] mb-1">Dispute note</div>
          {result.dispute_note}
        </div>
      )}
    </SectionCard>
  );
}

function RowSet({ label, score }: { label: string; score: string }) {
  return (
    <>
      <span className="text-[11px] text-muted-foreground self-center">{label}</span>
      <span className="tabular-nums font-semibold">{score}</span>
    </>
  );
}

/**
 * Spec 015 T070 / FR-G07 — rotating-code trust gate (v2 ceremony).
 *
 * The issuer (side B) reads a 6-char code that rotates every 15 s; the code
 * is display-only — the HMAC secret never reaches the client. Position is
 * reported once, best effort: absent/stale issuer geo degrades the
 * opponent's scan to review, never to accept.
 */
function RotatingCodeGate({
  matchId,
  aScannedAt,
  bScannedAt,
  aName,
  bName,
}: {
  matchId: string;
  aScannedAt: string | null;
  bScannedAt: string | null;
  aName: string;
  bName: string;
}) {
  const codeFn = useServerFn(getFlexScanCode);
  const geoFn = useServerFn(reportFlexScanGeo);
  const [code, setCode] = useState<string | null>(null);
  const [endsAt, setEndsAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const bothScanned = !!(aScannedAt && bScannedAt);
  useEffect(() => {
    let live = true;
    const load = async () => {
      try {
        const r = (await codeFn({ data: { match_id: matchId } })) as any;
        if (!live) return;
        setCode(r.code);
        setEndsAt(new Date(r.step_ends_at).getTime());
      } catch {
        if (live) setCode(null);
      }
    };
    void load();
    const id = setInterval(load, 15_000);
    return () => {
      live = false;
      clearInterval(id);
    };
  }, [matchId, codeFn]);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    if (!("geolocation" in navigator)) return;
    // Phase C (C7): record_flex_scan only trusts the issuer's point for 10
    // minutes. Reporting it once on mount sent every scan to "review" when the
    // code had been on screen longer than that. Re-report every 2 minutes while
    // the code is visible (cheap: one small RPC, no map, no tracking history —
    // the server keeps only the latest point and purges it after 24 h).
    let live = true;
    const report = () =>
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          if (!live) return;
          void geoFn({
            data: { match_id: matchId, lat: pos.coords.latitude, lng: pos.coords.longitude },
          }).catch(() => {});
        },
        () => {},
        { timeout: 8000, maximumAge: 60_000 },
      );
    report();
    const id = setInterval(report, 120_000);
    return () => {
      live = false;
      clearInterval(id);
    };
  }, [matchId, geoFn]);
  const secsLeft = endsAt != null ? Math.max(0, Math.round((endsAt - now) / 1000)) : null;
  return (
    <section
      aria-labelledby="qr-trust-gate-title"
      className="mx-4 mt-5 overflow-hidden rounded-3xl border border-emerald-core/40 bg-gradient-to-br from-emerald-core/15 via-card/60 to-card/40 p-5 shadow-[0_12px_40px_-12px_oklch(0.45_0.16_160_/_0.45)]"
    >
      <div className="mb-4 flex items-center gap-2">
        <div className="grid h-9 w-9 place-items-center rounded-2xl border border-emerald-core/40 bg-emerald-core/15 motion-safe:animate-pulse motion-reduce:animate-none">
          <ShieldCheck className="h-5 w-5 text-emerald-glow" aria-hidden="true" />
        </div>
        <div className="flex-1">
          <p id="qr-trust-gate-title" className="font-display text-sm font-bold text-pearl">
            QR Trust Gate
          </p>
          <p className="text-[11px] text-mist">
            Both players must verify to unlock score reporting
            {secsLeft != null && !bothScanned ? ` · new code in ~${secsLeft}s` : ""}
          </p>
        </div>
        {bothScanned && (
          <span className="rounded-full border border-emerald-core/50 bg-emerald-core/20 px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-emerald-glow">
            Unlocked
          </span>
        )}
      </div>
      <div className="mb-4 grid grid-cols-2 gap-2">
        <div
          className={`flex items-center justify-center gap-1.5 rounded-xl border py-2 text-[11px] font-semibold transition-colors ${aScannedAt ? "border-emerald-core/50 bg-emerald-core/15 text-emerald-glow" : "border-border/60 bg-card/40 text-mist motion-safe:animate-pulse motion-reduce:animate-none"}`}
        >
          {aScannedAt ? (
            <CheckCircle2 className="h-3.5 w-3.5" />
          ) : (
            <div className="h-2 w-2 rounded-full border border-mist/40" />
          )}
          <span className="truncate max-w-[8rem]">{aName}</span>
        </div>
        <div
          className={`flex items-center justify-center gap-1.5 rounded-xl border py-2 text-[11px] font-semibold transition-colors ${bScannedAt ? "border-emerald-core/50 bg-emerald-core/15 text-emerald-glow" : "border-border/60 bg-card/40 text-mist motion-safe:animate-pulse motion-reduce:animate-none"}`}
        >
          {bScannedAt ? (
            <CheckCircle2 className="h-3.5 w-3.5" />
          ) : (
            <div className="h-2 w-2 rounded-full border border-mist/40" />
          )}
          <span className="truncate max-w-[8rem]">{bName}</span>
        </div>
      </div>
      <div className="flex flex-col items-center gap-3">
        <div
          className="relative rounded-2xl bg-white px-6 py-4 shadow-depth-2"
          aria-live="polite"
        >
          <p
            className="font-mono text-4xl font-black tracking-[0.3em] text-onyx"
            data-testid="flex-scan-code"
          >
            {bothScanned ? "✓✓" : (code ?? "······")}
          </p>
          {bothScanned && (
            <div className="absolute inset-0 grid place-items-center rounded-2xl bg-emerald-core/85 text-onyx">
              <div className="text-center">
                <CheckCircle2 className="mx-auto h-10 w-10" />
                <p className="mt-1 font-display text-xs font-black uppercase tracking-wider">
                  Verified
                </p>
              </div>
            </div>
          )}
        </div>
        {/* STD-02: no self-verify path. The issuer cannot verify its own code
            (record_flex_scan rejects issuer_cannot_self_scan); only the
            opposing side's in-person code entry verifies the match. */}
        <p className="text-center text-[11px] text-mist leading-relaxed">
          Show this code to your opponent in person. They enter it on the verify screen —
          closeness confirms both sides and unlocks the score.
        </p>
        <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-emerald-glow/70">
          No code · No score · No exceptions
        </p>
      </div>
    </section>
  );
}
