import { Link } from "@tanstack/react-router";
import { Trophy, Shield, Users2, Swords, Clock, AlertCircle } from "lucide-react";
import { leagueFormatLabel } from "@/lib/competition-format";
import type { SectionState, UnavailableReason } from "@/lib/club-sections";
import { canManageClub, type Authority } from "@/lib/club-authority";
import { useFeatureFlag } from "@/lib/feature-flags";

export interface TournamentItem {
  id: string;
  name: string;
  status: string;
  starts_at?: string | null;
  ends_at?: string | null;
  league_season_id?: string | null;
}

export interface LeagueItem {
  id: string;
  name: string;
  slug?: string | null;
  status: string;
  format?: string | null;
  sport?: string | null;
}

export interface TeamItem {
  id: string;
  name: string;
  status: string;
  league_name?: string | null;
  season_name?: string | null;
  league_id?: string | null;
  season_id?: string | null;
}

export interface FlexPlayerItem {
  id: string;
  user_id: string;
  display_name?: string | null;
  league_name?: string | null;
  division?: string | null;
}

export interface CompetitionsProps {
  clubId: string;
  clubName?: string;
  tournaments: TournamentItem[];
  leagues: LeagueItem[];
  teams?: TeamItem[];
  flexPlayers?: FlexPlayerItem[];
  tournamentsState: SectionState;
  tournamentsReason?: UnavailableReason;
  leaguesState: SectionState;
  leaguesReason?: UnavailableReason;
  teamsState?: SectionState;
  teamsReason?: UnavailableReason;
  authority: Authority;
  onRetry?: () => void;
  /**
   * ILWIR staff see the create CTAs even while `clubs_may_create_leagues` is
   * OFF. The club's own admins do not: the switch is the owner's decision, and
   * until it is ON a club admin gets the "Enter a league" path only.
   */
  isIlwirStaff?: boolean;
  /** Translated club → team → league explainer. English default for tests. */
  flowCopy?: { title: string; body: string };
}

const DEFAULT_FLOW_COPY = {
  title: "Your club creates a team. The team enters an ILWIR league.",
  body: "The club is the home. The team is the squad that plays. The league is the competition you enter.",
};

/**
 * Contract C4 — Competitions Component.
 * Four groups:
 * 1. Leagues the club runs (leagues.club_id)
 * 2. Flex players representing the club (flex_players.club_id)
 * 3. Teams representing the club (league_teams.club_id)
 * 4. Tournaments and playoffs (tournaments.club_id)
 */
const LEAGUES_PAUSED = true;

export function Competitions({
  clubId,
  clubName,
  tournaments,
  leagues,
  teams = [],
  flexPlayers = [],
  tournamentsState,
  tournamentsReason,
  leaguesState,
  leaguesReason,
  teamsState = "unavailable",
  teamsReason = "unshipped",
  authority,
  onRetry,
  isIlwirStaff = false,
  flowCopy = DEFAULT_FLOW_COPY,
}: CompetitionsProps) {
  const isAdmin = canManageClub(authority);
  const isMember = authority === "member" || authority === "admin" || authority === "owner";

  // T010: a club admin may create a league or tournament only when the owner's
  // switch is ON. ILWIR staff keep the controls either way, because they run the
  // review queue the club-created leagues land in.
  const flagOn = useFeatureFlag("clubs_may_create_leagues").enabled;
  const canCreate = flagOn || isIlwirStaff;

  const hasTournaments = tournaments.length > 0;
  const hasLeagues = leagues.length > 0;
  const hasTeams = teams.length > 0;
  const hasFlex = flexPlayers.length > 0;

  const isAllEmpty = !hasTournaments && !hasLeagues && !hasTeams && !hasFlex;
  const isAllLoading = tournamentsState === "loading" && leaguesState === "loading";

  if (isAllLoading) {
    return (
      <div className="space-y-4">
        <h2 className="text-[11px] font-bold uppercase tracking-[0.2em] text-mist">Competitions</h2>
        <div className="h-28 w-full rounded-2xl border border-border bg-card/60 animate-pulse" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* T010: Per-member competition status — shown only to members/admins/owners, never visitors (FR-008) */}
      {isMember && (
        <div
          data-testid="member-competition-status"
          className="rounded-2xl border border-border/80 bg-card/40 p-3 flex items-center justify-between text-xs"
        >
          <div className="flex items-center gap-2 text-pearl">
            <span className="inline-block size-2 rounded-full bg-emerald-glow" aria-hidden />
            <span className="font-medium">Member status</span>
            <span className="text-mist">·</span>
            <span className="text-mist">Eligible to represent club in competitions</span>
          </div>
          <span className="rounded-full bg-emerald-glow/10 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-emerald-glow">
            Active
          </span>
        </div>
      )}

      {/* Group 1: Leagues the Club Runs */}
      <div>
        <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-mist flex items-center gap-1.5 mb-2">
          <Trophy className="h-3.5 w-3.5 text-gold/80" />
          Leagues organized by club
        </p>

        {leaguesState === "unavailable" ? (
          <div className="rounded-2xl border border-red-500/20 bg-red-500/5 p-4 text-center text-xs text-mist">
            <AlertCircle className="mx-auto mb-1 h-4 w-4 text-red-400" />
            <p>Couldn't load leagues</p>
            {onRetry && (
              <button onClick={onRetry} className="mt-2 text-[10px] uppercase tracking-[0.18em] text-gold underline">
                Retry
              </button>
            )}
          </div>
        ) : leagues.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border bg-card/30 p-4 text-center text-xs text-mist">
            <p>No club leagues yet.</p>
            {isAdmin && canCreate && (
              <Link
                to="/leagues/new"
                search={{ clubId, clubIdInvalid: false }}
                data-testid="club-empty-create-league-inline"
                className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-emerald-glow/40 bg-emerald-glow/10 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.2em] text-emerald-glow hover:bg-emerald-glow/20 transition-colors"
              >
                <Trophy className="h-3 w-3" /> Launch a league
              </Link>
            )}
          </div>
        ) : (
          <ul className="space-y-2">
            {leagues.map((l) => (
              <li key={l.id}>
                <Link
                  to="/leagues/$leagueId"
                  params={{ leagueId: l.id }}
                  className="group block rounded-2xl border border-border bg-card p-3.5 hover:border-gold/30 transition-colors"
                >
                  <div className="flex items-center justify-between">
                    <p className="font-display text-sm font-bold text-pearl group-hover:text-gold transition-colors">
                      {l.name}
                    </p>
                    <span className="rounded-full bg-gold/15 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.18em] text-gold">
                      {leagueFormatLabel(l.format ?? "flex_singles")}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-mist capitalize">
                    {l.sport ?? "Sport"} · Status: {l.status}
                  </p>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Group 2: Tournaments and Playoffs */}
      <div>
        <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-mist flex items-center gap-1.5 mb-2">
          <Swords className="h-3.5 w-3.5 text-gold/80" />
          Tournaments & Playoffs
        </p>

        {tournamentsState === "unavailable" ? (
          <div className="rounded-2xl border border-red-500/20 bg-red-500/5 p-4 text-center text-xs text-mist">
            <AlertCircle className="mx-auto mb-1 h-4 w-4 text-red-400" />
            <p>Couldn't load tournaments</p>
            {onRetry && (
              <button onClick={onRetry} className="mt-2 text-[10px] uppercase tracking-[0.18em] text-gold underline">
                Retry
              </button>
            )}
          </div>
        ) : tournaments.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border bg-card/30 p-4 text-center text-xs text-mist">
            <p>No tournaments organized yet.</p>
            {isAdmin && canCreate && (
              <Link
                to="/tournaments/new"
                search={{ clubId, clubIdInvalid: false }}
                data-testid="club-empty-create-tournament-inline"
                className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-gold/40 bg-gold/10 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.2em] text-gold hover:bg-gold/20 transition-colors"
              >
                <Swords className="h-3 w-3" /> Run a tournament
              </Link>
            )}
          </div>
        ) : (
          <ul className="space-y-2">
            {tournaments.map((trn) => (
              <li key={trn.id}>
                <Link
                  to="/tournaments/$tournamentId"
                  params={{ tournamentId: trn.id }}
                  className="group block rounded-2xl border border-border bg-card p-3.5 hover:border-gold/30 transition-colors"
                >
                  <div className="flex items-center justify-between">
                    <p className="font-display text-sm font-bold text-pearl group-hover:text-gold transition-colors">
                      {trn.name}
                    </p>
                    {trn.league_season_id ? (
                      <span className="rounded-full bg-emerald-glow/15 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.18em] text-emerald-glow">
                        Playoff
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-1 text-[11px] text-mist">
                    Starts: {trn.starts_at ? new Date(trn.starts_at).toLocaleDateString() : "TBD"} · Status: {trn.status}
                  </p>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Group 3: Teams Representing Club */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-mist flex items-center gap-1.5">
            <Shield className="h-3.5 w-3.5 text-gold/80" />
            Teams representing club
          </p>
        </div>

        {teamsState === "unavailable" && teamsReason === "unshipped" ? (
          <div className="rounded-2xl border border-dashed border-border bg-card/30 p-4 text-center text-xs text-mist">
            <Clock className="mx-auto mb-1 h-4 w-4 text-mist" />
            <p className="font-semibold text-pearl/80">Not available yet</p>
            <p className="mt-0.5 text-[10px] text-mist">
              Teams tracking will appear once competition season syncs.
            </p>
          </div>
        ) : teamsState === "unavailable" ? (
          <div className="rounded-2xl border border-red-500/20 bg-red-500/5 p-4 text-center text-xs text-mist">
            <AlertCircle className="mx-auto mb-1 h-4 w-4 text-red-400" />
            <p>Couldn't load teams</p>
            {onRetry && (
              <button onClick={onRetry} className="mt-2 text-[10px] uppercase tracking-[0.18em] text-gold underline">
                Retry
              </button>
            )}
          </div>
        ) : teams.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border bg-card/30 p-4 text-center text-xs text-mist">
            <p>No teams registered yet.</p>
            {isAdmin && (
              <Link
                to="/clubs/$clubId/teams/new"
                params={{ clubId }}
                className="mt-2 inline-flex items-center rounded-full border border-gold/40 bg-gold/10 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.2em] text-gold hover:bg-gold/20 transition-colors"
              >
                Create a team
              </Link>
            )}
          </div>
        ) : (
          <ul className="space-y-2">
            {teams.map((tm) => {
              const isSingleTeamMatchingClub =
                teams.length === 1 &&
                !!clubName &&
                tm.name.trim().toLowerCase() === clubName.trim().toLowerCase();
              const teamDisplayName = isSingleTeamMatchingClub
                ? (clubName || tm.name)
                : clubName && tm.name !== clubName
                  ? `${clubName} · ${tm.name}`
                  : tm.name;

              return (
                <li key={tm.id} className="rounded-2xl border border-border bg-card p-3.5">
                  <div className="flex items-center justify-between">
                    <p data-testid="club-team-entity" className="font-display text-sm font-bold text-pearl">
                      {teamDisplayName}
                    </p>
                    <span className="rounded-full bg-pearl/10 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.18em] text-pearl/80">
                      {tm.status}
                    </span>
                  </div>
                  {tm.league_id ? (
                    <p className="mt-1 text-[11px] text-mist">
                      <Link
                        to="/leagues/$leagueId"
                        params={{ leagueId: tm.league_id }}
                        data-testid="entered-league-link"
                        className="text-gold hover:underline inline-flex items-center gap-1"
                      >
                        League: {tm.league_name ?? "View League"} {tm.season_name ? `(${tm.season_name})` : ""}
                      </Link>
                    </p>
                  ) : tm.league_name ? (
                    <p className="mt-1 text-[11px] text-mist">
                      League: {tm.league_name} {tm.season_name ? `(${tm.season_name})` : ""}
                    </p>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Leagues are paused (owner's call, 2026-12-15). The entry points are
          hidden rather than left as doors that open onto nothing; the league
          code itself is untouched, so flipping PAUSED back to false restores
          this block exactly as it was. */}
      {!LEAGUES_PAUSED && (
      <>
      {/* Participation Join Affordance (T008, T022, FR-005, FR-017) — visually distinct emerald styling, separate from organiser controls */}
      <div
        data-testid="club-league-join-affordance"
        className="rounded-2xl border border-emerald-glow/40 bg-emerald-glow/5 p-4 space-y-3"
      >
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-emerald-glow">
            Enter a league
          </p>
          <p className="mt-0.5 text-xs text-mist">
            Enter this club into an active league season.
          </p>
          {/* T013: the three nouns were used interchangeably on this page. */}
          <p
            data-testid="club-competition-flow-title"
            className="mt-2 text-[11px] font-medium text-pearl/90"
          >
            {flowCopy.title}
          </p>
          <p data-testid="club-competition-flow-body" className="mt-0.5 text-[11px] text-mist">
            {flowCopy.body}
          </p>
        </div>

        {/* T022: Show team picker ONLY when the club already has more than one team (FR-017).
            A single-team club renders NO picker (a picker with 1 option is a defect). */}
        {teams.length > 1 && (
          <div className="space-y-1" data-testid="club-team-picker-container">
            <label htmlFor="club-join-team-select" className="text-[10px] uppercase tracking-wider text-mist">
              Select team to enter
            </label>
            <select
              id="club-join-team-select"
              data-testid="club-join-team-picker"
              className="w-full rounded-xl border border-border bg-card px-3 py-2 text-xs text-pearl focus:border-emerald-glow focus:outline-none"
              defaultValue={teams[0]?.id}
            >
              {teams.map((tm) => (
                <option key={tm.id} value={tm.id}>
                  {tm.name}
                </option>
              ))}
            </select>
          </div>
        )}

        <Link
          to="/compete"
          search={{ tab: "leagues" }}
          data-testid="club-join-league-action"
          className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-emerald-glow/40 bg-emerald-glow/15 px-3 py-2.5 text-[11px] font-bold uppercase tracking-[0.2em] text-emerald-glow hover:bg-emerald-glow/25 transition-colors"
        >
          <Trophy className="h-3.5 w-3.5" /> Find & join active league
        </Link>
      </div>
      </>
      )}

      {/* Admin Organiser Controls — placed below participation in separate gold container (FR-004, FR-005, T008, T013) */}
      {!LEAGUES_PAUSED && isAdmin && canCreate && (
        <div
          data-testid="club-organiser-controls"
          className="rounded-2xl border border-gold/30 bg-gold/5 p-4 space-y-3"
        >
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-gold">
                Organiser controls
              </p>
              <p className="mt-0.5 text-xs text-mist">
                Create competitions, host leagues and run tournaments on behalf of this club.
              </p>
            </div>
            <span
              data-testid="club-create-competition-cta"
              className="rounded-full bg-gold/15 px-2.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.2em] text-gold"
            >
              Create
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Link
              to="/tournaments/new"
              search={{ clubId, clubIdInvalid: false }}
              data-testid="club-create-tournament-link"
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-gold/40 bg-gold/10 px-3 py-2.5 text-[11px] font-bold uppercase tracking-[0.2em] text-gold hover:bg-gold/20 transition-colors"
            >
              <Trophy className="h-3.5 w-3.5" /> Run tournament
            </Link>
            <Link
              to="/leagues/new"
              search={{ clubId, clubIdInvalid: false }}
              data-testid="club-create-league-link"
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-glow/40 bg-emerald-glow/10 px-3 py-2.5 text-[11px] font-bold uppercase tracking-[0.2em] text-emerald-glow hover:bg-emerald-glow/20 transition-colors"
            >
              <Trophy className="h-3.5 w-3.5" /> Launch league
            </Link>
          </div>
        </div>
      )}

      {/* Overall empty callout for empty club */}
      {isAllEmpty && (
        isAdmin && canCreate ? (
          <div
            data-testid="club-empty-competition-admin-cta"
            className="rounded-2xl border border-gold/40 bg-gold/5 p-5 text-center space-y-3"
          >
            <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-gold/10 text-gold">
              <Trophy className="h-5 w-5" />
            </div>
            <div>
              <p className="font-display text-sm font-bold text-pearl">No competitions hosted yet</p>
              <p className="mt-1 text-xs text-mist">
                Launch your club's first league or tournament to start competing and tracking standings.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <Link
                to="/leagues/new"
                search={{ clubId, clubIdInvalid: false }}
                data-testid="club-empty-create-league-link"
                className="inline-flex items-center gap-1.5 rounded-full border border-emerald-glow/40 bg-emerald-glow/15 px-4 py-2 text-[11px] font-bold uppercase tracking-[0.2em] text-emerald-glow hover:bg-emerald-glow/25 transition-colors"
              >
                <Trophy className="h-3.5 w-3.5" /> Launch league
              </Link>
              <Link
                to="/tournaments/new"
                search={{ clubId, clubIdInvalid: false }}
                data-testid="club-empty-create-tournament-link"
                className="inline-flex items-center gap-1.5 rounded-full border border-gold/40 bg-gold/15 px-4 py-2 text-[11px] font-bold uppercase tracking-[0.2em] text-gold hover:bg-gold/25 transition-colors"
              >
                <Trophy className="h-3.5 w-3.5" /> Run tournament
              </Link>
            </div>
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-border p-6 text-center text-sm text-mist">
            <Trophy className="mx-auto mb-2 h-5 w-5 text-gold" />
            <p>No competitions yet.</p>
            <p className="mt-1 text-[11px] text-mist">
              The club hasn't organized or joined any competitions yet. Enter an active league above or check back soon.
            </p>
          </div>
        )
      )}
    </div>
  );
}

