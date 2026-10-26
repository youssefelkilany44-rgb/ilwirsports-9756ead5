/**
 * Spec 024 US4 (T033, FR-014, FR-015, FR-038, SC-009): the season leaders. Four boards (goals, assists,
 * yellow cards, red cards) and the read-only season MVP board. "top" shows five per board with "View all";
 * "all" shows every ranked player (the View all page). Equal counts share a rank. Copy is local English
 * until it moves to i18n resources.
 */
import { useId, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { loadSeasonLeaderData } from "@/lib/leagues/leaders-data";
import {
  LEADER_BOARDS,
  mvpAwardsBoard,
  rankBoard,
  takeTopFive,
  type LeaderKind,
  type LeaderRow,
} from "@/lib/leagues/leaders";

// i18n: move to resources
const TITLES: Record<LeaderKind, string> = {
  goal: "Top scorers",
  assist: "Top assists",
  yellow: "Yellow cards",
  red: "Red cards",
};
const EMPTY: Record<LeaderKind, string> = {
  goal: "No goals recorded yet.",
  assist: "No assists recorded yet.",
  yellow: "No yellow cards recorded yet.",
  red: "No red cards recorded yet.",
};
const MVP_TITLE = "Most MVP awards";
const MVP_EMPTY = "The MVP board fills in as matches are decided.";

export type LeaderMode = "top" | "all";

function Board({
  id,
  title,
  rows,
  emptyText,
  viewAll,
}: {
  id: string;
  title: string;
  rows: LeaderRow[];
  emptyText: string;
  viewAll: ReactNode | null;
}) {
  const headingId = useId();
  return (
    <section id={id} aria-labelledby={headingId} className="space-y-2 scroll-mt-20">
      <div className="flex items-center justify-between gap-3">
        <h3 id={headingId} className="text-sm font-semibold text-foreground">
          {title}
        </h3>
        {viewAll}
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{emptyText}</p>
      ) : (
        <ol className="divide-y divide-border/60 overflow-hidden rounded-2xl border border-border">
          {rows.map((row) => (
            <li key={row.user_id} className="flex items-center gap-3 bg-card/60 px-3 py-3 text-sm">
              <span className="w-8 shrink-0 text-right font-mono tabular-nums text-muted-foreground">
                {row.rank}
              </span>
              <span className="min-w-0 flex-1 truncate text-foreground">
                {row.name ?? "Player"}
              </span>
              <span className="shrink-0 font-mono text-base tabular-nums text-foreground">
                {row.count}
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

export function LeaderBoards({
  leagueId,
  seasonId,
  mode,
}: {
  leagueId: string;
  seasonId: string;
  mode: LeaderMode;
}) {
  const query = useQuery({
    queryKey: ["league-leaders", seasonId],
    queryFn: async () => {
      const { data } = await supabase.auth.getSession();
      return loadSeasonLeaderData(seasonId, Boolean(data.session));
    },
  });

  if (query.isPending) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        Loading…
      </p>
    );
  }
  if (query.isError) {
    return (
      <div
        role="alert"
        className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-100"
      >
        Leaders could not load. Try again in a moment.
      </div>
    );
  }

  const data = query.data;
  if (!data.signedIn) {
    return (
      <div className="rounded-2xl border border-border bg-card/40 p-6 text-center text-sm text-muted-foreground">
        Sign in to see the season leaders.
      </div>
    );
  }
  if (data.events.length === 0 && data.mvpResults.length === 0) {
    return (
      <div className="rounded-2xl border border-border bg-card/40 p-6 text-center text-sm text-muted-foreground">
        Leaders appear after the first recorded event
      </div>
    );
  }

  const pick = (rows: LeaderRow[]) => (mode === "top" ? takeTopFive(rows) : rows);
  const viewAll = (id: string) =>
    mode === "top" ? (
      <Link
        to="/leagues/$leagueId/leaders"
        params={{ leagueId }}
        hash={id}
        className="inline-flex min-h-[44px] items-center text-xs font-medium text-primary underline-offset-4 hover:underline"
      >
        View all
      </Link>
    ) : null;

  return (
    <div className="space-y-6">
      {LEADER_BOARDS.map((kind) => (
        <Board
          key={kind}
          id={`leaders-${kind}`}
          title={TITLES[kind]}
          rows={pick(rankBoard(data.events, kind))}
          emptyText={EMPTY[kind]}
          viewAll={viewAll(`leaders-${kind}`)}
        />
      ))}
      <Board
        id="leaders-mvp"
        title={MVP_TITLE}
        rows={pick(mvpAwardsBoard(data.mvpResults))}
        emptyText={MVP_EMPTY}
        viewAll={viewAll("leaders-mvp")}
      />
      <p className="text-xs text-muted-foreground">
        Ranked by count. Equal counts share a rank. Only confirmed results count, and own goals are
        not credited to a scorer.
      </p>
    </div>
  );
}
