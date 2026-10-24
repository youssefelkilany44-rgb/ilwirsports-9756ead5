/**
 * Step 19 — Organizer console: Seasons, Registrations, Fixtures.
 * Approve teams, create seasons, generate fixtures, enter results.
 * Captain-side auto-confirmed elites surface a FEATURED chip.
 */
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { SignInToContinue } from "@/components/auth/SignInToContinue";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Loader2,
  Trophy,
  Crown,
  Check,
  Plus,
  Calendar,
  CalendarPlus,
  ExternalLink,
  AlertTriangle,
  Gavel,
  Eye,
  EyeOff,
} from "lucide-react";
import { BackButton } from "@/components/navigation/BackButton";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { readSeasonPlayoffTopN, PLAYOFF_TOP_N_MIN, PLAYOFF_TOP_N_MAX } from "@/lib/leagues/playoff-size";
import { setSeasonPlayoffSize as setSeasonPlayoffSizeFn } from "@/lib/leagues/season-playoff-size.functions";
import {
  createSeason,
  listRegistrations,
  approveRegistration,
  rejectRegistration,
  generateFixtures,
  enterResult,
  scheduleFixtureAsSession,
  closeLeagueSeason,
  publishLeague,
} from "@/lib/leagues.functions";
import { organizerResolveDispute } from "@/lib/flex-leagues.functions";
// 022 / LG / T034 — FR-044: the organizer's resolution for a disputed TEAM sheet.
// The flex console already had its own dispute tab; team-league sheets had no
// path at all.
import { reopenMatchSheet } from "@/lib/league-sheet-confirm.functions";
import {
  getSeasonCloseReadiness,
  executeSeasonCloseWithReadiness,
} from "@/lib/season-close-readiness.functions";
import { useUserId } from "@/hooks/use-user-id";
import { useI18n } from "@/lib/i18n";
import { ReviewStatusBanner } from "@/components/organizer/ReviewStatusBanner";
import { EarningsTab } from "@/components/organizer/EarningsTab";
import { ScoreSheet } from "@/components/leagues/ScoreSheet";
import { PostponeRequest } from "@/components/leagues/PostponeRequest";

export const Route = createFileRoute("/leagues/$leagueId/console")({
  head: () => ({ meta: [{ title: "League Console — ILWIR" }] }),
  validateSearch: (s: Record<string, unknown>) => ({
    tab:
      s.tab === "disputes" || s.tab === "fixtures" || s.tab === "registrations" ? s.tab : undefined,
  }),
  component: Console,
});

function Console() {
  const { leagueId } = Route.useParams();
  const uid = useUserId();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const { data: league } = useQuery({
    queryKey: ["league-console", leagueId],
    queryFn: async () => {
      const { data } = await supabase
        .from("leagues")
        .select(
          "id, name, sport, status, organizer_id, organizer_user_id, review_status, review_note, league_seasons(id, name, status, entry_fee_cents, max_teams)",
        )
        .eq("id", leagueId)
        .single();
      return data;
    },
  });

  const search = Route.useSearch();
  const [seasonId, setSeasonId] = useState<string | null>(null);
  const [tab, setTab] = useState<"registrations" | "fixtures" | "disputes" | "earnings">(
    (search.tab as any) ?? "registrations",
  );

  // New season inline form
  const [newName, setNewName] = useState("");
  const [newFee, setNewFee] = useState(0);
  const [newMax, setNewMax] = useState(8);
  const [busy, setBusy] = useState(false);
  const createSeasonFn = useServerFn(createSeason);
  const closeSeasonFn = useServerFn(closeLeagueSeason);
  const publishFn = useServerFn(publishLeague);
  const readinessFn = useServerFn(getSeasonCloseReadiness);
  // C3-E slice 1 — the organizer sets their own season's playoff size. The server decides
  // whether this actor may act; this form only collects the two values it needs.
  const savePlayoffSize = useServerFn(setSeasonPlayoffSizeFn);
  const [playoffDraft, setPlayoffDraft] = useState<string>("");
  const [playoffReason, setPlayoffReason] = useState<string>("");
  const [playoffSaving, setPlayoffSaving] = useState(false);
  const [playoffError, setPlayoffError] = useState<string | null>(null);
  const [playoffEditing, setPlayoffEditing] = useState(false);

  const isOrganizer = !!uid && !!league && (league.organizer_id === uid || (league as any).organizer_user_id === uid);
  const seasons = (league?.league_seasons ?? []) as Array<{
    id: string;
    name: string;
    status: string;
    entry_fee_cents: number;
    max_teams: number;
  }>;
  const activeSeason = seasons.find((s) => s.id === seasonId) ?? seasons[0];

  const { data: readiness } = useQuery({
    queryKey: ["season-close-readiness", activeSeason?.id],
    queryFn: () => (activeSeason ? readinessFn({ data: { season_id: activeSeason.id } }) : null),
    enabled: isOrganizer && !!activeSeason?.id && activeSeason?.status === "active",
  });

  // The playoff size is the season's qualifier rule. The console shows it; it never sets it.
  const {
    data: playoffTopN,
    isError: playoffSizeFailed,
  } = useQuery({
    queryKey: ["season-playoff-size", activeSeason?.id],
    queryFn: () => readSeasonPlayoffTopN(supabase, activeSeason!.id),
    enabled: isOrganizer && !!activeSeason?.id,
  });

  if (!uid) return <SignInToContinue message="Sign in to open the league console." />;
  if (!league) return <div className="min-h-screen grid place-items-center"><Loader2 className="size-5 animate-spin" /></div>;
  if (!isOrganizer) return <div className="p-8 text-center text-muted-foreground">Organizers only.</div>;

  async function savePlayoffSizeNow() {
    if (!activeSeason) return;
    const size = Number(playoffDraft);
    setPlayoffError(null);
    // Validate here as well as on the server: a disabled-looking button that silently does
    // nothing is worse than a sentence that says what is wrong.
    if (!Number.isInteger(size) || size < PLAYOFF_TOP_N_MIN || size > PLAYOFF_TOP_N_MAX) {
      setPlayoffError(`Enter a whole number between ${PLAYOFF_TOP_N_MIN} and ${PLAYOFF_TOP_N_MAX}.`);
      return;
    }
    if (playoffReason.trim().length < 8) {
      setPlayoffError("Give a reason of at least 8 characters — it is kept in the audit log.");
      return;
    }
    setPlayoffSaving(true);
    try {
      const res = await savePlayoffSize({
        data: { seasonId: activeSeason.id, topN: size, reason: playoffReason.trim() },
      });
      if (!res.ok) {
        setPlayoffError(res.message);
        return;
      }
      qc.invalidateQueries({ queryKey: ["season-playoff-size", activeSeason.id] });
      setPlayoffEditing(false);
      setPlayoffReason("");
      // A saved size whose audit row failed is reported, never hidden.
      toast.success(
        res.auditFailed
          ? `Playoff size saved as top ${res.topN}. The audit row failed — reference ${res.traceId.slice(0, 8)}.`
          : `Playoff size saved as top ${res.topN}.`,
      );
    } catch (e) {
      setPlayoffError("That could not be saved. Please try again.");
      console.error("[league-console] playoff size save failed", e);
    } finally {
      setPlayoffSaving(false);
    }
  }

  async function closeSeason() {
    if (!activeSeason) return;
    setBusy(true);
    try {
      const { result: res } = await executeSeasonCloseWithReadiness({
        seasonId: activeSeason.id,
        seasonName: activeSeason.name,
        readiness,
        closeFn: closeSeasonFn,
      });
      qc.invalidateQueries({ queryKey: ["league-console", leagueId] });
      toast.success(
        res?.alreadyClosed
          ? "This season already has a playoff — opening it."
          : res?.seeded
            ? `Season closed · ${res.seeded} teams seeded`
            : "Season closed",
      );
      if (res?.tournamentId) {
        navigate({ to: "/tournaments/$tournamentId", params: { tournamentId: res.tournamentId } });
      }
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function togglePublish(publish: boolean) {
    if (!publish && !window.confirm(`Take "${league?.name ?? "this league"}" back to draft? Nobody but you will be able to see it.`))
      return;
    setBusy(true);
    try {
      await publishFn({ data: { league_id: leagueId, publish } });
      qc.invalidateQueries({ queryKey: ["league-console", leagueId] });
      toast.success(publish ? "League published — it's live in Compete now" : "Back to draft");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function addSeason() {
    if (newName.trim().length < 2) return toast.error("Season name required");
    setBusy(true);
    try {
      await createSeasonFn({
        data: {
          league_id: leagueId,
          name: newName.trim(),
          entry_fee_cents: Math.round(newFee * 100),
          max_teams: newMax,
          status: "open",
        },
      });
      setNewName("");
      setNewFee(0);
      setNewMax(8);
      qc.invalidateQueries({ queryKey: ["league-console", leagueId] });
      toast.success("Season created");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-dvh pb-[calc(var(--bottom-nav-h)+1.25rem)]">
      <div className="px-4 pt-6 flex items-center gap-3">
        <BackButton fallbackTo="/compete" />
        <div className="flex-1">
          <p className="text-[10px] uppercase tracking-[0.3em] text-emerald-glow">
            Organizer console
          </p>
          <h1 className="text-xl font-semibold inline-flex items-center gap-2">
            <Trophy className="size-5 text-primary" /> {league.name}
          </h1>
        </div>
      </div>

      <div className="px-4 mt-4">
        <ReviewStatusBanner
          competitionType="league"
          competitionId={leagueId}
          reviewStatus={(league as any).review_status}
          reviewNote={(league as any).review_note}
          invalidateKey={["league-console", leagueId]}
        />
      </div>

      {/* Draft leagues are hidden from everyone but their organizer, and there
          was no control anywhere that said so. */}
      <div className="px-4 mt-4">
        {(league as any).status === "draft" ? (
          <div className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4">
            <div className="flex items-start gap-3">
              <EyeOff className="size-4 text-amber-400 mt-0.5 shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-amber-200">This league is a draft</p>
                <p className="text-xs text-muted-foreground mt-1">
                  Nobody but you can see it yet. Publish it to put it in Compete, open registration,
                  and tell your club.
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={busy || (league as any).review_status !== "approved"}
              onClick={() => togglePublish(true)}
              className="mt-3 w-full rounded-xl bg-primary text-primary-foreground text-sm font-medium py-2.5 disabled:opacity-50"
            >
              {(league as any).review_status !== "approved"
                ? "Waiting on ILWIR review"
                : "Publish league"}
            </button>
          </div>
        ) : (league as any).status === "open" ? (
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-border/60 bg-card/40 px-4 py-3">
            <div className="flex items-center gap-2 min-w-0">
              <Eye className="size-4 text-emerald-glow shrink-0" />
              <p className="text-xs text-muted-foreground truncate">
                Published — visible in Compete
              </p>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => togglePublish(false)}
              className="text-xs text-muted-foreground underline underline-offset-4 disabled:opacity-50 shrink-0"
            >
              Unpublish
            </button>
          </div>
        ) : null}
      </div>

      {/* Seasons */}
      <div className="px-4 mt-6">
        <div className="text-xs uppercase tracking-wider text-muted-foreground mb-2">Seasons</div>
        <div className="flex flex-wrap gap-2">
          {seasons.map((s) => (
            <button
              key={s.id}
              onClick={() => setSeasonId(s.id)}
              className={`rounded-full px-3 py-1.5 text-xs border ${activeSeason?.id === s.id ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground"}`}
            >
              {s.name}
            </button>
          ))}
        </div>

        <div className="mt-4 rounded-2xl border border-border bg-card/40 p-4 space-y-2">
          <div className="text-xs uppercase tracking-wider text-muted-foreground inline-flex items-center gap-1.5">
            <Plus className="size-3.5" /> New season
          </div>
          <div className="grid grid-cols-3 gap-2">
            <input
              className="col-span-3 rounded-xl bg-background border border-border px-3 py-2 text-sm"
              placeholder="Name (e.g. Season 1)"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
            />
            <label className="text-xs text-muted-foreground col-span-1">
              Entry (RM)
              <input
                type="number"
                min={0}
                className="mt-1 w-full rounded-xl bg-background border border-border px-3 py-2 text-sm"
                value={newFee}
                onChange={(e) => setNewFee(Number(e.target.value))}
              />
            </label>
            <label className="text-xs text-muted-foreground col-span-1">
              Max teams
              <input
                type="number"
                min={2}
                max={64}
                className="mt-1 w-full rounded-xl bg-background border border-border px-3 py-2 text-sm"
                value={newMax}
                onChange={(e) => setNewMax(Number(e.target.value))}
              />
            </label>
            <button
              onClick={addSeason}
              disabled={busy}
              className="col-span-1 rounded-xl bg-primary text-primary-foreground text-sm font-semibold disabled:opacity-50 inline-flex items-center justify-center gap-1"
            >
              {busy && <Loader2 className="size-4 animate-spin" />} Create
            </button>
          </div>
        </div>
      </div>

      {activeSeason && activeSeason.status !== "completed" && (
        <div className="px-4 mt-4">
          <div className="rounded-2xl border border-gold/30 bg-gold/[0.06] p-4">
            <div className="text-xs uppercase tracking-wider text-gold inline-flex items-center gap-1.5">
              <Trophy className="size-3.5" /> End of season
            </div>
            <p className="mt-1.5 text-[11.5px] leading-relaxed text-muted-foreground">
              Closes the season and seeds its playoff from the standings, ordered by points, then goal
              difference. Only confirmed teams are seeded.
            </p>
            <p className="mt-2 text-[11.5px] text-muted-foreground" aria-live="polite">
              {playoffSizeFailed
                ? "Playoff size could not be read. The close still uses the season's qualifier rule."
                : playoffTopN === undefined
                  ? "Reading the playoff size…"
                  : `Playoff size: top ${playoffTopN}, set by the season's qualifier rule.`}
            </p>
            {/* C3-E slice 1 — the organizer owns this season's playoff size. Hidden on a closed
                season, because its playoff already exists and the server refuses the change;
                showing a control that always refuses is worse than not showing it. */}
            {activeSeason && activeSeason.status !== "completed" && (
              <div className="mt-3">
                {!playoffEditing ? (
                  <button
                    type="button"
                    onClick={() => {
                      setPlayoffEditing(true);
                      setPlayoffDraft(playoffTopN === undefined ? "" : String(playoffTopN));
                      setPlayoffError(null);
                    }}
                    className="min-h-11 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-bold uppercase tracking-[0.18em] text-foreground/80 hover:bg-white/10"
                  >
                    Change playoff size
                  </button>
                ) : (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void savePlayoffSizeNow();
                    }}
                    className="space-y-2 rounded-xl border border-white/10 bg-black/20 p-3"
                  >
                    <label className="block">
                      <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-muted-foreground">
                        Teams in the playoff ({PLAYOFF_TOP_N_MIN}–{PLAYOFF_TOP_N_MAX})
                      </span>
                      <input
                        type="number"
                        inputMode="numeric"
                        min={PLAYOFF_TOP_N_MIN}
                        max={PLAYOFF_TOP_N_MAX}
                        value={playoffDraft}
                        onChange={(e) => setPlayoffDraft(e.target.value)}
                        aria-label="Teams in the playoff"
                        className="mt-1 min-h-11 w-full rounded-lg border border-white/15 bg-black/30 px-3 text-sm text-foreground"
                      />
                    </label>
                    <label className="block">
                      <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-muted-foreground">
                        Reason (kept in the audit log, 8 characters or more)
                      </span>
                      <input
                        type="text"
                        value={playoffReason}
                        onChange={(e) => setPlayoffReason(e.target.value)}
                        maxLength={500}
                        aria-label="Reason for the change"
                        className="mt-1 min-h-11 w-full rounded-lg border border-white/15 bg-black/30 px-3 text-sm text-foreground"
                      />
                    </label>
                    {playoffError && (
                      <p role="alert" className="text-xs leading-relaxed text-rose-300">
                        {playoffError}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="submit"
                        disabled={playoffSaving}
                        className="min-h-11 rounded-xl border border-emerald-300/40 bg-emerald-300/15 px-3 py-2 text-xs font-bold uppercase tracking-[0.18em] text-emerald-200 disabled:opacity-50 inline-flex items-center gap-1.5"
                      >
                        {playoffSaving && <Loader2 className="size-3.5 animate-spin" />}
                        {playoffSaving ? "Saving…" : "Save size"}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPlayoffEditing(false);
                          setPlayoffError(null);
                        }}
                        className="min-h-11 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-bold uppercase tracking-[0.18em] text-foreground/70"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}
            <div className="mt-3 flex items-center gap-2">
              <button
                onClick={closeSeason}
                disabled={busy}
                className="min-h-11 rounded-xl border border-gold/40 bg-gold/15 px-3 py-2 text-xs font-bold uppercase tracking-[0.18em] text-gold disabled:opacity-50 inline-flex items-center gap-1.5"
              >
                {busy && <Loader2 className="size-3.5 animate-spin" />} Close season → playoffs
              </button>
            </div>
          </div>
        </div>
      )}

      {activeSeason && (
        <>
          <div className="px-4 mt-6 flex gap-2 flex-wrap">
            <button
              onClick={() => setTab("registrations")}
              className={`rounded-full px-3 py-1.5 text-xs border ${tab === "registrations" ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground"}`}
            >
              Registrations
            </button>
            <button
              onClick={() => setTab("fixtures")}
              className={`rounded-full px-3 py-1.5 text-xs border ${tab === "fixtures" ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground"}`}
            >
              Fixtures
            </button>
            <button
              onClick={() => setTab("disputes")}
              className={`rounded-full px-3 py-1.5 text-xs border inline-flex items-center gap-1 ${tab === "disputes" ? "border-red-400/60 bg-red-500/10 text-red-300" : "border-border text-muted-foreground"}`}
            >
              <AlertTriangle className="size-3" /> Disputes
            </button>
            <button
              onClick={() => setTab("earnings")}
              className={`rounded-full px-3 py-1.5 text-xs border ${tab === "earnings" ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground"}`}
            >
              Earnings
            </button>
          </div>

          {tab === "registrations" && <RegistrationsTab seasonId={activeSeason.id} leagueId={leagueId} />}
          {tab === "fixtures" && <FixturesTab seasonId={activeSeason.id} />}
          {tab === "disputes" && <DisputesTab seasonId={activeSeason.id} />}
          {tab === "earnings" && <EarningsTab />}
        </>
      )}
    </div>
  );
}

function RegistrationsTab({ seasonId, leagueId }: { seasonId: string; leagueId: string }) {
  const qc = useQueryClient();
  const listFn = useServerFn(listRegistrations);
  const approveFn = useServerFn(approveRegistration);
  const rejectFn = useServerFn(rejectRegistration);

  const { data, isLoading } = useQuery({
    queryKey: ["league-regs", seasonId],
    queryFn: () => listFn({ data: { season_id: seasonId } }),
  });

  async function approve(teamId: string) {
    try {
      await approveFn({ data: { team_id: teamId } });
      toast.success("Team confirmed");
      qc.invalidateQueries({ queryKey: ["league-regs", seasonId] });
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  async function reject(teamId: string, teamName: string) {
    const reason = window.prompt(`Why is ${teamName} not being accepted?`);
    if (!reason?.trim()) return;
    try {
      await rejectFn({ data: { team_id: teamId, reason: reason.trim() } });
      toast.success("Registration declined");
      qc.invalidateQueries({ queryKey: ["league-regs", seasonId] });
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  if (isLoading) return <div className="px-4 mt-4 text-sm text-muted-foreground">Loading…</div>;
  if (!data?.length)
    return <div className="px-4 mt-4 text-sm text-muted-foreground">No registrations yet.</div>;

  return (
    <div className="px-4 mt-4 space-y-2">
      {data.map((t: any) => (
        <div
          key={t.id}
          className="rounded-2xl border border-border bg-card/60 p-3 flex items-center justify-between gap-3"
        >
          <div className="min-w-0">
            <div className="font-medium truncate flex items-center gap-2">
              {t.name}
              {t.discount_source_tier === "elite" && (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-500/10 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-amber-200">
                  <Crown className="size-3" /> Featured
                </span>
              )}
            </div>
            <div className="text-xs text-muted-foreground">
              {t.status} · RM {(t.amount_cents / 100).toFixed(2)}
              {t.discount_pct ? ` · -${t.discount_pct}%` : ""}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {/* Team HQ: the roster and the matchday team sheet for this team. */}
            <Link
              to="/leagues/$leagueId/team/$teamId"
              params={{ leagueId, teamId: t.id }}
              className="rounded-full border border-border px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-muted-foreground"
            >
              Squad
            </Link>
            {t.status === "pending_payment" && (
              <>
                <button
                  onClick={() => reject(t.id, t.name)}
                  className="min-h-11 rounded-full border border-destructive/40 px-3 py-2 text-xs font-semibold text-destructive"
                >
                  Decline
                </button>
                {t.amount_cents > 0 ? (
                  <span className="text-xs text-muted-foreground">Awaiting verified payment</span>
                ) : (
                  <button
                    onClick={() => approve(t.id)}
                    className="min-h-11 rounded-full bg-primary text-primary-foreground px-3 py-2 text-xs font-semibold inline-flex items-center gap-1"
                  >
                    <Check className="size-3.5" /> Approve
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

function FixturesTab({ seasonId }: { seasonId: string }) {
  const qc = useQueryClient();
  const generateFn = useServerFn(generateFixtures);
  const enterFn = useServerFn(enterResult);
  const scheduleFn = useServerFn(scheduleFixtureAsSession);
  // 022 / LG / T034 — the one reopenMatchSheet, mounted for the organizer.
  const reopenFn = useServerFn(reopenMatchSheet);
  const [sheetFor, setSheetFor] = useState<string | null>(null);

  const { data: fixtures, isLoading } = useQuery({
    queryKey: ["league-fixtures", seasonId],
    queryFn: async () => {
      const { data } = await supabase
        .from("league_fixtures")
        .select(
          "id, round, status, home_score, away_score, session_id, scheduled_at, home_team_id, away_team_id, sheet_status, sheet_submitted_at, postpone_requested_at, postpone_reason, postpone_decision, home:home_team_id(name), away:away_team_id(name)",
        )
        .eq("season_id", seasonId)
        .order("round", { ascending: true });
      return data ?? [];
    },
  });

  const playedCount = (fixtures ?? []).filter((f: any) => f.status === "played").length;

  async function generate() {
    // Generating replaces the whole schedule. When results exist that erases
    // them and resets the table, so it is never a single tap.
    if (playedCount > 0) {
      const ok = window.confirm(
        `${playedCount} result${playedCount === 1 ? "" : "s"} already recorded. ` +
          "Regenerating erases them and resets the standings. This cannot be undone. Continue?",
      );
      if (!ok) return;
    }
    try {
      const r = await generateFn({
        data: { season_id: seasonId, replace_played: playedCount > 0 },
      });
      toast.success(`Generated ${r.count} fixtures`);
      qc.invalidateQueries({ queryKey: ["league-fixtures", seasonId] });
      qc.invalidateQueries({ queryKey: ["league-standings", seasonId] });
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  async function recordResult(fixtureId: string) {
    const hs = Number(prompt("Home score?") ?? "");
    const as = Number(prompt("Away score?") ?? "");
    if (!Number.isFinite(hs) || !Number.isFinite(as)) return;
    try {
      await enterFn({ data: { fixture_id: fixtureId, home_score: hs, away_score: as } });
      toast.success("Result recorded");
      qc.invalidateQueries({ queryKey: ["league-fixtures", seasonId] });
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  // 022 / LG / T034 — FR-044. A captain objected to this sheet. The organizer's
  // resolution is to reopen it: both signatures are cleared, the score becomes
  // editable again, and the flip is written to admin_audit_log by the server fn.
  async function reopenSheet(fixtureId: string) {
    const ok = window.confirm(
      "Reopen this disputed sheet? Both captains' signatures are cleared and the score becomes editable again.",
    );
    if (!ok) return;
    try {
      await reopenFn({ data: { fixture_id: fixtureId } });
      toast.success("Sheet reopened — enter the corrected score, then re-sign");
      qc.invalidateQueries({ queryKey: ["league-fixtures", seasonId] });
      qc.invalidateQueries({ queryKey: ["league-standings", seasonId] });
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  async function schedule(fixtureId: string) {
    const when = prompt(
      "Start (YYYY-MM-DDTHH:MM, local)",
      new Date(Date.now() + 86400000).toISOString().slice(0, 16),
    );
    if (!when) return;
    try {
      const iso = new Date(when).toISOString();
      await scheduleFn({ data: { fixture_id: fixtureId, starts_at: iso, duration_min: 60 } });
      toast.success("Fixture scheduled as session");
      qc.invalidateQueries({ queryKey: ["league-fixtures", seasonId] });
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  return (
    <div className="px-4 mt-4 space-y-3">
      <button
        onClick={generate}
        className={`w-full rounded-xl border py-2.5 text-sm font-semibold inline-flex items-center justify-center gap-2 ${
          playedCount > 0
            ? "border-destructive/40 bg-destructive/10 text-destructive"
            : "border-primary/40 bg-primary/10 text-primary"
        }`}
      >
        <Calendar className="size-4" />
        {playedCount > 0
          ? `Regenerate — erases ${playedCount} result${playedCount === 1 ? "" : "s"}`
          : "Generate fixtures (double round-robin)"}
      </button>
      {isLoading && <div className="text-sm text-muted-foreground">Loading…</div>}
      {!isLoading && !fixtures?.length && (
        <div className="rounded-2xl border border-border bg-card/40 p-6 text-center text-sm text-muted-foreground">
          No fixtures yet. Approve at least 2 teams then generate.
        </div>
      )}
      {fixtures?.map((f: any) => (
        <div key={f.id} className="rounded-2xl border border-border bg-card/60 p-3">
        <div className="flex items-center justify-between gap-3">
          <div className="text-sm min-w-0">
            <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
              Round {f.round}
            </div>
            <div className="font-medium truncate">
              {f.home?.name ?? "TBD"} <span className="text-muted-foreground">vs</span>{" "}
              {f.away?.name ?? "TBD"}
            </div>
            {f.status === "played" && (
              <div className="text-xs text-emerald-glow tabular-nums">
                {f.home_score} — {f.away_score}
              </div>
            )}
            {f.session_id && (
              <Link
                to="/sessions/$sessionId"
                params={{ sessionId: f.session_id }}
                className="mt-1 inline-flex items-center gap-1 text-[11px] text-primary"
              >
                <ExternalLink className="size-3" /> View session
              </Link>
            )}
          </div>
          <div className="flex flex-col gap-1.5 items-end">
            {f.session_id ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-glow/40 bg-emerald-500/10 px-2 py-0.5 text-[10px] uppercase tracking-wider text-emerald-glow">
                <Check className="size-3" /> Scheduled
              </span>
            ) : (
              <button
                onClick={() => schedule(f.id)}
                className="rounded-full bg-card text-pearl border border-border px-3 py-1.5 text-[11px] font-semibold inline-flex items-center gap-1"
              >
                <CalendarPlus className="size-3" /> Schedule as session
              </button>
            )}
            {f.status !== "played" && (
              <button
                onClick={() => recordResult(f.id)}
                className="rounded-full bg-primary/10 text-primary border border-primary/40 px-3 py-1.5 text-[11px] font-semibold"
              >
                Enter result
              </button>
            )}
            {/* 022 / LG / T034 — FR-044. A captain objected to this sheet. The
                organizer sees WHY (a captain disputed it, not just "no result"),
                and gets the one action that resolves it. */}
            {f.sheet_status === "disputed" && (
              <>
                <span className="inline-flex items-center gap-1 rounded-full border border-destructive/50 bg-destructive/10 px-2 py-0.5 text-[10px] uppercase tracking-wider text-destructive">
                  <AlertTriangle className="size-3" /> Sheet disputed
                </span>
                <button
                  onClick={() => reopenSheet(f.id)}
                  className="rounded-full border border-destructive/50 bg-destructive/10 px-3 py-1.5 text-[11px] font-semibold text-destructive"
                >
                  Reopen sheet
                </button>
              </>
            )}
            {/* A fixture carried two integers and nothing else. The sheet is
                where the scorers, assists and cards finally live. */}
            <button
              onClick={() => setSheetFor((cur) => (cur === f.id ? null : f.id))}
              className="rounded-full border border-border px-3 py-1.5 text-[11px] font-semibold text-muted-foreground"
            >
              {sheetFor === f.id ? "Hide sheet" : "Score sheet"}
            </button>
          </div>
        </div>
        {(f.postpone_requested_at || f.status === "postponed" || f.status === "void") && (
          <div className="mt-3">
            <PostponeRequest
              fixtureId={f.id}
              fixtureStatus={f.status}
              requestedAt={f.postpone_requested_at}
              reason={f.postpone_reason}
              decision={f.postpone_decision}
              canRequest={false}
              canDecide
            />
          </div>
        )}
        {sheetFor === f.id && (
          <div className="mt-3 border-t border-border/60 pt-3">
            <ScoreSheet
              fixtureId={f.id}
              homeTeamId={f.home_team_id}
              awayTeamId={f.away_team_id}
              homeName={f.home?.name ?? "Home"}
              awayName={f.away?.name ?? "Away"}
            />
          </div>
        )}
        </div>
      ))}
    </div>
  );
}

function DisputesTab({ seasonId }: { seasonId: string }) {
  const qc = useQueryClient();
  const { t } = useI18n();
  const resolveFn = useServerFn(organizerResolveDispute);
  const [busyId, setBusyId] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["flex-disputes", seasonId],
    queryFn: async () => {
      const { data: matches } = await supabase
        .from("flex_matches")
        .select(
          "id, status, side_a_player_id, side_b_player_id, partner_a_id, partner_b_id, scheduled_at",
        )
        .eq("season_id", seasonId)
        .eq("status", "disputed")
        .order("scheduled_at", { ascending: false, nullsFirst: false });
      const ids = (matches ?? []).map((m: any) => m.id);
      if (!ids.length) return [];
      const { data: results } = await supabase
        .from("flex_match_results")
        .select(
          "match_id, reported_by, winner_side, sets, counter_winner_side, counter_sets, dispute_note, reported_at",
        )
        .in("match_id", ids);
      // side_a_player_id / side_b_player_id are flex_players.id, NOT profiles.id.
      // The old code fed them straight into a profiles `.in("id", …)`, so every
      // lookup missed and the console showed "Side A"/"Side B" (D-235). Resolve
      // flex_players.id → user_id first, then fetch profiles by user_id.
      const playerIds = Array.from(
        new Set(
          (matches ?? [])
            .flatMap((m: any) => [m.side_a_player_id, m.side_b_player_id])
            .filter(Boolean),
        ),
      );
      const { data: players } = playerIds.length
        ? await supabase.from("flex_players").select("id, user_id").in("id", playerIds)
        : { data: [] as any[] };
      const userIds = Array.from(
        new Set(((players ?? []) as any[]).map((p) => p.user_id).filter(Boolean)),
      );
      const { data: profiles } = userIds.length
        ? await supabase.from("profiles").select("id, display_name").in("id", userIds)
        : { data: [] as any[] };
      const byMatch = new Map((results ?? []).map((r: any) => [r.match_id, r]));
      const nameByUser = new Map((profiles ?? []).map((p: any) => [p.id, p.display_name as string]));
      const userByPlayer = new Map(
        ((players ?? []) as any[]).map((p) => [p.id, p.user_id as string]),
      );
      const nameOf = (playerId: string | null | undefined) =>
        nameByUser.get(userByPlayer.get(playerId)) as string | undefined;
      return (matches ?? []).map((m: any) => ({
        ...m,
        result: byMatch.get(m.id) ?? null,
        a_name: nameOf(m.side_a_player_id) ?? null,
        b_name: nameOf(m.side_b_player_id) ?? null,
      }));
    },
  });

  async function resolve(
    matchId: string,
    winner_side: "a" | "b",
    sets: Array<{ a: number; b: number }>,
  ) {
    setBusyId(matchId);
    try {
      await resolveFn({ data: { match_id: matchId, winner_side, sets } });
      toast.success(t("league.console.disputes.resolved"));
      qc.invalidateQueries({ queryKey: ["flex-disputes", seasonId] });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusyId(null);
    }
  }

  if (isLoading) return <div className="px-4 mt-4 text-sm text-muted-foreground">{t("league.console.loading")}</div>;
  if (!data?.length) {
    return (
      <div className="px-4 mt-4 rounded-2xl border border-border bg-card/40 p-6 text-center text-sm text-muted-foreground">
        {t("league.console.disputes.empty")}
      </div>
    );
  }

  const renderSets = (s?: Array<{ a: number; b: number }> | null) =>
    s?.length ? s.map((x) => `${x.a}-${x.b}`).join(", ") : "—";

  return (
    <div className="px-4 mt-4 space-y-3">
      {data.map((m: any) => {
        const r = m.result;
        const originalSets = (r?.sets ?? []) as Array<{ a: number; b: number }>;
        const counterSets = (r?.counter_sets ?? []) as Array<{ a: number; b: number }>;
        return (
          <div
            key={m.id}
            className="rounded-2xl border border-red-400/30 bg-red-500/5 p-3 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="text-sm font-medium truncate">
                {m.a_name ?? t("league.console.disputes.sideA")}{" "}
                <span className="text-muted-foreground">vs</span>{" "}
                {m.b_name ?? t("league.console.disputes.sideB")}
              </div>
              <span className="inline-flex items-center gap-1 rounded-full border border-red-400/40 bg-red-500/10 px-2 py-0.5 text-[10px] uppercase tracking-wider text-red-300">
                <AlertTriangle className="size-3" /> Disputed
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-xl border border-border bg-background/40 p-2">
                <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                  Reporter
                </div>
                <div className="font-medium">Winner: side {r?.winner_side ?? "?"}</div>
                <div className="text-muted-foreground tabular-nums">{renderSets(originalSets)}</div>
              </div>
              <div className="rounded-xl border border-border bg-background/40 p-2">
                <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                  Counter
                </div>
                <div className="font-medium">Winner: side {r?.counter_winner_side ?? "?"}</div>
                <div className="text-muted-foreground tabular-nums">{renderSets(counterSets)}</div>
              </div>
            </div>
            {r?.dispute_note && (
              <div className="text-xs text-red-200/90 italic">"{r.dispute_note}"</div>
            )}
            <div className="flex flex-wrap gap-2">
              <button
                disabled={busyId === m.id || !originalSets.length}
                onClick={() => resolve(m.id, (r?.winner_side ?? "a") as "a" | "b", originalSets)}
                className="rounded-full bg-primary/10 text-primary border border-primary/40 px-3 py-1.5 text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-50"
              >
                <Gavel className="size-3.5" /> Accept reporter
              </button>
              <button
                disabled={busyId === m.id || !counterSets.length}
                onClick={() =>
                  resolve(m.id, (r?.counter_winner_side ?? "b") as "a" | "b", counterSets)
                }
                className="rounded-full bg-primary/10 text-primary border border-primary/40 px-3 py-1.5 text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-50"
              >
                <Gavel className="size-3.5" /> Accept counter
              </button>
              {busyId === m.id && <Loader2 className="size-4 animate-spin text-muted-foreground" />}
            </div>
          </div>
        );
      })}
    </div>
  );
}
