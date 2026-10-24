/**
 * 022 / lane LG / T035 — FR-042 the flex steps that were missing.
 *
 * A flex season had no way to move a match that both players agreed to move,
 * and no way to record a walkover at all — so a no-show either vanished (the
 * match stayed "accepted" forever and neither player's record showed it) or was
 * forced through the score-report HUD as a 0-0 set the rules reject. Both gaps
 * are closed here, plus the two things a season close owes the players: frozen
 * standings and an honours podium.
 *
 * What this file proves (source-level, because a server function cannot be
 * exercised without a live session — the DB half of the walkover and the
 * standings trigger is covered by the flex PGlite suites):
 *
 *  1. rescheduleFlexMatch — a participant may propose a new time; the OTHER
 *     side agreeing (submitting the SAME new time) is what applies it. Nobody
 *     can move a match alone, a locked match cannot be moved at all, the past
 *     cannot be scheduled, and the cap is 2 reschedules. Every applied move
 *     keeps the previous time in an audit row, so history is not overwritten.
 *  2. reportFlexWalkover — only the side that has a scan (i.e. was physically
 *     present) may report, and only in its own favour; the claim becomes a
 *     pending_confirm result the opponent can dispute for 48 h and staff can
 *     confirm. A walkover is recorded with zero sets, because no sets were
 *     played.
 *  3. closeFlexSeason — writes a podium per division (not just one overall
 *     champion), through the service client (RLS grants authenticated SELECT
 *     only, so the old insert could never have landed), and the season freeze
 *     stops any later result from moving standings after the podium exists.
 *
 * Evidence class: LOCAL_TESTED. Not LIVE_DB_PROVEN.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const FLEX = "src/lib/flex-leagues.functions.ts";
const flex = readFileSync(FLEX, "utf8");

const ADMIN_PAGE = "src/routes/admin.leagues.$leagueId.tsx";
const adminPage = readFileSync(ADMIN_PAGE, "utf8");

const MATCH_ROUTE = "src/routes/flexmatch.$leagueId.$matchId.tsx";
const matchRoute = readFileSync(MATCH_ROUTE, "utf8");

/** The celebrations table grants authenticated SELECT only — writes are service-role. */
const CELEBRATIONS_GRANT = "GRANT SELECT ON public.league_season_celebrations TO authenticated";

/** Body of one `export const <name> = createServerFn(...)` declaration. */
function fnBody(name: string): string {
  const start = flex.indexOf(`export const ${name} = createServerFn`);
  expect(start, `export const ${name} is missing from ${FLEX}`).toBeGreaterThan(-1);
  const rest = flex.slice(start + 10);
  const end = rest.search(/\nexport (const|async function|function) /);
  return end === -1 ? rest : rest.slice(0, end);
}

describe("T035 rescheduleFlexMatch — both players agree, history kept, capped", () => {
  const body = fnBody("rescheduleFlexMatch");

  it("exists as an authenticated server function", () => {
    expect(body).toContain(".middleware([requireSupabaseAuth])");
    expect(body).toMatch(/createServerFn\(\{\s*method:\s*"POST"/);
  });

  it("takes a match id and a new time, and validates both", () => {
    expect(body).toMatch(/match_id:\s*z\.string\(\)\.uuid\(\)/);
    expect(body).toMatch(/scheduled_at:\s*z\.string\(\)\.datetime\(\)/);
  });

  it("only a participant of the match may reschedule it", () => {
    expect(body).toContain("not_participant");
    expect(body).toContain("loadMatchAndAssertOpponent");
  });

  it("refuses a match that is already past proposal/acceptance", () => {
    // attended / reported / confirmed / disputed / void are all locked.
    expect(body).toMatch(/match_locked/);
    expect(body).toMatch(/match\.status !== "proposed"/);
    expect(body).toMatch(/match\.status !== "accepted"/);
  });

  it("will not schedule into the past", () => {
    expect(body).toMatch(/scheduled_at_must_be_future|scheduled_at_in_past/);
    expect(body).toMatch(/Date\.now\(\)/);
  });

  it("caps a match at two reschedules and says so", () => {
    expect(flex).toMatch(/export const FLEX_MAX_RESCHEDULES\s*=\s*2/);
    expect(body).toContain("FLEX_MAX_RESCHEDULES");
    expect(body).toMatch(/reschedule_cap_reached/);
  });

  it("applies only when the OTHER side submits the same new time", () => {
    // Agreement is two independent submissions of the same instant. A caller
    // who proposed the pending time cannot also be the one who agrees to it,
    // and a different time is a counter-proposal, never a silent override.
    expect(body).toMatch(/proposed_by/);
    expect(body).toMatch(/proposed_scheduled_at/);
    expect(body).toMatch(/getTime\(\)/);
    expect(body).toMatch(/reschedule_index/);
  });

  it("keeps the previous time in the audit row instead of overwriting it", () => {
    expect(body).toContain("RESCHEDULE_APPLIED_ACTION");
    expect(body).toMatch(/before:\s*\{[^}]*scheduled_at/);
    expect(body).toMatch(/after:\s*\{[^}]*scheduled_at/);
    // W4: the ledger row is written by a CHECKED insert (writeAdminAudit swallows failures).
    expect(body).toMatch(/insertRescheduleAudit/);
    // The action name itself, so a rename cannot silently orphan the history.
    expect(flex).toMatch(/RESCHEDULE_APPLIED_ACTION = "league\.flex_match_rescheduled"/);
  });

  it("writes the new time through the service client, not the caller's RLS client", () => {
    // guard_flex_match_update treats scheduled_at as a protected field: a
    // client UPDATE that changes it raises flex_match_protected_fields. The
    // server function is the authority (participant + state + window checks),
    // so it writes through the documented service-role bypass.
    expect(body).toContain("supabaseAdmin");
    expect(body).toMatch(/from\("flex_matches"\)[\s\S]{0,400}update\(\{[^}]*scheduled_at/);
  });

  it("tells the other side a reschedule is waiting on them", () => {
    expect(body).toMatch(/notifySafe/);
    expect(body).toMatch(/flex_match_reschedule/);
  });
});

describe("T035 reportFlexWalkover — present side reports, opponent may dispute", () => {
  const body = fnBody("reportFlexWalkover");

  it("exists as an authenticated server function", () => {
    expect(body).toContain(".middleware([requireSupabaseAuth])");
  });

  it("takes a match, the side that won, and an optional note", () => {
    expect(body).toMatch(/match_id:\s*z\.string\(\)\.uuid\(\)/);
    expect(body).toMatch(/winner_side:\s*z\.enum\(\["a",\s*"b"\]\)/);
    expect(body).toMatch(/note:\s*z\.string\(\)\.trim\(\)/);
  });

  it("requires the QR evidence that the reporter was present", () => {
    // The claim is "I was there, they were not". Without the reporter's own
    // scan that claim is unfalsifiable, so the server refuses it.
    expect(body).toMatch(/walkover_scan_required/);
    expect(body).toMatch(/side_a_scanned_at/);
    expect(body).toMatch(/side_b_scanned_at/);
  });

  it("only lets the side that showed up win the walkover", () => {
    // A reporter who was present cannot report the absent side as the winner:
    // the winner of a walkover is by definition the side that turned up.
    expect(body).toMatch(/walkover_winner_must_be_present_side/);
  });

  it("refuses a match that is not accepted or attended", () => {
    expect(body).toMatch(/match_locked/);
    expect(body).toMatch(/match\.status !== "accepted"/);
    expect(body).toMatch(/match\.status !== "attended"/);
  });

  it("records a walkover result with no sets, pending the opponent", () => {
    expect(body).toMatch(/from\("flex_match_results"\)[\s\S]{0,500}insert\(/);
    expect(body).toContain("FLEX_WALKOVER_FORMAT");
    expect(body).toMatch(/sets:\s*\[\]/);
    expect(body).toMatch(/status:\s*"pending_confirm"/);
    expect(body).toMatch(/reported_by:\s*userId/);
    // The marker is the literal the standings trigger and the dispute window
    // both branch on, so it is pinned here rather than left to drift.
    expect(flex).toMatch(/FLEX_WALKOVER_FORMAT = "walkover"/);
  });

  it("moves the match to reported through the service client", () => {
    // guard_flex_match_update only allows attended -> reported. A walkover is
    // by definition a match that never reached 'attended' (one side never
    // scanned), so the lifecycle write goes through the service role.
    expect(body).toContain("supabaseAdmin");
    expect(body).toMatch(/from\("flex_matches"\)[\s\S]{0,300}status:\s*"reported"/);
  });

  it("notifies the opponent and audits the report", () => {
    expect(body).toMatch(/notifySafe/);
    expect(body).toMatch(/league\.flex_match_walkover_reported/);
    expect(body).toMatch(/writeAdminAudit/);
  });
});

describe("T035 the walkover dispute window is 48 h", () => {
  const body = fnBody("disputeFlexResult");

  it("refuses a walkover dispute once the window has closed", () => {
    expect(body).toMatch(/walkover_dispute_window_closed/);
    expect(body).toMatch(/match_format/);
    expect(body).toMatch(/reported_at/);
  });

  it("still lets the opponent dispute inside the window", () => {
    // The refusal is a window, not a blanket ban: inside 48 h the ordinary
    // dispute path (counter-score, organizer resolution) is untouched.
    expect(body).toMatch(/not_disputable/);
    expect(body).toMatch(/status:\s*"disputed"/);
  });
});

describe("T035 staff can confirm a walkover", () => {
  it("the shared finalize authority accepts a zero-set walkover", () => {
    // finalizeFlexMatchResult runs validateReportedWinner, which rejects an
    // empty set list ("Add at least one set"). A walkover has no sets by
    // definition, so the walkover format must bypass the set check while the
    // ordinary score check stays exactly as strict as it was.
    const body = flex.slice(
      flex.indexOf("export async function finalizeFlexMatchResult"),
      flex.indexOf("export const acceptFlexMatch"),
    );
    expect(body).toMatch(/walkover/);
    expect(body).toMatch(/validateReportedWinner/);
    expect(body).toMatch(/walkover_has_no_sets/);
  });

  it("the auto-confirm runner settles a walkover nobody disputed", () => {
    // 48 h with no dispute -> the result auto-confirms, the standings trigger
    // fires, and the match stops being 'reported'. Unchanged behaviour, but it
    // is what makes the walkover window real rather than advisory.
    const body = flex.slice(
      flex.indexOf("export async function runAutoConfirmStaleFlexResults"),
      flex.indexOf("export const listFlexDisputesAdmin"),
    );
    expect(body).toMatch(/48 \* 60 \* 60 \* 1000/);
    expect(body).toMatch(/status:\s*"confirmed"/);
  });
});

/**
 * The podium and the freeze live in the shared close engine (runFlexSeasonClose, C3-E1). The
 * closeFlexSeason server function now only checks the caller and hands off, so the engine body is
 * the one that must write the podium.
 */
function engineBody(): string {
  const start = flex.indexOf("export async function runFlexSeasonClose(");
  expect(start, `runFlexSeasonClose is missing from ${FLEX}`).toBeGreaterThan(-1);
  const rest = flex.slice(start + 10);
  const end = rest.search(/\nexport (const|async function|function) /);
  return end === -1 ? rest : rest.slice(0, end);
}

describe("T035 closeFlexSeason freezes the season and writes the podium", () => {
  const body = engineBody();

  it("writes a podium per division, not one overall champion", () => {
    // Three ranks per division: 1st becomes the champion row, 2nd and 3rd are
    // recorded with their rank in the payload (the celebrations CHECK has no
    // runner_up / third kind, and the depth belongs in the payload anyway).
    expect(body).toMatch(/for \(const \[divisionId, list\] of byDiv\)/);
    expect(body).toMatch(/slice\(0, FLEX_PODIUM_DEPTH\)/);
    expect(flex).toMatch(/FLEX_PODIUM_DEPTH = 3/);
    expect(body).toMatch(/rank: i \+ 1/);
    expect(body).toMatch(/kind: p\.rank === 1 \? "champion" : "season_complete"/);
    expect(body).toMatch(/rank: p\.rank/);
  });

  it("writes the podium through the service client", () => {
    expect(body).toContain("supabaseAdmin");
    expect(body).toMatch(/league_season_celebrations/);
  });

  it("freezes the season so a later result cannot move standings", () => {
    // A completed season's podium is final. Without this a player could still
    // report a result afterwards and the trigger would re-tally standings that
    // the Finals draw was already seeded from.
    for (const fn of ["reportFlexResult", "confirmFlexResult", "disputeFlexResult", "reportFlexWalkover"]) {
      expect(fnBody(fn), `${fn} must refuse a completed season`).toContain("assertFlexSeasonOpen");
    }
    // And the helper really is the freeze, not a no-op.
    expect(flex).toMatch(/status === "completed"\)\s*throw new Error\("season_closed"\)/);
  });

  it("keeps the close idempotent", () => {
    expect(body).toMatch(/alreadyClosed/);
  });
});

describe("T035 the organizer's flex close and the league archive are reachable", () => {
  it("the season row wires the flex close through the shared close path", () => {
    expect(adminPage).toContain("const closeFlex = useServerFn(closeFlexSeason)");
    expect(adminPage).toMatch(/const close = isFlex \? closeFlex : closeTeam/);
    expect(adminPage).toMatch(/closeFn: close/);
    expect(adminPage).toMatch(/onClick=\{\(\) => closeMut\.mutate\(\)\}/);
  });

  it("the league archive is reachable from the same page through the lifecycle server function", () => {
    // Moved from the retired adminArchiveLeague handler (commit 57bec5490 replaced it with the
    // audited lifecycle action). The real path: the archive button sends league.archive to the
    // staffManageLifecycle server function, which runs the guarded, audited RPC.
    expect(adminPage).toContain("useServerFn(staffManageLifecycle)");
    expect(adminPage).toMatch(/mutationFn: \(action: "league\.hide" \| "league\.show" \| "league\.archive"\) =>\s*manage\(\{ data: \{ action, targetId: league\.id \} \}\)/);
    expect(adminPage).toMatch(/onClick=\{\(\) => lifecycle\.mutate\("league\.archive"\)\}/);
  });
});

describe("T035 the new flex steps are reachable from the match card", () => {
  it("imports both new server functions", () => {
    expect(matchRoute).toMatch(/import\s*\{[^}]*rescheduleFlexMatch[^}]*\}\s*from\s*"@\/lib\/flex-leagues\.functions"/);
    expect(matchRoute).toMatch(/import\s*\{[^}]*reportFlexWalkover[^}]*\}\s*from\s*"@\/lib\/flex-leagues\.functions"/);
  });

  it("wires them through useServerFn", () => {
    expect(matchRoute).toContain("useServerFn(rescheduleFlexMatch)");
    expect(matchRoute).toContain("useServerFn(reportFlexWalkover)");
  });

  it("shows a reschedule control while the match is still movable", () => {
    expect(matchRoute).toMatch(/data-testid="flex-reschedule"/);
    expect(matchRoute).toMatch(/data-testid="flex-walkover"/);
  });
});

describe("T035 the podium write is legal against the shipped grants", () => {
  it("celebrations grant authenticated SELECT only, so a client insert would fail", () => {
    // Proven from the migration text rather than asserted: this is why the
    // podium write uses the service client.
    const migration = readFileSync(
      "supabase/migrations/20260623122645_0044dda5-9c6c-491e-bb29-7af0f2bd8093.sql",
      "utf8",
    );
    expect(migration).toContain(CELEBRATIONS_GRANT);
    expect(migration).toMatch(/kind\s+text NOT NULL CHECK \(kind IN \('season_complete','champion','promotion'\)\)/);
  });
});
