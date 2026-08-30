/**
 * Postponing and voiding a league fixture.
 *
 * `league_fixture_status` has been ('scheduled','played','postponed','void')
 * since migration 20260617211958 — the very first league migration — and
 * nothing in the application has ever written the last two. A fixture could
 * only ever be scheduled or played, so a washed-out matchday had no
 * representation at all: the organizer could invent a result or leave the
 * fixture hanging forever.
 *
 * The same "the value exists, nothing writes it" fault as scheduled_at on
 * tournaments and is_recruiting on clubs.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const sql = read("supabase/migrations/20260831080000_league_fixture_postponement.sql");
const fns = read("src/lib/league-postponement.functions.ts");
const ui = read("src/components/leagues/PostponeRequest.tsx");

function fnBody(src: string, name: string): string {
  const start = src.indexOf(`export const ${name} =`);
  expect(start).toBeGreaterThan(-1);
  const after = src.slice(start + 10);
  const end = after.indexOf("\nexport const ");
  return end === -1 ? after : after.slice(0, end);
}

describe("the enum values that were never written", () => {
  it("postponed and void have existed since the first league migration", () => {
    const first = read("supabase/migrations/20260617211958_eb330809-d3ed-41fe-87b9-cdebddbacb66.sql");
    expect(first).toContain(
      "CREATE TYPE public.league_fixture_status AS ENUM ('scheduled','played','postponed','void')",
    );
  });

  it("something finally writes both", () => {
    expect(fns).toContain('patch.status = "postponed";');
    expect(fns).toContain('status: "void"');
  });

  it("standings already ignore them, so no recompute is needed", () => {
    const standings = read(
      "supabase/migrations/20260618005400_e6ddaa28-8ef6-4bbd-95d6-b9220581006e.sql",
    );
    expect(standings).toContain("FILTER (WHERE f.status='played')");
  });
});

describe("the request — a captain asks", () => {
  it("only the two captains can ask", () => {
    expect(sql).toContain("Only the two captains can ask for a postponement");
    expect(sql).toContain("public.is_league_team_captain(_home, auth.uid())");
  });

  it("needs a reason", () => {
    expect(sql).toContain("Say why the match needs to move");
  });

  it("refuses a second request while one is open", () => {
    expect(sql).toContain("A postponement request is already with the organizer");
  });

  it("refuses on a match that has already been played or voided", () => {
    expect(sql).toContain("Only a scheduled fixture can be postponed");
  });

  it("is a SECURITY DEFINER RPC, because a captain cannot update a fixture", () => {
    expect(sql).toContain("CREATE OR REPLACE FUNCTION public.request_league_fixture_postponement");
    expect(sql).toContain("SECURITY DEFINER");
    expect(sql).toContain("REVOKE EXECUTE ON FUNCTION public.request_league_fixture_postponement");
  });
});

describe("the decision — the organizer answers", () => {
  const body = fnBody(fns, "decidePostponement");

  it("is the organizer's alone", () => {
    expect(fns).toContain("POSTPONE_ORGANIZER_ONLY_MESSAGE");
    expect(body).toContain("await assertOrganizer(supabase, userId, fx);");
  });

  it("refuses when there is no open request", () => {
    expect(body).toContain("There is no open postponement request on this fixture.");
  });

  it("approval clears the kick-off, so the squad lock cannot fire on a date that will not happen", () => {
    expect(body).toContain("patch.scheduled_at = null;");
    expect(body).toContain("patch.home_squad_locked_at = null;");
    expect(body).toContain("patch.away_squad_locked_at = null;");
  });

  it("declining leaves the fixture exactly as it was", () => {
    expect(body).toContain('postpone_decision: data.approve ? "approved" : "declined"');
    expect(body).toContain("status: data.approve ? \"postponed\" : fx.status");
  });

  it("tells each captain, at their own Team HQ", () => {
    expect(body).toContain("[fx.homeCaptain, fx.homeTeamId]");
    expect(body).toContain("[fx.awayCaptain, fx.awayTeamId]");
  });
});

describe("rescheduling", () => {
  it("a postponed fixture given a new kick-off becomes scheduled again", () => {
    // Otherwise it would sit at 'postponed' with a date on it and drop out of
    // the standings forever.
    expect(sql).toContain("BEFORE UPDATE OF scheduled_at ON public.league_fixtures");
    expect(sql).toContain("NEW.status := 'scheduled';");
  });

  it("a new kick-off reopens both squads — a new deadline is a new deadline", () => {
    expect(sql).toContain("NEW.home_squad_locked_at := NULL;");
    expect(sql).toContain("NEW.away_squad_locked_at := NULL;");
  });

  it("clears the request so the fixture does not look disputed forever", () => {
    expect(sql).toContain("NEW.postpone_requested_at := NULL;");
    expect(sql).toContain("NEW.postpone_decision := NULL;");
  });

  it("only fires when the date actually changes", () => {
    expect(sql).toContain("NEW.scheduled_at IS DISTINCT FROM OLD.scheduled_at");
  });
});

describe("voiding", () => {
  const body = fnBody(fns, "voidFixture");

  it("is the organizer's ruling, not a request", () => {
    expect(body).toContain("await assertOrganizer(supabase, userId, fx);");
    expect(sql).not.toContain("void_requested_by");
  });

  it("needs a reason and keeps it", () => {
    expect(body).toContain("void_reason: data.reason");
    expect(sql).toContain("void_reason text CHECK");
  });

  it("clears the scoreline, so no sheet argues with a match that never counted", () => {
    expect(body).toContain("home_score: null");
    expect(body).toContain("away_score: null");
  });

  it("is audited", () => {
    expect(body).toContain('action: "league.fixture_voided"');
  });
});

describe("the surfaces", () => {
  it("a captain can ask from Team HQ", () => {
    const hq = read("src/routes/leagues_.$leagueId.team.$teamId.tsx");
    expect(hq).toContain("<PostponeRequest");
    expect(hq).toContain("canRequest={team.captain_user_id === uid}");
    expect(hq).toContain("canDecide={false}");
  });

  it("the organizer decides from the console", () => {
    const console_ = read("src/routes/leagues.$leagueId.console.tsx");
    expect(console_).toContain("<PostponeRequest");
    expect(console_).toContain("canDecide");
    expect(console_).toContain("postpone_requested_at, postpone_reason, postpone_decision");
  });

  it("says what a postponed or voided fixture means, rather than showing a bare status", () => {
    expect(ui).toContain("Postponed — awaiting a new date");
    expect(ui).toContain("Void — does not count");
  });

  it("a declined request is not silently forgotten", () => {
    expect(ui).toContain("requested and declined — this match is still on");
  });

  it("will not send an empty reason", () => {
    expect(ui).toContain("disabled={note.trim().length < 2 || ask.isPending}");
  });
});
