/**
 * Opponent confirmation of the team score sheet, and league MVP voting.
 *
 * A Flex match result has been two-sided since it shipped: reportFlexResult
 * puts it in `pending_confirm`, the opponent confirms or disputes, and a
 * dispute goes to the organizer. A Team League fixture had no equivalent —
 * whatever the organizer typed was the record and neither captain could say
 * otherwise. And tournaments have had `tournament_mvp_votes` since
 * 20260510152021 while a league season had no player of the match at all.
 *
 * A team fixture has two sides, so "the opponent confirmed" means BOTH
 * captains signed. One signature is not agreement.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  SHEET_AUTO_CONFIRM_HOURS,
  SHEET_STATUSES,
  mvpStanding,
  mvpTurnoutLabel,
  mvpWinner,
  pendingSideFor,
  sheetIsStale,
  sheetProgress,
} from "@/lib/league-sheet";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const sql = read("supabase/migrations/20260831070000_league_sheet_confirmation_and_mvp.sql");
const fns = read("src/lib/league-sheet-confirm.functions.ts");
const leagueFns = read("src/lib/leagues.functions.ts");

const HOME_CAP = "home-captain";
const AWAY_CAP = "away-captain";
const T0 = "2026-09-05T18:00:00.000Z";

describe("sheetProgress", () => {
  it("a draft is not waiting on anybody", () => {
    const p = sheetProgress({ status: "draft", homeConfirmedAt: null, awayConfirmedAt: null });
    expect(p).toEqual({ signed: 0, final: false, label: "Draft — not submitted" });
  });

  it("counts one signature as one, and does not call it agreement", () => {
    const p = sheetProgress({
      status: "pending_confirm",
      homeConfirmedAt: T0,
      awayConfirmedAt: null,
    });
    expect(p.signed).toBe(1);
    expect(p.final).toBe(false);
    expect(p.label).toBe("One signed · one to go");
  });

  it("says so when neither side has signed", () => {
    expect(
      sheetProgress({ status: "pending_confirm", homeConfirmedAt: null, awayConfirmedAt: null })
        .label,
    ).toBe("Waiting on both captains");
  });

  it("is final and both-signed once confirmed", () => {
    const p = sheetProgress({ status: "confirmed", homeConfirmedAt: T0, awayConfirmedAt: T0 });
    expect(p).toEqual({ signed: 2, final: true, label: "Both captains signed" });
  });

  it("a dispute is final from the captains' side — it belongs to the organizer", () => {
    const p = sheetProgress({ status: "disputed", homeConfirmedAt: T0, awayConfirmedAt: null });
    expect(p.final).toBe(true);
    expect(p.label).toBe("Disputed — with the organizer");
  });
});

describe("pendingSideFor", () => {
  const base = {
    status: "pending_confirm" as const,
    homeCaptainId: HOME_CAP,
    awayCaptainId: AWAY_CAP,
    homeConfirmedAt: null,
    awayConfirmedAt: null,
  };

  it("tells each captain which side is theirs", () => {
    expect(pendingSideFor({ ...base, userId: HOME_CAP })).toBe("home");
    expect(pendingSideFor({ ...base, userId: AWAY_CAP })).toBe("away");
  });

  it("stops asking a captain who has already signed", () => {
    expect(pendingSideFor({ ...base, userId: HOME_CAP, homeConfirmedAt: T0 })).toBeNull();
  });

  it("asks nothing of anyone else", () => {
    expect(pendingSideFor({ ...base, userId: "a-spectator" })).toBeNull();
    expect(pendingSideFor({ ...base, userId: null })).toBeNull();
  });

  it("asks nothing unless the sheet is actually waiting", () => {
    for (const status of ["draft", "confirmed", "disputed"] as const) {
      expect(pendingSideFor({ ...base, status, userId: HOME_CAP })).toBeNull();
    }
  });
});

describe("sheetIsStale", () => {
  const submitted = new Date("2026-09-05T00:00:00.000Z");
  const at = (h: number) => new Date(submitted.getTime() + h * 3600_000);

  it("matches the 48 hours autoConfirmStaleFlexResults has always used", () => {
    expect(SHEET_AUTO_CONFIRM_HOURS).toBe(48);
    expect(read("src/lib/flex-leagues.functions.ts")).toContain("48 * 60 * 60 * 1000");
  });

  it("is not stale before the window closes", () => {
    expect(sheetIsStale("pending_confirm", submitted, at(47))).toBe(false);
  });

  it("is stale exactly on the boundary", () => {
    expect(sheetIsStale("pending_confirm", submitted, at(48))).toBe(true);
  });

  it("never applies to a sheet that is not waiting", () => {
    for (const status of ["draft", "confirmed", "disputed"] as const) {
      expect(sheetIsStale(status, submitted, at(100))).toBe(false);
    }
  });

  it("never applies to a sheet that was never submitted", () => {
    expect(sheetIsStale("pending_confirm", null, at(100))).toBe(false);
  });
});

describe("mvpStanding", () => {
  const votes = [
    { candidateUserId: "b" },
    { candidateUserId: "a" },
    { candidateUserId: "b" },
    { candidateUserId: "c" },
  ];

  it("tallies and orders by votes", () => {
    expect(mvpStanding(votes)).toEqual([
      { userId: "b", votes: 2 },
      { userId: "a", votes: 1 },
      { userId: "c", votes: 1 },
    ]);
  });

  it("breaks ties stably rather than on Map insertion order", () => {
    const forward = mvpStanding([{ candidateUserId: "z" }, { candidateUserId: "a" }]);
    const backward = mvpStanding([{ candidateUserId: "a" }, { candidateUserId: "z" }]);
    expect(forward).toEqual(backward);
  });

  it("is empty when nobody voted", () => {
    expect(mvpStanding([])).toEqual([]);
  });
});

describe("mvpWinner", () => {
  it("is the clear leader", () => {
    expect(mvpWinner(mvpStanding([{ candidateUserId: "a" }, { candidateUserId: "a" }, { candidateUserId: "b" }]))).toEqual(
      { userId: "a", votes: 2 },
    );
  });

  it("is nobody on a tie — announcing one of two equal names invents a result", () => {
    expect(mvpWinner(mvpStanding([{ candidateUserId: "a" }, { candidateUserId: "b" }]))).toBeNull();
  });

  it("is nobody when nobody voted", () => {
    expect(mvpWinner([])).toBeNull();
  });

  it("is the only candidate when there is one", () => {
    expect(mvpWinner(mvpStanding([{ candidateUserId: "a" }]))).toEqual({ userId: "a", votes: 1 });
  });
});

describe("mvpTurnoutLabel", () => {
  it("reads as a fraction of the squad", () => {
    expect(mvpTurnoutLabel(4, 11)).toBe("4 of 11 voted");
  });

  it("says the honest thing when no squad was named", () => {
    expect(mvpTurnoutLabel(0, 0)).toBe("Nobody was named for this match");
  });
});

describe("the database rules — sign-off", () => {
  it("the status enum matches the one the UI switches on", () => {
    for (const st of SHEET_STATUSES) expect(sql).toContain(`'${st}'`);
    expect(sql).toContain("CREATE TYPE public.league_sheet_status AS ENUM");
  });

  it("confirms only when BOTH sides have signed", () => {
    expect(sql).toContain("IF _home_at IS NOT NULL AND _away_at IS NOT NULL THEN");
    expect(sql).toContain("_status := 'confirmed';");
  });

  it("only the two captains can sign or object", () => {
    expect(sql).toContain("Only the two captains can confirm this score sheet");
    expect(sql).toContain("Only the two captains can dispute this score sheet");
  });

  it("refuses a signature on a sheet that is not waiting for one", () => {
    expect(sql).toContain("This score sheet is not waiting for confirmation");
  });

  it("refuses an empty objection", () => {
    expect(sql).toContain("Say what is wrong with the sheet");
  });

  it("freezes the events under a submitted sheet", () => {
    expect(sql).toContain("BEFORE INSERT OR UPDATE OR DELETE ON public.league_match_events");
    expect(sql).toContain("This score sheet has been submitted. Reopen it before changing anything.");
    expect(sql).toContain("IF _status IN ('pending_confirm','confirmed') THEN");
  });

  it("the RPCs are SECURITY DEFINER, because a captain cannot update a fixture", () => {
    expect(sql).toContain("CREATE OR REPLACE FUNCTION public.confirm_league_match_sheet");
    expect(sql).toContain("CREATE OR REPLACE FUNCTION public.dispute_league_match_sheet");
    expect(sql).toContain("SECURITY DEFINER");
    expect(sql).not.toMatch(/GRANT EXECUTE ON FUNCTION public\.confirm_league_match_sheet[^;]*anon/);
  });
});

describe("the database rules — MVP", () => {
  it("nobody can vote for themselves", () => {
    expect(sql).toContain("IF NEW.voter_id = NEW.candidate_user_id THEN");
    expect(sql).toContain("You cannot vote for yourself");
  });

  it("voting opens only once the match has been played", () => {
    expect(sql).toContain("Voting opens once the match has been played");
  });

  it("only players named for the match can vote, or be voted for", () => {
    expect(sql).toContain("Only players named for this match can vote");
    expect(sql).toContain("That player was not named for this match");
  });

  it("one vote each, changeable rather than a duplicate-key error", () => {
    expect(sql).toContain("UNIQUE (fixture_id, voter_id)");
    expect(sql).toContain('CREATE POLICY "league mvp change own"');
    expect(sql).toContain('CREATE POLICY "league mvp withdraw own"');
  });

  it("a voter can only write their own vote", () => {
    expect(sql).toContain("WITH CHECK (voter_id = auth.uid())");
  });
});

describe("the server functions", () => {
  it("only the organizer submits or reopens", () => {
    expect(fns).toContain("SHEET_ORGANIZER_ONLY_MESSAGE");
    expect(fns).toContain("async function assertOrganizer");
  });

  it("refuses to submit a sheet for a match with no result yet", () => {
    expect(fns).toContain("Enter the result first");
  });

  it("clears both signatures on resubmission — an old signature is not a new one", () => {
    expect(fns).toContain("home_sheet_confirmed_at: null");
    expect(fns).toContain("away_sheet_confirmed_at: null");
  });

  it("clears both signatures when the organizer edits the score", () => {
    const start = leagueFns.indexOf("export const enterResult");
    const end = leagueFns.indexOf("export const scheduleFixtureAsSession", start);
    const enterResult = leagueFns.slice(start, end);
    expect(enterResult).toContain('sheet_status: "draft"');
    expect(enterResult).toContain("home_sheet_confirmed_at: null");
    expect(enterResult).toContain("away_sheet_confirmed_at: null");
  });

  it("tells the second captain they are the last one holding it up", () => {
    expect(fns).toContain("One signature to go");
  });

  it("sends a dispute to the organizer, as a flex dispute does", () => {
    expect(fns).toContain("Score sheet disputed");
    expect(fns).toContain("league_sheet_disputed");
  });

  it("auto-confirms silence after the window rather than waiting forever", () => {
    expect(fns).toContain("export const autoConfirmStaleMatchSheets");
    expect(fns).toContain("SHEET_AUTO_CONFIRM_HOURS");
  });

  it("upserts a vote so changing your mind is not a duplicate-key error", () => {
    expect(fns).toContain('onConflict: "fixture_id,voter_id"');
  });

  it("refuses a self-vote before the database has to", () => {
    expect(fns).toContain("You cannot vote for yourself.");
  });
});

describe("the surfaces", () => {
  const signOff = read("src/components/leagues/SheetSignOff.tsx");
  const mvp = read("src/components/leagues/MvpVote.tsx");
  const sheet = read("src/components/leagues/ScoreSheet.tsx");
  const hq = read("src/routes/leagues_.$leagueId.team.$teamId.tsx");
  const page = read("src/routes/leagues.$leagueId.tsx");

  it("a captain sees sign / object, and only on their own side", () => {
    expect(signOff).toContain("This is right — sign");
    expect(signOff).toContain("pendingSideFor");
  });

  it("the organizer sees submit and reopen, and is warned reopening clears signatures", () => {
    expect(signOff).toContain("Send to captains");
    expect(signOff).toContain("Both signatures are cleared");
  });

  it("the score-sheet editor closes once the sheet is submitted", () => {
    expect(sheet).toContain('fixture?.sheetStatus === "pending_confirm"');
    expect(sheet).toContain("const canEdit = canManage && !sheetFrozen;");
  });

  it("Team HQ has a Results tab where captains sign", () => {
    expect(hq).toContain('["results", "league.hq.tab.results"]');
    expect(hq).toContain("<ScoreSheet");
    expect(hq).toContain("<MvpVote");
  });

  it("Team HQ no longer hides played fixtures", () => {
    expect(hq).not.toContain('.neq("status", "played")');
    expect(hq).toContain('const played = all.filter((f) => f.status === "played");');
  });

  it("Results survives a finished season, which has nothing upcoming", () => {
    // The empty-upcoming guard must not sit in front of the results branch.
    const resultsAt = hq.indexOf('tab === "results" ?');
    const guardAt = hq.indexOf("league.hq.fixtures.empty");
    expect(resultsAt).toBeGreaterThan(-1);
    expect(guardAt).toBeGreaterThan(-1);
    expect(resultsAt).toBeLessThan(guardAt);
  });

  it("the MVP card will not offer you a vote for yourself", () => {
    expect(mvp).toContain("const isMe = !!myUserId && c.userId === myUserId;");
    expect(mvp).toContain("You cannot vote for yourself");
  });

  it("the MVP card says a level vote is level rather than picking one", () => {
    expect(mvp).toContain("The vote is level — no player of the match yet.");
  });

  it("the league page has a season MVP board", () => {
    expect(page).toContain('["mvp", "MVP"]');
    expect(page).toContain("<SeasonMvpTab");
    expect(page).toContain("mvpAwardsBoard");
  });
});

describe("each recipient is sent to their own page", () => {
  it("both captains get their own Team HQ, not the home side's", () => {
    // A single shared url landed the away captain on the opponent's page to
    // sign their own sheet — the wrong-destination fault this codebase has
    // been cataloguing all session.
    expect(fns).toContain("[fx.homeCaptain, fx.home_team_id]");
    expect(fns).toContain("[fx.awayCaptain, fx.away_team_id]");
  });

  it("the last-signature nudge points at the captain who still owes it", () => {
    expect(fns).toContain("const iAmHome = fx.homeCaptain === userId;");
    expect(fns).toContain("const otherTeamId = iAmHome ? fx.away_team_id : fx.home_team_id;");
  });

  it("per-recipient notifications carry per-recipient dedupe keys", () => {
    expect(fns).toContain("`league_sheet_submitted:${data.fixture_id}:${captain}`");
    expect(fns).toContain("`league_sheet_confirmed:${data.fixture_id}:${who}`");
  });

  it("every player on a roster can open their Team HQ, not only the captain", () => {
    const page = read("src/routes/leagues.$leagueId.tsx");
    expect(page).toContain("t.captain_user_id === uid || myTeamIds?.has(t.id)");
    expect(page).toContain('.from("league_team_players")');
  });
});
