/**
 * Step 19 — Public league page.
 * Tabs: Overview · Standings · Fixtures & Results · Teams.
 * Season-aware (picker if multiple). Standings shows captain AvatarTier rings
 * and a "How scoring works" sheet reading from sport_config (progressive
 * disclosure). Teams shows FEATURED chip for Elite team perk. Subscribes to
 * league_standings via createSafeChannel; captain's own rank-up fires the
 * StandingsRankUp takeover once per move.
 */
import { createFileRoute, Link, Outlet, notFound, useChildMatches } from "@tanstack/react-router";
import { StaffLeagueChip } from "@/components/staff/StaffLeagueChip";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, Trophy, ChevronUp, ChevronDown, Info, Crown, X, BarChart3 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { ClubCrest } from "@/components/clubs/ClubCrest";
import { leagueFormatLabel } from "@/lib/competition-format";
import { MemberFeeDiscount } from "@/components/membership/MemberFeeDiscount";
import { AvatarTier, asDisplayTier } from "@/components/identity/AvatarTier";
import { createSafeChannel } from "@/integrations/supabase/safe-channel";
import { useUserId } from "@/hooks/use-user-id";
import { getSeasonScorers } from "@/lib/league-match-events.functions";
import { playerLineLabel } from "@/lib/league-match-events";
import { getSeasonMvps, getFixtureMvp } from "@/lib/league-sheet-confirm.functions";
import { useMembership } from "@/hooks/use-membership";
import { StandingsRankUp } from "@/components/leagues/StandingsRankUp";
import { FlexLeagueShell } from "@/components/leagues/flex/FlexLeagueShell";
import { FlexHowItWorks } from "@/components/leagues/FlexHowItWorks";
import { HonoursPodium } from "@/components/leagues/HonoursPodium";
import { EmptyState, ErrorState } from "@/components/ui/empty-state";
import { Shimmer } from "@/components/ui/Shimmer";
import { BackButton } from "@/components/navigation/BackButton";
import { PerkGate } from "@/components/feature/PerkGate";
import { getAdvancedStandings } from "@/lib/league-analytics.functions";
import {
  buildHeadToHeadIndex,
  orderStandings,
  ORDERING_VERSION_V2,
} from "@/lib/leagues/standings-order";
import {
  formatMytDayMonth,
  isConfirmedResult,
  matchweekStatus,
  type MatchweekFixture,
} from "@/lib/leagues/matchweek-status";
import { lastFiveForm, type FormFixture, type FormResult } from "@/lib/leagues/form";
import {
  MatchDetail,
  type MatchDetailEvent,
  type MatchDetailState,
  type MatchDetailSquad,
} from "@/components/leagues/MatchDetail";
import {
  listPublicLeagueTeams,
  withCaptain,
  type PublicLeagueTeam,
} from "@/lib/public-league-teams";
import { ClubAffiliationBadge } from "@/components/clubs/ClubAffiliationBadge";
import { APP_ORIGIN } from "@/lib/routes";
import { QuickGuideButton } from "@/components/leagues/LeagueQuickGuide";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const Route = createFileRoute("/leagues/$leagueId")({
  // A malformed id or a league that does not exist must answer a real 404, not
  // a 200 shell with a generic title (D-338). The probe is a single indexed PK
  // read; a transient read error degrades to the page's own error state rather
  // than 404-ing a live league.
  beforeLoad: ({ params }) => {
    if (!UUID_RE.test(params.leagueId)) throw notFound();
  },
  loader: async ({ params }) => {
    const res = await supabase
      .from("leagues")
      .select("name")
      .eq("id", params.leagueId)
      .maybeSingle()
      .then(
        (r) => r,
        () => ({ data: null, error: { message: "read failed" } as never }),
      );
    if (!res.error && !res.data) throw notFound();
    return { leagueName: (res.data as { name?: string } | null)?.name ?? null };
  },
  head: ({ params, loaderData }) => {
    const canonical = `${APP_ORIGIN}/leagues/${params.leagueId}`;
    const name = loaderData?.leagueName;
    return {
      meta: [
        { title: name ? `${name} — League | ILWIR` : "League — ILWIR" },
        { property: "og:url", content: canonical },
        { property: "og:type", content: "website" },
        ...(name ? [{ property: "og:title", content: `${name} — League | ILWIR` }] : []),
      ],
      links: [{ rel: "canonical", href: canonical }],
    };
  },
  component: LeagueDetailRoute,
});

type Tab = "overview" | "standings" | "fixtures" | "teams" | "scorers" | "mvp";

type SeasonSummary = {
  id: string;
  name: string;
  status: string;
  entry_fee_cents: number;
  currency: string;
  max_teams: number;
  starts_at: string | null;
};

type PublicFixture = MatchweekFixture & {
  id: string;
  session_id: string | null;
  home_team_id: string | null;
  away_team_id: string | null;
  home: { name: string } | null;
  away: { name: string } | null;
};

/**
 * Spec 017 FR-017-07 (D-006): /leagues/$leagueId/console and
 * /leagues/$leagueId/register/$seasonId are CHILD routes of this file in the
 * route tree. Without an <Outlet/> they rendered the public league page, so the
 * organizer console and season registration were unreachable. When a child
 * matches, render only the child.
 */
function LeagueDetailRoute() {
  const childMatches = useChildMatches();
  if (childMatches.length > 0) return <Outlet />;
  return <LeagueDetail />;
}

function LeagueDetail() {
  const { leagueId } = Route.useParams();
  const uid = useUserId();
  const { tier: myTier } = useMembership();

  const [tab, setTab] = useState<Tab>("overview");
  const [seasonId, setSeasonId] = useState<string | null>(null);
  const [scoringOpen, setScoringOpen] = useState(false);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["league", leagueId],
    queryFn: async () => {
      const [{ data: league }, { data: seasons }] = await Promise.all([
        supabase
          .from("leagues")
          .select(
            "id, name, sport, city, status, description, sport_config, format, club_id, club:clubs(id, name, logo_url)",
          )
          .eq("id", leagueId)
          .single(),
        supabase
          .from("league_seasons")
          .select("id, name, status, entry_fee_cents, currency, max_teams, starts_at")
          .eq("league_id", leagueId)
          .order("created_at", { ascending: false }),
      ]);
      return { league, seasons: seasons ?? [] };
    },
  });

  const seasons = data?.seasons ?? [];
  const activeSeasonId = seasonId ?? seasons[0]?.id ?? null;

  if (isLoading) {
    return (
      <div className="min-h-screen px-5 pt-6 space-y-4">
        <div className="relative h-40 w-full overflow-hidden rounded-3xl border border-border bg-card/60">
          <Shimmer />
        </div>
        <div className="relative h-20 w-full overflow-hidden rounded-2xl border border-border bg-card/60">
          <Shimmer />
        </div>
        <div className="relative h-56 w-full overflow-hidden rounded-2xl border border-border bg-card/60">
          <Shimmer />
        </div>
      </div>
    );
  }
  if (isError) {
    return (
      <div className="min-h-screen pt-6">
        <ErrorState
          title="Couldn't load this league"
          description="Check your connection and try again."
          action={
            <button
              onClick={() => refetch()}
              className="inline-flex items-center rounded-full border border-gold/40 bg-gold/10 px-4 py-1.5 text-[11px] font-bold uppercase tracking-[0.22em] text-gold"
            >
              Try again
            </button>
          }
        />
      </div>
    );
  }
  if (!data?.league) {
    return (
      <div className="min-h-screen pt-6">
        <EmptyState
          icon={Trophy}
          title="League not found"
          description="It may have ended or been removed."
          action={
            <Link
              to="/compete"
              className="inline-flex items-center rounded-full border border-gold/40 bg-gold/10 px-4 py-1.5 text-[11px] font-bold uppercase tracking-[0.22em] text-gold"
            >
              Back to compete
            </Link>
          }
        />
      </div>
    );
  }
  const { league } = data;

  if (league.format === "flex_singles" || league.format === "flex_doubles") {
    // Flex leagues took an early return that skipped the sticky back bar the
    // team-league branch below renders, so a flex league page was a dead end —
    // and flex is exactly what a shared link or a search result lands on.
    return (
      <div className="min-h-screen bg-background">
        <div className="sticky top-0 z-30 flex items-center gap-2 border-b border-white/8 bg-background/90 px-4 py-3 backdrop-blur-md">
          <BackButton fallbackTo="/compete" />
          <h1 className="truncate font-display text-sm font-bold text-pearl">{league.name}</h1>
          <div className="ml-auto">
            <QuickGuideButton topic="report" variant="flex" label="How to report" />
          </div>
        </div>
        <StaffLeagueChip leagueId={leagueId} selectedSeasonId={activeSeasonId} />
        <FlexHowItWorks />
        <FlexLeagueShell
          league={{
            id: league.id,
            name: league.name,
            sport: league.sport ?? "football",
            format: league.format,
            city: league.city,
            description: league.description,
            sport_config: league.sport_config ?? {},
          }}
          leagueId={leagueId}
          uid={uid ?? null}
          myTier={myTier}
        />
      </div>
    );
  }

  const cfg = (league.sport_config ?? {}) as Record<string, number | string>;

  return (
    <div className="min-h-screen bg-background pb-[calc(var(--bottom-nav-h)+1.25rem)]">
      <div className="sticky top-0 z-30 flex items-center gap-2 border-b border-white/8 bg-background/90 px-4 py-3 backdrop-blur-md">
        <BackButton fallbackTo="/compete" />
        <h1 className="font-display text-sm font-bold text-pearl truncate">{league.name}</h1>
        <div className="ml-auto">
          <QuickGuideButton topic="report" variant="team" label="How to report" />
        </div>
      </div>
      <StaffLeagueChip leagueId={leagueId} selectedSeasonId={activeSeasonId} />

      {/* Premium hero */}
      <header className="relative overflow-hidden border-b border-white/8">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-24 h-64 w-64 rounded-full blur-3xl"
          style={{ background: "oklch(0.78 0.12 82 / 0.18)" }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 -left-24 h-64 w-64 rounded-full blur-3xl"
          style={{ background: "oklch(0.68 0.16 158 / 0.15)" }}
        />
        <div className="relative px-4 pt-6 pb-5">
          <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-gold">
            {(league.sport ?? "League").toUpperCase()}
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold text-pearl">{league.name}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px]">
            <span className="rounded-full border border-emerald-glow/40 bg-emerald-glow/10 px-2 py-0.5 uppercase tracking-wider text-emerald-glow">
              {league.sport}
            </span>
            {league.city && (
              <span className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-mist">
                {league.city}
              </span>
            )}
            <span className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 uppercase tracking-wider text-mist">
              {league.status}
            </span>
            {/* The hero named the sport and the city but never the FORMAT, so a
                player could read the whole page without learning whether this
                was a squad season or a singles ladder -- the one fact that
                decides whether they can enter at all. */}
            <span className="rounded-full border border-gold/30 bg-gold/10 px-2 py-0.5 font-bold uppercase tracking-wider text-gold">
              {leagueFormatLabel(league.format)}
            </span>
          </div>
          {/* The way back. A club page lists its leagues, but a league page had
              no link home -- you could walk one direction only, which is what
              made moving between clubs and competitions feel like a maze. */}
          {(league as any).club?.id && (
            <Link
              to="/clubs/$clubId"
              params={{ clubId: (league as any).club.id }}
              className="mt-3 inline-flex items-center gap-2 rounded-full border border-white/10 bg-card/60 py-1 pl-1 pr-3 text-[11px] text-mist transition hover:border-emerald-core/40 hover:text-pearl"
            >
              <span className="grid size-6 shrink-0 place-items-center overflow-hidden rounded-full">
                <ClubCrest club={(league as any).club} size={24} />
              </span>
              <span className="truncate">
                Hosted by{" "}
                <span className="font-semibold text-pearl">{(league as any).club.name}</span>
              </span>
            </Link>
          )}
          {league.description && <p className="mt-3 text-sm text-mist">{league.description}</p>}
        </div>
      </header>

      {/* Tabs — premium pill rail */}
      <div className="px-4 mt-4">
        <div className="flex gap-1.5 overflow-x-auto rounded-full border border-white/8 bg-white/[0.03] p-1">
          {(
            [
              ["overview", "Overview"],
              ["standings", "Table"],
              ["fixtures", "Fixtures"],
              ["teams", "Teams"],
              ["scorers", "Scorers"],
              ["mvp", "MVP"],
            ] as [Tab, string][]
          ).map(([k, l]) => (
            <button
              key={k}
              onClick={() => setTab(k)}
              aria-pressed={tab === k}
              className={`flex-shrink-0 rounded-full px-4 py-2 text-[11px] font-bold uppercase tracking-[0.16em] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow focus-visible:ring-offset-2 focus-visible:ring-offset-background ${
                tab === k
                  ? "bg-gradient-to-r from-emerald-600 to-emerald-500 text-white shadow-[0_2px_12px_rgba(52,211,153,0.3)]"
                  : "text-mist hover:text-pearl"
              }`}
            >
              {l}
            </button>
          ))}
        </div>
      </div>

      {/* Season picker (when more than one) */}
      {seasons.length > 1 && tab !== "overview" && (
        <div className="px-4 mt-4 flex flex-wrap gap-2">
          {seasons.map((s) => (
            <button
              key={s.id}
              onClick={() => setSeasonId(s.id)}
              className={`rounded-full px-3 py-1 text-[11px] border ${activeSeasonId === s.id ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground"}`}
            >
              {s.name}
            </button>
          ))}
        </div>
      )}

      {tab === "overview" && (
        <OverviewTab
          seasons={seasons}
          leagueId={leagueId}
          activeSeasonId={activeSeasonId}
          formatLabel={leagueFormatLabel(league.format)}
        />
      )}
      {tab === "standings" && activeSeasonId && (
        <StandingsTab
          seasonId={activeSeasonId}
          leagueId={leagueId}
          uid={uid ?? null}
          myTier={myTier}
          onScoring={() => setScoringOpen(true)}
        />
      )}
      {tab === "fixtures" && activeSeasonId && (
        <FixturesTab seasonId={activeSeasonId} leagueId={leagueId} />
      )}
      {tab === "teams" && activeSeasonId && (
        <TeamsTab seasonId={activeSeasonId} leagueId={leagueId} />
      )}
      {tab === "scorers" && activeSeasonId && <ScorersTab seasonId={activeSeasonId} />}
      {tab === "mvp" && activeSeasonId && <SeasonMvpTab seasonId={activeSeasonId} />}

      {scoringOpen && (
        <ScoringSheet cfg={cfg} sport={league.sport} onClose={() => setScoringOpen(false)} />
      )}
    </div>
  );
}

const FIXTURE_SELECT =
  "id, round, status, sheet_status, home_score, away_score, scheduled_at, session_id, home_team_id, away_team_id, home:home_team_id(name), away:away_team_id(name)";

/** One season's public fixtures. Shared by the Overview and Fixtures tabs. */
function useSeasonFixtures(seasonId: string | null) {
  return useQuery({
    queryKey: ["league-public-fixtures", seasonId],
    enabled: !!seasonId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("league_fixtures")
        .select(FIXTURE_SELECT)
        .eq("season_id", seasonId as string)
        .order("round", { ascending: true });
      if (error) throw new Error(error.message);
      return (data ?? []) as unknown as PublicFixture[];
    },
  });
}

export function OverviewTab({
  seasons,
  leagueId,
  activeSeasonId,
  formatLabel,
}: {
  seasons: SeasonSummary[];
  leagueId: string;
  activeSeasonId: string | null;
  formatLabel: string;
}) {
  const activeSeason = seasons.find((s) => s.id === activeSeasonId) ?? null;
  const fixturesQuery = useSeasonFixtures(activeSeason ? activeSeason.id : null);
  return (
    <div className="px-4 mt-6 space-y-4">
      {activeSeason ? (
        <SeasonOverviewSection
          season={activeSeason}
          formatLabel={formatLabel}
          query={fixturesQuery}
        />
      ) : (
        <div className="rounded-2xl border border-border bg-card/40 p-6 text-center text-sm text-muted-foreground">
          Season opens soon
        </div>
      )}
      {activeSeasonId && <HonoursPodium seasonId={activeSeasonId} />}
      <div className="text-xs uppercase tracking-wider text-muted-foreground">Seasons</div>
      {seasons.length === 0 && (
        <div className="rounded-2xl border border-border bg-card/40 p-6 text-center text-sm text-muted-foreground">
          No seasons yet.
        </div>
      )}
      {seasons.map((s) => {
        const free = !s.entry_fee_cents;
        return (
          <div key={s.id} className="rounded-2xl border border-border bg-card/60 p-4">
            <div className="flex items-center justify-between">
              <div>
                <div className="font-semibold">{s.name}</div>
                <div className="text-xs text-muted-foreground mt-0.5">Max {s.max_teams} teams</div>
              </div>
              <span className="text-[10px] uppercase tracking-wider px-2 py-1 rounded-full border border-border text-muted-foreground">
                {s.status}
              </span>
            </div>
            <div className="mt-3 flex items-center justify-between gap-3">
              <div>
                <div className="text-lg font-semibold tabular-nums">
                  {free ? "Free" : `RM ${(s.entry_fee_cents / 100).toFixed(2)}`}
                </div>
                {!free && (
                  <div className="mt-1">
                    <MemberFeeDiscount feeCents={s.entry_fee_cents} />
                  </div>
                )}
              </div>
              {s.status === "open" && (
                <Link
                  to="/leagues/$leagueId/register/$seasonId"
                  params={{ leagueId, seasonId: s.id }}
                  className="inline-flex items-center gap-1.5 rounded-full bg-primary text-primary-foreground px-4 py-2 text-sm font-medium"
                >
                  <Trophy className="size-4" /> Register
                </Link>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function SeasonOverviewSection({
  season,
  formatLabel,
  query,
}: {
  season: SeasonSummary;
  formatLabel: string;
  query: ReturnType<typeof useSeasonFixtures>;
}) {
  if (query.isLoading) {
    return (
      <div
        role="status"
        aria-busy="true"
        className="rounded-2xl border border-border bg-card/60 p-6 text-sm text-muted-foreground"
      >
        Loading the season…
      </div>
    );
  }
  if (query.isError) {
    return (
      <ErrorState
        title="Couldn't load the season"
        description="Check your connection and try again."
        action={
          <button
            onClick={() => query.refetch()}
            className="inline-flex min-h-11 items-center rounded-full border border-gold/40 bg-gold/10 px-4 py-1.5 text-[11px] font-bold uppercase tracking-[0.22em] text-gold"
          >
            Try again
          </button>
        }
      />
    );
  }
  const fixtures = query.data ?? [];
  if (fixtures.length === 0) {
    return (
      <div className="rounded-2xl border border-border bg-card/40 p-6 text-center text-sm text-muted-foreground">
        Fixtures are not published yet
      </div>
    );
  }

  const status = matchweekStatus(fixtures, new Date()) ?? "Season opens soon";
  const results = fixtures
    .filter(isConfirmedResult)
    .sort((a, b) => b.round - a.round || (b.scheduled_at ?? "").localeCompare(a.scheduled_at ?? ""))
    .slice(0, 3);
  const upcoming = fixtures
    .filter((f) => f.status === "scheduled")
    .sort((a, b) => a.round - b.round || (a.scheduled_at ?? "").localeCompare(b.scheduled_at ?? ""))
    .slice(0, 3);

  return (
    <section aria-label="Season overview" className="space-y-4">
      <header>
        <h2 className="font-display text-xl font-bold text-pearl">{season.name}</h2>
        <p className="mt-1 text-xs text-mist">{formatLabel}</p>
      </header>
      <p className="rounded-2xl border border-white/10 bg-card/60 px-4 py-3 text-sm text-pearl">
        {status}
      </p>

      <div className="space-y-2">
        <h3 className="text-[10px] font-bold uppercase tracking-[0.2em] text-mist">
          Latest results
        </h3>
        {results.length === 0 ? (
          <p className="text-sm text-mist">No confirmed results yet.</p>
        ) : (
          <ul className="space-y-2">
            {results.map((f) => (
              <li
                key={f.id}
                className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 rounded-2xl border border-border bg-card/60 px-3 py-2.5 text-sm"
              >
                <span className="truncate text-right">{f.home?.name ?? "TBD"}</span>
                <span className="font-semibold tabular-nums text-emerald-glow">
                  {`${f.home_score} — ${f.away_score}`}
                </span>
                <span className="truncate">{f.away?.name ?? "TBD"}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="space-y-2">
        <h3 className="text-[10px] font-bold uppercase tracking-[0.2em] text-mist">Next up</h3>
        {upcoming.length === 0 ? (
          <p className="text-sm text-mist">No upcoming matches scheduled.</p>
        ) : (
          <ul className="space-y-2">
            {upcoming.map((f) => (
              <li
                key={f.id}
                className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-card/60 px-3 py-2.5 text-sm"
              >
                <span className="min-w-0 truncate">
                  {f.home?.name ?? "TBD"} <span className="text-mist">vs</span>{" "}
                  {f.away?.name ?? "TBD"}
                </span>
                <span className="shrink-0 text-xs tabular-nums text-mist">
                  {f.scheduled_at ? formatMytDayMonth(f.scheduled_at) : "Date to be confirmed"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

type StandingRow = {
  team_id: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goals_for: number;
  goals_against: number;
  points: number;
  rank: number;
  prevRank: number | null;
  form: FormResult[];
  staff_decision_required: boolean;
  team?: {
    name: string;
    captain_user_id: string;
    captain?: PublicLeagueTeam["captain"];
  };
  club?: { id: string; name: string; logo_url: string | null; listing_kind: string | null } | null;
};

const FORM_CHIP: Record<FormResult, string> = {
  W: "bg-emerald-600/25 text-emerald-glow",
  D: "bg-white/10 text-pearl",
  L: "bg-red-500/20 text-red-300",
};

export function StandingsTab({
  seasonId,
  leagueId,
  uid,
  myTier,
  onScoring,
}: {
  seasonId: string;
  leagueId: string;
  uid: string | null;
  myTier: "free" | "plus" | "pro" | "elite" | null;
  onScoring: () => void;
}) {
  const [rankUp, setRankUp] = useState<{ from: number; to: number; team: string } | null>(null);
  const prevRanksRef = useRef<Record<string, number>>({});
  const [tick, setTick] = useState(0);

  const { data, isLoading, refetch } = useQuery({
    queryKey: ["league-standings", seasonId, tick],
    queryFn: async () => {
      const [{ data: st }, { data: fx }, { data: season }] = await Promise.all([
        supabase
          .from("league_standings")
          .select("team_id, played, won, drawn, lost, goals_for, goals_against, points")
          .eq("season_id", seasonId),
        supabase
          .from("league_fixtures")
          .select(
            "round, status, sheet_status, home_team_id, away_team_id, home_score, away_score, scheduled_at",
          )
          .eq("season_id", seasonId)
          .eq("status", "played"),
        // tiebreak_version lands with migration M1. Until it is live this read
        // returns no value and the season is ordered by v1, the default.
        // eslint-disable-next-line @typescript-eslint/no-explicit-any -- tiebreak_version lands with migration M1; typed client has no such column yet
        (supabase as any)
          .from("league_seasons")
          .select("tiebreak_version")
          .eq("id", seasonId)
          .maybeSingle(),
      ]);
      const standings = st ?? [];
      // Only confirmed results feed head-to-head: a pending score never orders the table.
      const fixtures = ((fx ?? []) as unknown as FormFixture[]).filter(isConfirmedResult);
      const h2h = buildHeadToHeadIndex(fixtures);
      const tiebreakVersion = (season as { tiebreak_version?: string | null } | null)
        ?.tiebreak_version;
      const ids = standings.map((row) => row.team_id);
      if (!ids.length)
        return { rows: [] as StandingRow[], tiebreakVersion: tiebreakVersion ?? null };
      const teams = await listPublicLeagueTeams(supabase, {
        _team_ids: ids,
      });
      // A team row carries club_id but not the club itself. One read fills
      // every badge on the table — club identity is filtered to community
      // clubs by the badge, and NULL club_id reads as Independent.
      const clubIds = [...new Set(teams.map((t) => t.club_id).filter(Boolean))] as string[];
      const clubById: Record<
        string,
        { id: string; name: string; logo_url: string | null; listing_kind: string | null }
      > = {};
      if (clubIds.length) {
        const { data: clubRows } = await supabase
          .from("clubs")
          .select("id, name, logo_url, listing_kind")
          .in("id", clubIds);
        (clubRows ?? []).forEach((c: any) => {
          clubById[c.id] = c;
        });
      }
      const teamById: Record<string, PublicLeagueTeam> = {};
      teams.forEach((team) => {
        teamById[team.id] = withCaptain(team);
      });
      // One ordering function for the table and for playoff seeding (C3). The
      // season's tie-break version picks the rule; v1 is the default.
      const named = standings.map((row) => ({
        ...row,
        name: teamById[row.team_id]?.name ?? null,
      }));
      const ordered: Array<(typeof named)[number] & { staff_decision_required?: boolean }> =
        tiebreakVersion === ORDERING_VERSION_V2
          ? orderStandings(named, { h2h, tiebreak_version: ORDERING_VERSION_V2 })
          : orderStandings(named, { h2h });
      const rows = ordered.map((row, i) => {
        const prevRank = prevRanksRef.current[row.team_id] ?? null;
        const rank = i + 1;
        const team = teamById[row.team_id];
        return {
          ...row,
          rank,
          prevRank,
          form: lastFiveForm(fixtures, row.team_id),
          staff_decision_required: row.staff_decision_required ?? false,
          team,
          club: team?.club_id ? (clubById[team.club_id] ?? null) : null,
        } as StandingRow;
      });
      return { rows, tiebreakVersion: tiebreakVersion ?? null };
    },
  });
  const rows = data?.rows;
  const tiebreakVersion = data?.tiebreakVersion ?? null;

  // Realtime — fail silent.
  useEffect(() => {
    const cleanup = createSafeChannel(`league-standings-${seasonId}`, (ch) =>
      ch.on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "league_standings",
          filter: `season_id=eq.${seasonId}`,
        },
        () => {
          setTick((t) => t + 1);
          refetch();
        },
      ),
    );
    return cleanup;
  }, [seasonId, refetch]);

  // Detect my team's rank-up.
  useEffect(() => {
    if (!rows || !uid) return;
    const me = rows.find((r) => r.team?.captain_user_id === uid);
    const prev: Record<string, number> = {};
    rows.forEach((r) => {
      prev[r.team_id] = r.rank;
    });
    if (me && me.prevRank != null && me.rank < me.prevRank) {
      setRankUp({ from: me.prevRank, to: me.rank, team: me.team?.name ?? "Your team" });
    }
    prevRanksRef.current = prev;
  }, [rows, uid]);

  if (isLoading) return <div className="px-4 mt-6 text-sm text-muted-foreground">Loading…</div>;
  if (!rows?.length) {
    return (
      <div className="px-4 mt-6 text-sm text-muted-foreground rounded-2xl border border-border bg-card/40 p-6 text-center">
        Table opens after the first result
      </div>
    );
  }

  const tieNote =
    tiebreakVersion === ORDERING_VERSION_V2
      ? "Ties: points, goal difference, goals scored, head-to-head, then fair play."
      : "Ties: points, goal difference, goals scored, head-to-head, then name.";

  return (
    <div className="px-4 mt-5 space-y-2">
      <div className="flex items-center justify-between">
        <div className="text-xs uppercase tracking-wider text-muted-foreground">Table</div>
        <button
          onClick={onScoring}
          className="inline-flex min-h-11 items-center gap-1 text-[11px] text-primary"
        >
          <Info className="size-3" /> How scoring works
        </button>
      </div>
      <div className="overflow-x-auto rounded-2xl border border-border bg-card/60">
        <table className="w-full min-w-[680px] text-xs tabular-nums">
          <caption className="sr-only">League table</caption>
          <thead className="text-[10px] uppercase tracking-wider text-muted-foreground">
            <tr className="border-b border-border">
              <th scope="col" className="px-2 py-2 text-right font-medium">
                Pos
              </th>
              <th scope="col" className="px-2 py-2 text-left font-medium">
                Team
              </th>
              <th scope="col" className="px-2 py-2 text-right font-medium">
                P
              </th>
              <th scope="col" className="px-2 py-2 text-right font-medium">
                W
              </th>
              <th scope="col" className="px-2 py-2 text-right font-medium">
                D
              </th>
              <th scope="col" className="px-2 py-2 text-right font-medium">
                L
              </th>
              <th scope="col" className="px-2 py-2 text-right font-medium">
                GF
              </th>
              <th scope="col" className="px-2 py-2 text-right font-medium">
                GA
              </th>
              <th scope="col" className="px-2 py-2 text-right font-medium">
                GD
              </th>
              <th scope="col" className="px-2 py-2 text-right font-medium">
                Pts
              </th>
              <th scope="col" className="px-2 py-2 text-left font-medium">
                Form
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const moved = r.prevRank != null && r.prevRank !== r.rank;
              const up = moved && r.rank < (r.prevRank as number);
              const gd = r.goals_for - r.goals_against;
              return (
                <tr key={r.team_id} className="border-b border-border/40 last:border-b-0">
                  <td className="px-2 py-2.5 text-right font-semibold">
                    <span className="inline-flex items-center justify-end gap-0.5">
                      {r.rank}
                      {moved &&
                        (up ? (
                          <ChevronUp className="size-3 text-emerald-glow" aria-label="Moved up" />
                        ) : (
                          <ChevronDown className="size-3 text-red-400" aria-label="Moved down" />
                        ))}
                    </span>
                  </td>
                  <td className="px-2 py-2.5">
                    <div className="flex min-w-[160px] items-center gap-2">
                      <AvatarTier
                        userId={r.team?.captain_user_id ?? null}
                        avatarUrl={r.team?.captain?.avatar_url ?? null}
                        displayName={r.team?.captain?.display_name ?? r.team?.name ?? ""}
                        tier={asDisplayTier(r.team?.captain?.display_tier ?? "free")}
                        size={24}
                      />
                      <Link
                        to="/leagues/$leagueId/team/$teamId"
                        params={{ leagueId, teamId: r.team_id }}
                        className="truncate text-sm font-medium text-pearl hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow rounded-sm"
                      >
                        {r.team?.name ?? "—"}
                      </Link>
                      <ClubAffiliationBadge
                        clubId={r.club ? r.club.id : null}
                        clubName={r.club ? r.club.name : null}
                        logoUrl={r.club ? r.club.logo_url : null}
                        size="xs"
                      />
                    </div>
                  </td>
                  <td className="px-2 py-2.5 text-right text-muted-foreground">{r.played}</td>
                  <td className="px-2 py-2.5 text-right text-muted-foreground">{r.won}</td>
                  <td className="px-2 py-2.5 text-right text-muted-foreground">{r.drawn}</td>
                  <td className="px-2 py-2.5 text-right text-muted-foreground">{r.lost}</td>
                  <td className="px-2 py-2.5 text-right text-muted-foreground">{r.goals_for}</td>
                  <td className="px-2 py-2.5 text-right text-muted-foreground">
                    {r.goals_against}
                  </td>
                  <td className="px-2 py-2.5 text-right text-muted-foreground">
                    {gd > 0 ? `+${gd}` : gd}
                  </td>
                  <td className="px-2 py-2.5 text-right font-semibold text-pearl">{r.points}</td>
                  <td className="px-2 py-2.5">
                    <div
                      role="group"
                      aria-label={`Last five: ${r.form.length ? r.form.join(", ") : "no results"}`}
                      className="flex gap-1"
                    >
                      {r.form.length === 0 ? (
                        <span className="text-mist">—</span>
                      ) : (
                        r.form.map((c, i) => (
                          <span
                            key={`${r.team_id}-${i}`}
                            className={`grid size-5 place-items-center rounded-full text-[10px] font-bold ${FORM_CHIP[c]}`}
                          >
                            {c}
                          </span>
                        ))
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="px-1 text-[11px] text-mist">{tieNote}</p>
      {rows.some((r) => r.staff_decision_required) && (
        <p className="px-1 text-[11px] text-gold">
          Still level after every tie-break: staff decide the order.
        </p>
      )}

      <PerkGate perk="leagues.advancedStandings">
        <AdvancedStandingsPanel seasonId={seasonId} />
      </PerkGate>

      {rankUp && myTier && (
        <StandingsRankUp
          fromRank={rankUp.from}
          toRank={rankUp.to}
          teamName={rankUp.team}
          tier={myTier}
          onDone={() => setRankUp(null)}
        />
      )}
    </div>
  );
}

function AdvancedStandingsPanel({ seasonId }: { seasonId: string }) {
  const fetchFn = useServerFn(getAdvancedStandings);
  const { data, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey: ["league-advanced-standings", seasonId],
    queryFn: () => fetchFn({ data: { seasonId } }),
    staleTime: 30_000,
  });

  if (isLoading) {
    return (
      <div className="rounded-2xl border border-gold/25 bg-card/40 p-4 text-center text-xs text-mist">
        Loading analytics…
      </div>
    );
  }
  if (isError) {
    return (
      <div
        role="alert"
        data-testid="advanced-standings-error"
        className="rounded-2xl border border-red-400/30 bg-red-500/[0.06] p-4 text-center"
      >
        <p className="text-xs font-semibold text-pearl">Couldn't load standings analytics</p>
        <p className="mx-auto mt-1 max-w-xs text-[11px] leading-relaxed text-mist">
          The numbers failed to load — this doesn't mean no matches exist. Check your connection and
          try again.
        </p>
        <button
          type="button"
          onClick={() => refetch()}
          disabled={isFetching}
          className="mt-3 inline-flex min-h-[44px] items-center rounded-full border border-red-400/40 bg-red-500/10 px-5 py-2 text-[11px] font-bold uppercase tracking-[0.18em] text-red-100 hover:bg-red-500/20 disabled:opacity-60"
        >
          {isFetching ? "Retrying…" : "Try again"}
        </button>
      </div>
    );
  }
  if (!data?.rows?.length) {
    return (
      <div
        data-testid="advanced-standings-empty"
        className="rounded-2xl border border-gold/25 bg-card/40 p-4 text-center text-xs text-mist"
      >
        No matches recorded yet — analytics appear once fixtures have results.
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-gold/30 bg-gradient-to-b from-gold/[0.06] to-transparent p-3">
      <div className="flex items-center gap-2 px-1 pb-2">
        <BarChart3 className="size-3.5 text-gold" />
        <span className="text-[10px] font-bold uppercase tracking-[0.22em] text-gold">
          Pro · Advanced analytics
        </span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="text-[10px] uppercase tracking-wider text-muted-foreground">
            <tr>
              <th className="text-left font-normal py-1.5 pl-2">Team</th>
              <th className="text-right font-normal">PPG</th>
              <th className="text-right font-normal">GD</th>
              <th className="text-right font-normal">CS</th>
              <th className="text-right font-normal">Streak</th>
              <th className="text-right font-normal pr-2">Form</th>
            </tr>
          </thead>
          <tbody>
            {data.rows.map((r) => (
              <tr key={r.team_id} className="border-t border-white/5">
                <td className="py-2 pl-2 truncate max-w-[140px]">{r.team_name}</td>
                <td className="text-right tabular-nums text-pearl">{r.ppg.toFixed(2)}</td>
                <td
                  className={`text-right tabular-nums ${r.goal_diff > 0 ? "text-emerald-glow" : r.goal_diff < 0 ? "text-red-400" : "text-mist"}`}
                >
                  {r.goal_diff > 0 ? "+" : ""}
                  {r.goal_diff}
                </td>
                <td className="text-right tabular-nums">{r.clean_sheets}</td>
                <td className="text-right tabular-nums">{r.longest_win_streak}W</td>
                <td className="text-right pr-2">
                  <div className="inline-flex gap-0.5">
                    {r.form.length === 0 && <span className="text-mist">—</span>}
                    {r.form.map((f, i) => (
                      <span
                        key={i}
                        className={`inline-block h-4 w-4 rounded text-[9px] font-bold leading-4 text-center ${
                          f === "W"
                            ? "bg-emerald-500/25 text-emerald-glow"
                            : f === "D"
                              ? "bg-white/10 text-mist"
                              : "bg-red-500/25 text-red-300"
                        }`}
                      >
                        {f}
                      </span>
                    ))}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="px-2 pt-2 text-[10px] text-mist">
        Home/Away splits & full analytics based on {data.total_fixtures_played} played fixtures.
      </div>
    </div>
  );
}

/** A round is complete when every non-void fixture in it is a confirmed result. */
function roundComplete(fixtures: PublicFixture[], round: number): boolean {
  return fixtures.filter((f) => f.round === round && f.status !== "void").every(isConfirmedResult);
}

export function FixturesTab({ seasonId, leagueId }: { seasonId: string; leagueId: string }) {
  const query = useSeasonFixtures(seasonId);
  const fixtures = useMemo(() => query.data ?? [], [query.data]);
  const rounds = useMemo(
    () => [...new Set(fixtures.map((f) => f.round))].sort((a, b) => a - b),
    [fixtures],
  );
  const [picked, setPicked] = useState<number | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);

  if (query.isLoading) {
    return (
      <div role="status" className="px-4 mt-6 text-sm text-muted-foreground">
        Loading…
      </div>
    );
  }
  if (query.isError) {
    return (
      <div className="px-4 mt-6">
        <ErrorState
          title="Couldn't load the fixtures"
          description="Check your connection and try again."
          action={
            <button
              onClick={() => query.refetch()}
              className="inline-flex min-h-11 items-center rounded-full border border-gold/40 bg-gold/10 px-4 py-1.5 text-[11px] font-bold uppercase tracking-[0.22em] text-gold"
            >
              Try again
            </button>
          }
        />
      </div>
    );
  }
  if (fixtures.length === 0) {
    return (
      <div className="px-4 mt-6 text-sm text-muted-foreground rounded-2xl border border-border bg-card/40 p-6 text-center">
        Fixtures are not published yet
      </div>
    );
  }

  // Open on the first matchweek that is not finished yet, else the last one.
  const defaultRound = rounds.find((r) => !roundComplete(fixtures, r)) ?? rounds[rounds.length - 1];
  const round = picked !== null && rounds.includes(picked) ? picked : defaultRound;
  const roundFixtures = fixtures.filter((f) => f.round === round);

  return (
    <div className="px-4 mt-5 space-y-4">
      <div role="group" aria-label="Matchweek" className="flex gap-2 overflow-x-auto pb-1">
        {rounds.map((r) => (
          <button
            key={r}
            type="button"
            aria-pressed={r === round}
            onClick={() => {
              setPicked(r);
              setOpenId(null);
            }}
            className={`min-h-11 shrink-0 rounded-full border px-4 text-[11px] font-bold uppercase tracking-[0.14em] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow ${
              r === round
                ? "border-emerald-glow/50 bg-emerald-glow/10 text-emerald-glow"
                : "border-white/10 text-mist hover:text-pearl"
            }`}
          >
            Matchweek {r}
          </button>
        ))}
      </div>

      <ul aria-label={`Matches in matchweek ${round}`} className="space-y-2">
        {roundFixtures.map((f) => {
          const home = f.home?.name ?? "TBD";
          const away = f.away?.name ?? "TBD";
          const confirmed = isConfirmedResult(f);
          const label = confirmed
            ? `${f.home_score} — ${f.away_score}`
            : f.status === "played"
              ? "Result awaiting confirmation"
              : f.status === "postponed"
                ? "Postponed"
                : f.status === "void"
                  ? "Void"
                  : f.scheduled_at
                    ? `Upcoming · ${formatMytDayMonth(f.scheduled_at)}`
                    : "Upcoming";
          const open = openId === f.id;
          return (
            <li key={f.id} className="rounded-2xl border border-border bg-card/60 p-3">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0 space-y-0.5 text-sm">
                  <div className="flex flex-wrap items-center gap-1.5 font-medium">
                    {f.home_team_id ? (
                      <Link
                        to="/leagues/$leagueId/team/$teamId"
                        params={{ leagueId, teamId: f.home_team_id }}
                        className="truncate hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow rounded-sm"
                      >
                        {home}
                      </Link>
                    ) : (
                      <span className="truncate">{home}</span>
                    )}
                    <span className="text-muted-foreground">vs</span>
                    {f.away_team_id ? (
                      <Link
                        to="/leagues/$leagueId/team/$teamId"
                        params={{ leagueId, teamId: f.away_team_id }}
                        className="truncate hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow rounded-sm"
                      >
                        {away}
                      </Link>
                    ) : (
                      <span className="truncate">{away}</span>
                    )}
                  </div>
                  <p
                    className={`text-xs tabular-nums ${confirmed ? "text-emerald-glow" : "text-mist"}`}
                  >
                    {label}
                  </p>
                </div>
                <button
                  type="button"
                  aria-expanded={open}
                  aria-label={`Match details: ${home} vs ${away}`}
                  onClick={() => setOpenId(open ? null : f.id)}
                  className="min-h-11 shrink-0 rounded-full border border-white/10 px-3 text-[11px] font-bold uppercase tracking-[0.14em] text-mist hover:text-pearl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow"
                >
                  {open ? "Hide" : "Details"}
                </button>
              </div>
              {open && <FixtureDetailPanel fixture={f} />}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/**
 * Match detail for one fixture. Events and squads sit behind sign-in (RLS is
 * `authenticated` only), so a guest sees the sign-in state, not an empty timeline.
 */
function FixtureDetailPanel({ fixture }: { fixture: PublicFixture }) {
  const uid = useUserId();
  const fetchMvp = useServerFn(getFixtureMvp);
  const detail = useQuery({
    queryKey: ["league-fixture-detail", fixture.id, uid],
    enabled: !!uid,
    queryFn: async () => {
      const [ev, sq, mvpRes] = await Promise.all([
        // eslint-disable-next-line @typescript-eslint/no-explicit-any -- league_match_events is read with the loose client, as in league-match-events.functions
        (supabase as any)
          .from("league_match_events")
          .select("team_id, user_id, kind, minute")
          .eq("fixture_id", fixture.id),
        // eslint-disable-next-line @typescript-eslint/no-explicit-any -- league_fixture_squads is not in the typed client yet (matches the existing lookups)
        (supabase as any)
          .from("league_fixture_squads")
          .select("team_id, user_id, is_starter")
          .eq("fixture_id", fixture.id),
        isConfirmedResult(fixture)
          ? fetchMvp({ data: { fixture_id: fixture.id } })
          : Promise.resolve(null),
      ]);
      if (ev.error) throw new Error(ev.error.message);
      if (sq.error) throw new Error(sq.error.message);

      const userIds = [
        ...new Set(
          [...(ev.data ?? []), ...(sq.data ?? [])].map((r: { user_id: string }) => r.user_id),
        ),
      ];
      const names = new Map<string, string | null>();
      if (userIds.length) {
        const { data: profiles, error: pErr } = await supabase
          .from("profiles")
          .select("id, display_name")
          .in("id", userIds);
        if (pErr) throw new Error(pErr.message);
        for (const p of profiles ?? []) names.set(p.id, p.display_name);
      }

      const events: MatchDetailEvent[] = (ev.data ?? []).map(
        (e: {
          team_id: string;
          user_id: string;
          kind: MatchDetailEvent["kind"];
          minute: number | null;
        }) => ({
          team_id: e.team_id,
          user_id: e.user_id,
          kind: e.kind,
          minute: e.minute ?? null,
          displayName: names.get(e.user_id) ?? null,
        }),
      );
      const squads: MatchDetailSquad[] = (sq.data ?? []).map(
        (s: { team_id: string; user_id: string; is_starter: boolean | null }) => ({
          team_id: s.team_id,
          user_id: s.user_id,
          is_starter: !!s.is_starter,
          displayName: names.get(s.user_id) ?? null,
        }),
      );

      // The player of the match is decided only when one candidate leads outright.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- mvp result shape is not part of the generated types
      const candidates = [...((mvpRes as any)?.candidates ?? [])].sort(
        (a: { votes: number }, b: { votes: number }) => b.votes - a.votes,
      );
      const top = candidates[0];
      const second = candidates[1];
      const decided = !!top && top.votes > 0 && top.votes > (second?.votes ?? 0);
      return {
        events,
        squads,
        mvp: decided ? { name: (top.displayName as string | null) ?? "Player" } : null,
      };
    },
  });

  const state: MatchDetailState = !uid
    ? "signed_out"
    : detail.isLoading
      ? "loading"
      : detail.isError
        ? "error"
        : "ready";

  return (
    <div className="mt-3">
      <MatchDetail
        fixture={{
          round: fixture.round,
          status: fixture.status,
          sheet_status: fixture.sheet_status ?? null,
          home_score: fixture.home_score,
          away_score: fixture.away_score,
          scheduled_at: fixture.scheduled_at,
          home: { id: fixture.home_team_id ?? "", name: fixture.home?.name ?? "TBD" },
          away: { id: fixture.away_team_id ?? "", name: fixture.away?.name ?? "TBD" },
        }}
        state={state}
        events={detail.data?.events ?? []}
        squads={detail.data?.squads ?? []}
        mvp={detail.data?.mvp ?? null}
        onRetry={() => detail.refetch()}
      />
    </div>
  );
}

function TeamsTab({ seasonId, leagueId }: { seasonId: string; leagueId: string }) {
  const uid = useUserId();
  // Team HQ is not the captain's private office — every player on a roster
  // needs it to see whether they are named for the next fixture, and to vote
  // for a player of the match. Read once for the whole tab.
  const { data: myTeamIds } = useQuery({
    enabled: !!uid,
    queryKey: ["my-league-team-ids", uid],
    queryFn: async () => {
      const { data } = await (supabase as any)
        .from("league_team_players")
        .select("team_id")
        .eq("user_id", uid);
      return new Set<string>(((data ?? []) as Array<{ team_id: string }>).map((r) => r.team_id));
    },
  });
  const { data, isLoading } = useQuery({
    queryKey: ["league-public-teams", seasonId],
    queryFn: async () => {
      const teams = await listPublicLeagueTeams(supabase, {
        _season_id: seasonId,
      });
      const clubIds = [...new Set(teams.map((t) => t.club_id).filter(Boolean))] as string[];
      const clubById: Record<
        string,
        { id: string; name: string; logo_url: string | null; listing_kind: string | null }
      > = {};
      if (clubIds.length) {
        const { data: clubRows } = await (supabase as any)
          .from("clubs")
          .select("id, name, logo_url, listing_kind")
          .in("id", clubIds);
        (clubRows ?? []).forEach((c: any) => {
          clubById[c.id] = c;
        });
      }
      return teams.map((t) => ({
        ...withCaptain(t),
        club: t.club_id ? (clubById[t.club_id] ?? null) : null,
      }));
    },
  });
  if (isLoading) return <div className="px-4 mt-6 text-sm text-muted-foreground">Loading…</div>;
  if (!data?.length)
    return (
      <div className="px-4 mt-6 text-sm text-muted-foreground rounded-2xl border border-border bg-card/40 p-6 text-center">
        No teams registered yet.
      </div>
    );

  return (
    <div className="px-4 mt-5 space-y-2">
      {data.map((t) => (
        <div
          key={t.id}
          className="rounded-2xl border border-border bg-card/60 p-3 flex items-center gap-3"
        >
          <AvatarTier
            userId={t.captain_user_id}
            avatarUrl={t.captain?.avatar_url ?? null}
            displayName={t.captain?.display_name ?? t.name}
            tier={asDisplayTier(t.captain?.display_tier ?? "free")}
            size={32}
          />
          <div className="flex-1 min-w-0">
            <div className="font-medium truncate flex items-center gap-2">
              <Link
                to="/leagues/$leagueId/team/$teamId"
                params={{ leagueId, teamId: t.id }}
                data-testid="league-team-entity"
                className="hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow rounded-sm"
              >
                {t.club && t.name.trim().toLowerCase() === t.club.name.trim().toLowerCase()
                  ? t.name
                  : t.club
                    ? `${t.club.name} · ${t.name}`
                    : t.name}
              </Link>
              {t.featured && (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-500/10 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-amber-200">
                  <Crown className="size-3" /> Featured
                </span>
              )}
            </div>
            <div className="text-[11px] text-muted-foreground flex items-center gap-2 flex-wrap">
              <span>Captain · {t.captain?.display_name ?? "—"}</span>
              {t.club_id && (
                <Link
                  to="/clubs/$clubId"
                  params={{ clubId: t.club_id }}
                  data-testid="league-club-link"
                  className="hover:underline inline-flex items-center"
                >
                  <ClubAffiliationBadge
                    clubId={t.club_id}
                    clubName={t.club?.name ?? null}
                    logoUrl={t.club?.logo_url ?? null}
                    size="xs"
                  />
                </Link>
              )}
            </div>
          </div>
          {/* A captain gets into their own Team HQ from here — the roster and
              the matchday team sheet live there. */}
          {t.captain_user_id === uid || myTeamIds?.has(t.id) ? (
            <Link
              to="/leagues/$leagueId/team/$teamId"
              params={{ leagueId, teamId: t.id }}
              className="shrink-0 rounded-full border border-primary/40 bg-primary/10 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-primary"
            >
              Team HQ
            </Link>
          ) : (
            <span className="text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full border border-border text-muted-foreground">
              {t.status}
            </span>
          )}
        </div>
      ))}
    </div>
  );
}

/**
 * Season scorers — the golden boot, the assists chart, the discipline table.
 * A league could not answer any of these until league_match_events existed
 * (migration 20260831060000), because a fixture stored two integers and
 * nothing about who put them there.
 */
function ScorersTab({ seasonId }: { seasonId: string }) {
  const scorersFn = useServerFn(getSeasonScorers);
  const { data, isLoading } = useQuery({
    queryKey: ["league-scorers", seasonId],
    queryFn: () => scorersFn({ data: { season_id: seasonId, limit: 25 } }),
  });

  if (isLoading) return <div className="px-4 mt-6 text-sm text-muted-foreground">Loading…</div>;
  const scorers = data?.scorers ?? [];
  if (scorers.length === 0)
    return (
      <div className="px-4 mt-6">
        <div className="rounded-2xl border border-border bg-card/40 p-6 text-center text-sm text-muted-foreground">
          No score sheets recorded yet. The organizer fills these in from the league console after
          each match.
        </div>
      </div>
    );

  return (
    <div className="px-4 mt-5">
      <ul className="divide-y divide-border/60 overflow-hidden rounded-2xl border border-border">
        {scorers.map((p, i) => (
          <li
            key={`${p.teamId}:${p.userId}`}
            className="flex items-center gap-3 bg-card/60 px-3 py-3"
          >
            <span className="w-6 shrink-0 text-right font-mono text-[13px] tabular-nums text-mist">
              {i + 1}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm text-pearl">{p.displayName ?? "Player"}</p>
              <p className="truncate font-mono text-[11px] text-mist">{playerLineLabel(p)}</p>
            </div>
            <span className="shrink-0 font-mono text-lg tabular-nums text-emerald-glow">
              {p.goals}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-center text-[11px] text-muted-foreground">
        Ranked by goals, then assists. Own goals are not counted against a player here.
      </p>
    </div>
  );
}

/**
 * Season MVP board — most player-of-the-match votes across the season.
 * Tournaments have had MVP voting since 20260510152021; a league had none
 * until league_mvp_votes (20260831070000).
 */
function SeasonMvpTab({ seasonId }: { seasonId: string }) {
  const mvpFn = useServerFn(getSeasonMvps);
  const { data, isLoading } = useQuery({
    queryKey: ["league-season-mvps", seasonId],
    queryFn: () => mvpFn({ data: { season_id: seasonId, limit: 25 } }),
  });

  if (isLoading) return <div className="px-4 mt-6 text-sm text-muted-foreground">Loading…</div>;
  const mvps = data?.mvps ?? [];
  if (mvps.length === 0)
    return (
      <div className="px-4 mt-6">
        <div className="rounded-2xl border border-border bg-card/40 p-6 text-center text-sm text-muted-foreground">
          No player-of-the-match votes yet. Players named in a squad vote from Team HQ once the
          result is in.
        </div>
      </div>
    );

  return (
    <div className="px-4 mt-5">
      <ul className="divide-y divide-border/60 overflow-hidden rounded-2xl border border-border">
        {mvps.map((m, i) => (
          <li key={m.userId} className="flex items-center gap-3 bg-card/60 px-3 py-3">
            <span className="w-6 shrink-0 text-right font-mono text-[13px] tabular-nums text-mist">
              {i + 1}
            </span>
            {i === 0 && <Crown className="size-4 shrink-0 text-gold" />}
            <p className="min-w-0 flex-1 truncate text-sm text-pearl">
              {m.displayName ?? "Player"}
            </p>
            <span className="shrink-0 font-mono text-lg tabular-nums text-gold">{m.votes}</span>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-center text-[11px] text-muted-foreground">
        One vote per player per match, changeable. You cannot vote for yourself.
      </p>
    </div>
  );
}

function ScoringSheet({
  cfg,
  sport,
  onClose,
}: {
  cfg: Record<string, number | string>;
  sport: string;
  onClose: () => void;
}) {
  const winPts = cfg.win_pts ?? 3;
  const drawPts = cfg.draw_pts ?? 1;
  const lossPts = cfg.loss_pts ?? 0;
  const scoring =
    cfg.scoring ?? (sport === "basketball" ? "points" : sport === "volleyball" ? "sets" : "goals");
  return (
    <div
      className="fixed inset-0 z-[110] bg-black/70 grid place-items-end sm:place-items-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-3xl border border-border bg-card p-5 space-y-3"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h3 className="font-semibold inline-flex items-center gap-2">
            <Info className="size-4 text-primary" /> How scoring works
          </h3>
          <button
            onClick={onClose}
            aria-label="Close scoring explanation"
            className="p-1 -mr-1 text-muted-foreground"
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>
        <p className="text-sm text-muted-foreground">
          {sport} league standings update automatically as results are entered.
        </p>
        <div className="rounded-2xl border border-border bg-card/40 p-3 text-sm space-y-1.5">
          <Row label="Win" value={`${winPts} pts`} />
          <Row label="Draw" value={`${drawPts} pts`} />
          <Row label="Loss" value={`${lossPts} pts`} />
          <Row label="Tracking" value={String(scoring)} />
        </div>
        <div className="space-y-1 pt-1 text-[11px] text-muted-foreground border-t border-border/40">
          <p>
            <span className="font-semibold text-foreground">Tie-breaker ladder:</span> Points → Goal
            Difference → Goals Scored → Head-to-Head record → Name.
          </p>
          <p>
            <span className="font-semibold text-foreground">Playoff qualification:</span> Top
            qualifying teams advance to the seeded knockout championship playoff upon season close.
            Only confirmed teams with settled registration are eligible.
          </p>
        </div>
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-medium">{value}</span>
    </div>
  );
}
