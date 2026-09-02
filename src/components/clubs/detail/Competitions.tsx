import { Link } from "@tanstack/react-router";
import { Trophy, Shield, Users2, Swords, Clock, AlertCircle } from "lucide-react";
import { leagueFormatLabel } from "@/lib/competition-format";
import type { SectionState, UnavailableReason } from "@/lib/club-sections";
import { canManageClub, type Authority } from "@/lib/club-authority";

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
}

/**
 * Contract C4 — Competitions Component.
 * Four groups:
 * 1. Leagues the club runs (leagues.club_id)
 * 2. Flex players representing the club (flex_players.club_id)
 * 3. Teams representing the club (league_teams.club_id)
 * 4. Tournaments and playoffs (tournaments.club_id)
 */
export function Competitions({
  clubId,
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
}: CompetitionsProps) {
  const isAdmin = canManageClub(authority);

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
      {/* Group 1: Leagues the Club Runs */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-mist flex items-center gap-1.5">
            <Trophy className="h-3.5 w-3.5 text-gold/80" />
            Leagues organized by club
          </p>
        </div>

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
            No club leagues yet.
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
        <div className="flex items-center justify-between mb-2">
          <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-mist flex items-center gap-1.5">
            <Swords className="h-3.5 w-3.5 text-gold/80" />
            Tournaments & Playoffs
          </p>
        </div>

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
            No tournaments organized yet.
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
            {teams.map((tm) => (
              <li key={tm.id} className="rounded-2xl border border-border bg-card p-3.5">
                <div className="flex items-center justify-between">
                  <p className="font-display text-sm font-bold text-pearl">{tm.name}</p>
                  <span className="rounded-full bg-pearl/10 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.18em] text-pearl/80">
                    {tm.status}
                  </span>
                </div>
                {tm.league_name && (
                  <p className="mt-1 text-[11px] text-mist">
                    League: {tm.league_name} {tm.season_name ? `(${tm.season_name})` : ""}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Admin Organiser Controls — placed below participation (FR-004, FR-005) */}
      {isAdmin && (
        <div className="rounded-2xl border border-gold/30 bg-gold/5 p-4 space-y-3">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-gold">
              Organiser controls
            </p>
            <p className="mt-0.5 text-xs text-mist">
              Host competitions and create brackets on behalf of this club.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Link
              to="/tournaments/new"
              search={{ clubId, clubIdInvalid: false }}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-gold/40 bg-gold/10 px-3 py-2.5 text-[11px] font-bold uppercase tracking-[0.2em] text-gold hover:bg-gold/20 transition-colors"
            >
              <Trophy className="h-3.5 w-3.5" /> Run tournament
            </Link>
            <Link
              to="/leagues/new"
              search={{ clubId, clubIdInvalid: false }}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-glow/40 bg-emerald-glow/10 px-3 py-2.5 text-[11px] font-bold uppercase tracking-[0.2em] text-emerald-glow hover:bg-emerald-glow/20 transition-colors"
            >
              <Trophy className="h-3.5 w-3.5" /> Launch league
            </Link>
          </div>
        </div>
      )}

      {/* Overall empty callout for empty club */}
      {isAllEmpty && !isAdmin && (
        <div className="rounded-2xl border border-dashed border-border p-6 text-center text-sm text-mist">
          <Trophy className="mx-auto mb-2 h-5 w-5 text-gold" />
          <p>No competitions yet.</p>
          <p className="mt-1 text-[11px] text-mist">
            The club hasn't organized or joined any competitions yet. Check back soon.
          </p>
        </div>
      )}
    </div>
  );
}
