/**
 * Public match detail for a league fixture (spec 024 FR-009, FR-010, FR-011,
 * FR-013). Presentational: the route loads the rows and passes them in.
 *
 * A result is shown only once the captains have confirmed it. A pending result
 * shows the awaiting message and no score, goal timeline or scorer names.
 * There is no stats tab: no shots, no possession.
 */
import { useState } from "react";
import { isConfirmedResult, type MatchweekFixture } from "@/lib/leagues/matchweek-status";

export type MatchDetailState = "ready" | "loading" | "error" | "signed_out";

export interface MatchDetailTeam {
  id: string;
  name: string;
}

export interface MatchDetailFixture extends MatchweekFixture {
  home: MatchDetailTeam;
  away: MatchDetailTeam;
}

export interface MatchDetailEvent {
  team_id: string;
  user_id: string;
  kind: "goal" | "own_goal" | "assist" | "yellow" | "red";
  minute: number | null;
  displayName: string | null;
}

export interface MatchDetailSquad {
  team_id: string;
  user_id: string;
  displayName: string | null;
  is_starter: boolean;
}

export type MatchDetailMediaKind = "full_match" | "veo" | "gallery";

/** A pasted, validated https link on this fixture (spec 024 FR-031). Links only: never embedded. */
export interface MatchDetailMedia {
  kind: MatchDetailMediaKind;
  url: string;
  label: string;
}

export interface MatchDetailProps {
  fixture: MatchDetailFixture;
  state: MatchDetailState;
  events: MatchDetailEvent[];
  squads: MatchDetailSquad[];
  /** Set only when the player of the match is decided. */
  mvp?: { name: string } | null;
  /** Public match media (FR-012). The section is hidden when this is empty or absent. */
  media?: MatchDetailMedia[];
  onRetry?: () => void;
}

const MEDIA_KIND_LABEL: Record<MatchDetailMediaKind, string> = {
  full_match: "Full Match",
  veo: "Veo",
  gallery: "Gallery",
};

const minuteLabel = (m: number | null) => (m == null ? "—" : `${m}'`);

/** Minute order; a goal with no minute sorts last. */
function byMinute(a: MatchDetailEvent, b: MatchDetailEvent): number {
  if (a.minute == null && b.minute == null) return 0;
  if (a.minute == null) return 1;
  if (b.minute == null) return -1;
  return a.minute - b.minute;
}

export function MatchDetail({
  fixture,
  state,
  events,
  squads,
  mvp,
  media,
  onRetry,
}: MatchDetailProps) {
  const [tab, setTab] = useState<"summary" | "lineups">("summary");
  const confirmed = isConfirmedResult(fixture);
  const { home, away } = fixture;
  const sideName = (teamId: string) =>
    teamId === home.id ? home.name : teamId === away.id ? away.name : "";

  return (
    <section
      aria-label="Match detail"
      className="rounded-2xl border border-white/10 bg-card/60 p-4 space-y-4"
    >
      <header className="space-y-2">
        <p className="text-[10px] uppercase tracking-[0.2em] text-mist">Round {fixture.round}</p>
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
          <p className="truncate text-right text-sm font-semibold text-pearl">{home.name}</p>
          <p className="font-display text-xl font-bold tabular-nums text-pearl">
            {confirmed ? `${fixture.home_score} — ${fixture.away_score}` : "vs"}
          </p>
          <p className="truncate text-sm font-semibold text-pearl">{away.name}</p>
        </div>
        {confirmed && (
          <p className="text-center text-[10px] font-bold uppercase tracking-[0.2em] text-gold">
            FT
          </p>
        )}
        {fixture.status === "void" && (
          // FR-023: a void match counts for neither team. Label only; no points, GD or GS.
          <p className="text-center text-[10px] font-bold uppercase tracking-[0.2em] text-rose-200">
            Void
          </p>
        )}
      </header>

      <div role="group" aria-label="Match sections" className="flex gap-2">
        {(
          [
            ["summary", "Summary"],
            ["lineups", "Lineups"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            aria-pressed={tab === key}
            onClick={() => setTab(key)}
            className={`min-h-11 rounded-full px-4 text-[11px] font-bold uppercase tracking-[0.16em] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow ${
              tab === key ? "bg-emerald-600/20 text-emerald-glow" : "text-mist hover:text-pearl"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {state === "loading" && (
        <p role="status" className="text-sm text-mist">
          Loading match details…
        </p>
      )}

      {state === "error" && (
        <div className="space-y-3">
          <p className="text-sm text-mist">Couldn't load match details.</p>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="min-h-11 rounded-full border border-gold/40 bg-gold/10 px-4 text-[11px] font-bold uppercase tracking-[0.2em] text-gold"
            >
              Try again
            </button>
          )}
        </div>
      )}

      {state === "signed_out" && (
        <p className="text-sm text-mist">Sign in to see goals, cards and lineups.</p>
      )}

      {state === "ready" && tab === "summary" && (
        <SummaryPane
          fixture={fixture}
          confirmed={confirmed}
          events={events}
          mvp={mvp ?? null}
          sideName={sideName}
        />
      )}

      {state === "ready" && tab === "lineups" && (
        <LineupsPane home={home} away={away} squads={squads} />
      )}

      {media && media.length > 0 && (
        <section aria-label="Match media" className="space-y-2 border-t border-white/10 pt-4">
          <ul className="flex flex-wrap gap-2">
            {media.map((m, i) => (
              <li key={`${m.kind}-${i}`}>
                <a
                  href={m.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 items-center gap-2 rounded-full border border-gold/40 bg-gold/10 px-4 text-[11px] font-bold uppercase tracking-[0.16em] text-gold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow"
                >
                  <span>{MEDIA_KIND_LABEL[m.kind]}</span>
                  <span className="font-medium normal-case tracking-normal text-pearl">
                    {m.label}
                  </span>
                  <span className="sr-only">(opens in a new tab)</span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
    </section>
  );
}

function SummaryPane({
  fixture,
  confirmed,
  events,
  mvp,
  sideName,
}: {
  fixture: MatchDetailFixture;
  confirmed: boolean;
  events: MatchDetailEvent[];
  mvp: { name: string } | null;
  sideName: (teamId: string) => string;
}) {
  if (!confirmed) {
    // A void match is labelled Void whatever its sheet says: an open dispute on a void match is moot.
    const message =
      fixture.status === "void"
        ? "Void"
        : fixture.sheet_status === "disputed"
          ? "Result under dispute"
          : fixture.status === "played"
            ? "Result awaiting captain confirmation"
            : fixture.status === "postponed"
              ? "Postponed"
              : "Not played yet";
    return <p className="text-sm text-mist">{message}</p>;
  }

  const goals = events.filter((e) => e.kind === "goal" || e.kind === "own_goal").sort(byMinute);
  const cards = events.filter((e) => e.kind === "yellow" || e.kind === "red").sort(byMinute);
  const assists = events.filter((e) => e.kind === "assist").sort(byMinute);

  return (
    <div className="space-y-5">
      {goals.length === 0 ? (
        <p className="text-sm text-mist">No goals recorded yet</p>
      ) : (
        <ul aria-label="Goal timeline" className="space-y-2">
          {goals.map((g, i) => (
            <li key={`${g.user_id}-${i}`} className="flex items-baseline gap-3 text-sm">
              <span className="w-10 shrink-0 text-right font-mono tabular-nums text-gold">
                {minuteLabel(g.minute)}
              </span>
              <span className="text-pearl">{g.displayName ?? "Player"}</span>
              <span className="text-xs text-mist">
                {g.kind === "own_goal" ? "(own goal) · " : ""}
                {sideName(g.team_id)}
              </span>
            </li>
          ))}
        </ul>
      )}

      {assists.length > 0 && (
        <ul aria-label="Assists" className="space-y-1 text-sm text-mist">
          {assists.map((a, i) => (
            <li key={`${a.user_id}-a-${i}`}>
              Assist: <span className="text-pearl">{a.displayName ?? "Player"}</span>{" "}
              <span className="text-xs">({minuteLabel(a.minute)})</span>
            </li>
          ))}
        </ul>
      )}

      {cards.length > 0 && (
        <ul aria-label="Cards" className="space-y-1 text-sm text-mist">
          {cards.map((c, i) => (
            <li key={`${c.user_id}-c-${i}`}>
              <span className="text-pearl">{c.displayName ?? "Player"}</span>{" "}
              <span className="text-xs">
                {c.kind === "red" ? "red card" : "yellow card"} · {minuteLabel(c.minute)}
              </span>
            </li>
          ))}
        </ul>
      )}

      {mvp && <p className="text-sm font-semibold text-gold">Player of the match: {mvp.name}</p>}
    </div>
  );
}

function LineupsPane({
  home,
  away,
  squads,
}: {
  home: MatchDetailTeam;
  away: MatchDetailTeam;
  squads: MatchDetailSquad[];
}) {
  if (squads.length === 0) {
    return <p className="text-sm text-mist">No lineup submitted</p>;
  }
  return (
    <div className="grid gap-5 sm:grid-cols-2">
      {[home, away].map((team) => {
        const rows = squads
          .filter((s) => s.team_id === team.id)
          .sort((a, b) => Number(b.is_starter) - Number(a.is_starter));
        return (
          <div key={team.id}>
            <h3 className="mb-2 text-xs font-bold uppercase tracking-[0.16em] text-mist">
              {team.name}
            </h3>
            {rows.length === 0 ? (
              <p className="text-sm text-mist">No lineup submitted</p>
            ) : (
              <ul className="space-y-1.5 text-sm">
                {rows.map((s) => (
                  <li key={s.user_id} className="flex items-center gap-2">
                    <span className="text-pearl">{s.displayName ?? "Player"}</span>
                    {!s.is_starter && <span className="text-xs text-mist">(bench)</span>}
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })}
    </div>
  );
}
