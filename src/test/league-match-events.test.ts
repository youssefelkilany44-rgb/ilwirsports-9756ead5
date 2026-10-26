/**
 * The matchday score sheet.
 *
 * `league_fixtures` has carried home_score and away_score since 20260617211958
 * and nothing else, so a Team League season could tell you 3-1 and never who
 * scored: no scorers, no assists, no discipline record, no golden boot.
 *
 * The scoreline deliberately stays where it is. `league_standings` is derived
 * from the fixture's two integers by recompute_league_standings, and a
 * mis-attributed goal must never be able to move a table — so these events are
 * attribution only, and the sheet says so out loud when the two disagree.
 */
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  MATCH_EVENT_KINDS,
  disciplineWarnings,
  goalsByTeam,
  playerLineLabel,
  playerLines,
  scoreSheetMismatch,
  type MatchEvent,
} from "@/lib/league-match-events";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const sql = read("supabase/migrations/20260831060000_league_match_events.sql");
const fns = read("src/lib/league-match-events.functions.ts");

const HOME = "11111111-1111-1111-1111-111111111111";
const AWAY = "22222222-2222-2222-2222-222222222222";
const ev = (team: string, kind: MatchEvent["kind"], user = "p1"): MatchEvent => ({
  team_id: team,
  user_id: user,
  kind,
});

describe("goalsByTeam", () => {
  it("credits a goal to the team that scored it", () => {
    expect(goalsByTeam([ev(HOME, "goal"), ev(AWAY, "goal"), ev(HOME, "goal")], HOME, AWAY)).toEqual(
      { home: 2, away: 1 },
    );
  });

  it("credits an own goal to the OTHER team — that is what an own goal is", () => {
    expect(goalsByTeam([ev(HOME, "own_goal")], HOME, AWAY)).toEqual({ home: 0, away: 1 });
    expect(goalsByTeam([ev(AWAY, "own_goal")], HOME, AWAY)).toEqual({ home: 1, away: 0 });
  });

  it("ignores assists and cards", () => {
    const events = [ev(HOME, "assist"), ev(HOME, "yellow"), ev(AWAY, "red")];
    expect(goalsByTeam(events, HOME, AWAY)).toEqual({ home: 0, away: 0 });
  });

  it("ignores an event from a team that is not in this fixture", () => {
    expect(goalsByTeam([ev("33333333-3333-3333-3333-333333333333", "goal")], HOME, AWAY)).toEqual({
      home: 0,
      away: 0,
    });
  });
});

describe("scoreSheetMismatch", () => {
  const base = { homeTeamId: HOME, awayTeamId: AWAY };

  it("is silent when the sheet matches the result", () => {
    expect(
      scoreSheetMismatch({
        ...base,
        events: [ev(HOME, "goal"), ev(HOME, "goal"), ev(AWAY, "goal")],
        homeScore: 2,
        awayScore: 1,
      }),
    ).toBeNull();
  });

  it("is silent before a result has been entered", () => {
    expect(
      scoreSheetMismatch({ ...base, events: [ev(HOME, "goal")], homeScore: null, awayScore: null }),
    ).toBeNull();
  });

  it("names both numbers when they disagree", () => {
    expect(
      scoreSheetMismatch({ ...base, events: [ev(HOME, "goal")], homeScore: 3, awayScore: 0 }),
    ).toBe("Score sheet says 1-0, the result says 3-0.");
  });

  it("catches an own goal recorded on the wrong side", () => {
    expect(
      scoreSheetMismatch({ ...base, events: [ev(HOME, "own_goal")], homeScore: 1, awayScore: 0 }),
    ).toBe("Score sheet says 0-1, the result says 1-0.");
  });

  it("flags a 0-0 result that somehow has goals on the sheet", () => {
    expect(
      scoreSheetMismatch({ ...base, events: [ev(AWAY, "goal")], homeScore: 0, awayScore: 0 }),
    ).toBe("Score sheet says 0-1, the result says 0-0.");
  });
});

describe("playerLines", () => {
  const events: MatchEvent[] = [
    ev(HOME, "goal", "a"),
    ev(HOME, "goal", "a"),
    ev(HOME, "assist", "b"),
    ev(HOME, "yellow", "b"),
    ev(AWAY, "goal", "c"),
    ev(AWAY, "red", "c"),
  ];

  it("gives one line per player and counts each kind", () => {
    const lines = playerLines(events);
    expect(lines).toHaveLength(3);
    expect(lines[0]).toMatchObject({ userId: "a", goals: 2, assists: 0 });
  });

  it("orders by goals, then assists, then cards", () => {
    expect(playerLines(events).map((l) => l.userId)).toEqual(["a", "c", "b"]);
  });

  it("keeps the same person on two different teams apart", () => {
    // A player can only be on one side of a fixture, but the key must still be
    // team-scoped or a season aggregate would merge two different careers.
    expect(playerLines([ev(HOME, "goal", "x"), ev(AWAY, "goal", "x")])).toHaveLength(2);
  });

  it("reads back as a line under a name", () => {
    const [top] = playerLines(events);
    expect(playerLineLabel(top)).toBe("2 goals");
    expect(playerLineLabel(playerLines(events)[2])).toBe("1 assist · yellow");
  });

  it("singularises properly", () => {
    expect(playerLineLabel(playerLines([ev(HOME, "goal", "a")])[0])).toBe("1 goal");
  });
});

describe("disciplineWarnings", () => {
  it("flags two yellows without a red — the referee's sheet is the record", () => {
    const lines = playerLines([ev(HOME, "yellow", "a"), ev(HOME, "yellow", "a")]);
    expect(disciplineWarnings(lines)).toHaveLength(1);
  });

  it("stays quiet once the red is already on the sheet", () => {
    const lines = playerLines([
      ev(HOME, "yellow", "a"),
      ev(HOME, "yellow", "a"),
      ev(HOME, "red", "a"),
    ]);
    expect(disciplineWarnings(lines)).toHaveLength(0);
  });

  it("stays quiet for a single yellow", () => {
    expect(disciplineWarnings(playerLines([ev(HOME, "yellow", "a")]))).toHaveLength(0);
  });
});

describe("the database rules", () => {
  it("the enum matches the kinds the UI offers", () => {
    // The enum is created once and may be widened later by `ALTER TYPE ... ADD
    // VALUE`, so the check is against the union of every migration — not just
    // the one that created it. Offering a kind the database would reject is
    // the failure this guards.
    expect(sql).toContain("CREATE TYPE public.league_match_event_kind AS ENUM");
    const allMigrations = readdirSync(resolve(process.cwd(), "supabase/migrations"))
      .filter((f) => f.endsWith(".sql"))
      .map((f) => read(`supabase/migrations/${f}`))
      .join("\n");
    for (const k of MATCH_EVENT_KINDS) {
      expect(
        allMigrations.includes(`'${k}'`),
        `league_match_event_kind has no value '${k}', but the UI offers it`,
      ).toBe(true);
    }
  });

  it("nobody can be credited for a match they were not named in", () => {
    expect(sql).toContain("That player was not named for this match");
    expect(sql).toContain("FROM public.league_fixture_squads s");
    expect(sql).toContain("FROM public.league_team_players p");
  });

  it("an event cannot be attached to a team that is not in the fixture", () => {
    expect(sql).toContain("That team is not playing in this fixture");
  });

  it("writes belong to the organizer, not to either captain", () => {
    expect(sql).toContain('CREATE POLICY "league match events organizer writes"');
    expect(sql).toContain("public.is_league_team_organizer(team_id, auth.uid())");
    expect(sql).not.toContain("is_league_team_captain");
  });

  it("the minute is optional, because a result recorded later still has a scorer", () => {
    expect(sql).toContain("minute      integer CHECK (minute IS NULL");
  });

  it("does not touch league_standings — the scoreline still rules the table", () => {
    // The header comment explains the rule; no statement may act on it.
    const statements = sql
      .split(/\r?\n/)
      .filter((l) => !l.trimStart().startsWith("--"))
      .join("\n");
    expect(statements).not.toContain("league_standings");
    expect(statements).not.toContain("recompute_league_standings");
  });
});

describe("the server functions", () => {
  it("refuse anyone who is not the organizer or an admin", () => {
    expect(fns).toContain("SCORE_SHEET_FORBIDDEN_MESSAGE");
    expect(fns).toContain("async function assertScorer");
  });

  it("fail closed when RLS denies the delete rather than reporting success", () => {
    expect(fns).toContain("if (count !== 1) throw new Error(SCORE_SHEET_FORBIDDEN_MESSAGE);");
  });

  it("turn the trigger's refusal into a sentence", () => {
    expect(fns).toContain("was not named in this team's squad for this match");
  });

  it("expose season totals — the golden boot a league could never answer", () => {
    expect(fns).toContain("export const getSeasonScorers");
  });
});

describe("the console mounts it", () => {
  const console_ = read("src/routes/leagues.$leagueId.console.tsx");

  it("offers a score sheet per fixture", () => {
    expect(console_).toContain("<ScoreSheet");
    expect(console_).toContain("Score sheet");
  });

  it("projects the team ids the sheet needs — they were not selected before", () => {
    expect(console_).toContain("session_id, scheduled_at, home_team_id, away_team_id,");
  });
});

describe("the season scorers reach a screen", () => {
  const page = read("src/routes/leagues.$leagueId.tsx");
  // Spec 024 T033: the scorers tab renders the confirmed-event leaders (LeaderBoards). The copy moved there.
  const leaders = read("src/components/leagues/LeaderBoards.tsx");

  it("Scorers is a tab on the league page, not an unreachable server fn", () => {
    expect(page).toContain('["scorers", "Scorers"]');
    expect(page).toContain("<ScorersTab");
    expect(page).toContain("<LeaderBoards");
  });

  it("says what to do when nothing has been recorded yet", () => {
    expect(leaders).toContain("Leaders appear after the first recorded event");
  });

  it("declares how the ranking works rather than leaving it to guesswork", () => {
    expect(leaders).toContain("Equal counts share a rank");
  });
});
