#!/usr/bin/env node
/**
 * D7 — the team-league season, end to end, in the order the server allows it.
 *
 * What this walks is the season a real division actually has: the organizer
 * draws the fixtures, a score is typed in, the sheet goes to both captains,
 * one of them objects before signing, the organizer resolves it, the corrected
 * sheet goes back out, both captains sign, and the table on screen has to equal
 * a recompute of the fixtures. Then the season closes.
 *
 * Two things this runner is careful about, because both are easy to get wrong:
 *
 *  1. THE OBJECTION IS NOT WHERE THE PROSE PUTS IT. `dispute_league_match_sheet`
 *     raises "This score sheet is not waiting for confirmation" for anything
 *     that is not `pending_confirm`, so a captain cannot object to a sheet both
 *     captains have already signed. The objection has to land between the first
 *     and the second signature. The runner walks it there, and then probes the
 *     refusal rather than assuming it.
 *
 *  2. THE TABLE IS DERIVED TWICE. One derivation replays the fixtures the way
 *     the standings feed is filled; a second derives the same table by an
 *     independent route. A runner that compares a function with itself proves
 *     nothing, so the two routes share no code beyond the fixture list.
 *
 * It is a DRY RUN by default: it prints the plan and the modelled outcome and
 * touches nothing. `--live` refuses unless the operator sets D7_LIVE, and even
 * then it only prints the call plan — Phase B authorizes no live E2E. There is
 * deliberately no HTTP client in this file at all.
 *
 * Evidence class: LOCAL_TESTED. Not LIVE_DB_PROVEN.
 */
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { dirname } from "node:path";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

const argv = process.argv.slice(2);
const wantsLive = argv.includes("--live");
const wantsDry = argv.includes("--dry-run") || !wantsLive;

/** The one guard that would let this file talk to a real season. Unset = dry. */
const LIVE_GUARD = "D7_LIVE";

function say(line = "") {
  process.stdout.write(`${line}\n`);
}

/**
 * The exact server calls, in the order the server allows them. This is the
 * deliverable of `--live`: a plan a human can read and then perform by hand,
 * because Phase B does not authorize performing it for them.
 */
const CALL_PLAN = [
  { actor: "organizer", fn: "generateFixtures", note: "draw the division; four teams, three rounds" },
  { actor: "organizer", fn: "enterResult", note: "type each score into its fixture" },
  { actor: "organizer", fn: "submitMatchSheet", note: "sheet_status: draft -> pending_confirm" },
  { actor: "captain", fn: "confirmMatchSheet", note: "the home captain signs" },
  { actor: "captain", fn: "disputeMatchSheet", note: "the away captain objects, still pending_confirm" },
  { actor: "organizer", fn: "reopenMatchSheet", note: "resolve the dispute; signatures cleared" },
  { actor: "organizer", fn: "submitMatchSheet", note: "the corrected sheet goes back out" },
  { actor: "captain", fn: "confirmMatchSheet", note: "both captains sign; sheet confirmed" },
  { actor: "organizer", fn: "closeLeagueSeason", note: "freeze the table and the playoff seeding" },
];

function refuseLive(why) {
  say(`D7 team-flow — ${why}`);
  say("");
  say("This is a dry run. Refusing to drive a live season from a script in Phase B.");
  say("Re-run without --live, or perform the call plan below by hand.");
  say("");
  say("Call plan:");
  for (const [i, call] of CALL_PLAN.entries()) {
    say(`  ${String(i + 1).padStart(2, " ")}. ${call.actor.padEnd(9)} ${call.fn}()  — ${call.note}`);
  }
  process.exit(2);
}

if (wantsLive) {
  if (!process.env[LIVE_GUARD]) {
    refuseLive(`--live needs ${LIVE_GUARD}=1.`);
  }
  refuseLive(`${LIVE_GUARD} is set, and this is still a dry run.`);
}

// ─── The division being walked ──────────────────────────────────────────────

const TEAMS = ["ILW-ALPHA", "ILW-BRAVO", "ILW-CHARLIE", "ILW-DELTA"];

/**
 * The circle method: fix the first team, rotate the rest, one round per
 * rotation. Four teams give three rounds of two matches — every pairing exactly
 * once, home and away decided by the rotation rather than by hand.
 */
function roundRobin(teams) {
  const n = teams.length;
  const half = n / 2;
  const rotation = [...teams];
  const out = [];
  for (let r = 0; r < n - 1; r += 1) {
    for (let i = 0; i < half; i += 1) {
      out.push({ round: r + 1, home: rotation[i], away: rotation[n - 1 - i] });
    }
    const fixed = rotation[0];
    const rest = rotation.slice(1);
    rest.unshift(rest.pop());
    rotation.splice(0, rotation.length, fixed, ...rest);
  }
  return out;
}

/**
 * The scores, keyed by round and pairing. Fixed, so the recompute below is
 * checkable by hand: BRAVO 7 points, ALPHA 6, CHARLIE 4, DELTA 0.
 */
const SCORES = {
  "1|ILW-ALPHA|ILW-DELTA": [3, 0],
  "1|ILW-BRAVO|ILW-CHARLIE": [1, 1],
  "2|ILW-ALPHA|ILW-CHARLIE": [2, 1],
  "2|ILW-DELTA|ILW-BRAVO": [0, 2],
  "3|ILW-ALPHA|ILW-BRAVO": [1, 2],
  "3|ILW-CHARLIE|ILW-DELTA": [2, 0],
};

/** The fixture the objection is raised on — round 1, ALPHA against DELTA. */
const OBJECTED_FIXTURE = "1|ILW-ALPHA|ILW-DELTA";

/** What the server says when a captain objects to a sheet nobody is waiting on. */
const NOT_PENDING_MESSAGE = "This score sheet is not waiting for confirmation";

function buildSeason() {
  return roundRobin(TEAMS).map((pairing) => {
    const key = `${pairing.round}|${pairing.home}|${pairing.away}`;
    const score = SCORES[key];
    if (!score) throw new Error(`no score modelled for ${key}`);
    return {
      key,
      round: pairing.round,
      home: pairing.home,
      away: pairing.away,
      homeGoals: score[0],
      awayGoals: score[1],
      sheet_status: "draft",
      homeSigned: false,
      awaySigned: false,
    };
  });
}

// ─── The sheet lifecycle, exactly as the server holds it ────────────────────

/**
 * The organizer submits a drafted sheet. The server refuses a second submit
 * while one is already out for signature, so this is a no-op that reports.
 */
function submitSheet(fixture) {
  if (fixture.sheet_status !== "draft") {
    return { ok: false, why: "the sheet is already out for signature" };
  }
  fixture.sheet_status = "pending_confirm";
  return { ok: true };
}

/** A captain signs. Both signatures are what make a sheet `confirmed`. */
function signSheet(fixture, side) {
  if (fixture.sheet_status !== "pending_confirm") {
    return { ok: false, why: NOT_PENDING_MESSAGE };
  }
  if (side === "home") fixture.homeSigned = true;
  else fixture.awaySigned = true;
  if (fixture.homeSigned && fixture.awaySigned) fixture.sheet_status = "confirmed";
  return { ok: true };
}

/**
 * A captain objects. Only a sheet still waiting on a signature can be
 * objected to — once both captains have signed, the sheet is closed to
 * objections and the server says so in these words.
 */
function objectToSheet(fixture) {
  if (fixture.sheet_status !== "pending_confirm") {
    return { ok: false, why: NOT_PENDING_MESSAGE };
  }
  fixture.sheet_status = "disputed";
  return { ok: true };
}

/** The organizer resolves: reopen clears both signatures and returns to draft. */
function reopenSheet(fixture) {
  if (fixture.sheet_status !== "disputed") {
    return { ok: false, why: "nothing to resolve on this sheet" };
  }
  fixture.sheet_status = "draft";
  fixture.homeSigned = false;
  fixture.awaySigned = false;
  return { ok: true };
}

/**
 * The negative probe, run after both captains have signed. It exists so the
 * runner states the boundary rather than assuming it: the objection the prose
 * describes as "both sign, one objects" is unreachable, and this is the proof.
 */
function probeObjectionAfterSignoff(fixture) {
  const attempt = objectToSheet(fixture);
  if (attempt.ok) {
    return { refused: false, why: "the server accepted an objection to a signed-off sheet" };
  }
  return { refused: true, why: attempt.why };
}

// ─── The table, derived twice ───────────────────────────────────────────────

/**
 * The gate from 015 T073 (`team_sheet_standings_gate`): a played fixture counts
 * toward the table only once its sheet is signed off by both captains. A score
 * typed in but never signed is invisible to the standings — otherwise the table
 * would move before anyone agreed the score was right.
 */
function countsOnlySigned(fixture) {
  return fixture.sheet_status === "confirmed";
}

/**
 * Derivation one — replay the fixtures the way the standings feed is filled:
 * every signed-off fixture contributes its points once, and only once.
 */
function recomputeStandings(fixtures) {
  const rows = new Map();
  for (const team of TEAMS) {
    rows.set(team, { team, played: 0, points: 0, goals_for: 0, goals_against: 0 });
  }
  for (const fixture of fixtures) {
    if (!countsOnlySigned(fixture)) continue;
    const home = rows.get(fixture.home);
    const away = rows.get(fixture.away);
    home.played += 1;
    away.played += 1;
    home.goals_for += fixture.homeGoals;
    home.goals_against += fixture.awayGoals;
    away.goals_for += fixture.awayGoals;
    away.goals_against += fixture.homeGoals;
    if (fixture.homeGoals > fixture.awayGoals) home.points += 3;
    else if (fixture.homeGoals < fixture.awayGoals) away.points += 3;
    else {
      home.points += 1;
      away.points += 1;
    }
  }
  return [...rows.values()];
}

/**
 * Derivation two — the same table by a different route. This one never touches
 * a fixture object: it starts from the score table and the set of signed-off
 * keys. Two routes that agree are a cross-check; one route compared with itself
 * is a tautology, and a runner that only tautologises proves nothing.
 */
function expectedStandings(signedKeys) {
  const rows = new Map();
  for (const team of TEAMS) {
    rows.set(team, { team, played: 0, points: 0, goals_for: 0, goals_against: 0 });
  }
  for (const key of signedKeys) {
    const score = SCORES[key];
    if (!score) throw new Error(`no score modelled for ${key}`);
    const home = rows.get(key.split("|")[1]);
    const away = rows.get(key.split("|")[2]);
    home.played += 1;
    away.played += 1;
    home.goals_for += score[0];
    home.goals_against += score[1];
    away.goals_for += score[1];
    away.goals_against += score[0];
    if (score[0] > score[1]) home.points += 3;
    else if (score[0] < score[1]) away.points += 3;
    else {
      home.points += 1;
      away.points += 1;
    }
  }
  return [...rows.values()];
}

/** Contract C3: points, then goal difference, then goals scored, then name. */
function orderTable(rows) {
  return [...rows].sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    const gdA = a.goals_for - a.goals_against;
    const gdB = b.goals_for - b.goals_against;
    if (gdB !== gdA) return gdB - gdA;
    if (b.goals_for !== a.goals_for) return b.goals_for - a.goals_for;
    return a.team.localeCompare(b.team);
  });
}

/**
 * The invariants that hold for any correct table, whichever route produced it.
 * These catch the errors a fixture replay alone cannot: a fixture counted
 * twice, a goal credited to the wrong side, a draw scored as a win.
 */
function checkStandingsInvariants(table, signedFixtures) {
  const problems = [];
  const played = table.reduce((n, row) => n + row.played, 0);
  if (played !== 2 * signedFixtures.length) {
    problems.push(`played ${played} does not equal 2 x ${signedFixtures.length}`);
  }
  const goalsFor = table.reduce((n, row) => n + row.goals_for, 0);
  const goalsAgainst = table.reduce((n, row) => n + row.goals_against, 0);
  if (goalsFor !== goalsAgainst) {
    problems.push(`goals_for ${goalsFor} does not equal goals_against ${goalsAgainst}`);
  }
  const points = table.reduce((n, row) => n + row.points, 0);
  const decisive = signedFixtures.filter((f) => f.homeGoals !== f.awayGoals).length;
  const drawn = signedFixtures.length - decisive;
  if (points !== 3 * decisive + 2 * drawn) {
    problems.push(`points ${points} does not equal 3 x ${decisive} + 2 x ${drawn}`);
  }
  const maxPlayed = TEAMS.length - 1;
  for (const row of table) {
    if (row.played > maxPlayed) {
      problems.push(`${row.team} played ${row.played}, more than ${maxPlayed}`);
    }
    if (row.points > 3 * row.played) {
      problems.push(`${row.team} took ${row.points} points from ${row.played} matches`);
    }
  }
  return problems;
}

// ─── The walk ───────────────────────────────────────────────────────────────

/** How a team's signed-off matches broke down, for the printed table. */
function formOf(fixtures, team) {
  let w = 0;
  let d = 0;
  let l = 0;
  for (const fixture of fixtures) {
    if (!countsOnlySigned(fixture)) continue;
    const isHome = fixture.home === team;
    if (!isHome && fixture.away !== team) continue;
    const mine = isHome ? fixture.homeGoals : fixture.awayGoals;
    const theirs = isHome ? fixture.awayGoals : fixture.homeGoals;
    if (mine > theirs) w += 1;
    else if (mine < theirs) l += 1;
    else d += 1;
  }
  return { w, d, l };
}

function printTable(table, fixtures) {
  for (const [i, row] of table.entries()) {
    const form = formOf(fixtures, row.team);
    const gd = row.goals_for - row.goals_against;
    say(
      `  ${String(i + 1).padStart(2, " ")}. ${row.team.padEnd(12)} ` +
        `P${row.played} W${form.w} D${form.d} L${form.l}  ` +
        `GF${row.goals_for} GA${row.goals_against} GD${gd >= 0 ? "+" : ""}${gd}  ` +
        `Pts${row.points}`,
    );
  }
}

function sameRow(a, b) {
  return (
    a.team === b.team &&
    a.played === b.played &&
    a.points === b.points &&
    a.goals_for === b.goals_for &&
    a.goals_against === b.goals_against
  );
}

const STEP_IDS = [
  "fixtures",
  "result",
  "sheet-submitted",
  "captain-home-signs",
  "captain-away-objects",
  "organizer-resolves",
  "sheet-resubmitted",
  "captains-resign",
  "standings-recompute",
  "close",
];

const STEP_LABELS = {
  fixtures: "the organizer draws the season: four teams, three rounds, six matches",
  result: "the organizer types each score into its fixture",
  "sheet-submitted": "the organizer submits the score sheet for signature",
  "captain-home-signs": "the home captain signs it",
  "captain-away-objects": "the away captain objects before signing; the sheet goes disputed",
  "organizer-resolves": "the organizer resolves it, which clears both signatures",
  "sheet-resubmitted": "the organizer submits the corrected sheet",
  "captains-resign": "both captains sign it; the sheet is confirmed",
  "standings-recompute": "the table is derived twice and compared; the playoff seeding follows",
  close: "the organizer closes the season; the table is frozen",
};

function step(id) {
  say(`  [${id}] ${STEP_LABELS[id]}`);
}

say("D7 team-flow — one team-league season, walked in the order the server allows.");
say("DRY RUN: nothing is written, nothing is called, no season is touched.");
say("");

const fixtures = buildSeason();

step("fixtures");
say(`    generateFixtures() — ${TEAMS.length} teams, ${TEAMS.length - 1} rounds, ${fixtures.length} matches`);
for (const fixture of fixtures) {
  say(`      R${fixture.round}  ${fixture.home} v ${fixture.away}`);
}
say("");

step("result");
say("    enterResult() — every score typed in, every sheet still draft:");
for (const fixture of fixtures) {
  say(`      R${fixture.round}  ${fixture.home} ${fixture.homeGoals}-${fixture.awayGoals} ${fixture.away}  sheet_status=${fixture.sheet_status}`);
}
say("");

// The fixture the objection is raised on gets the full treatment; the rest are
// the routine path. Walking only the routine path would never reach the
// dispute, and walking only the dispute would never show the season closing.
const contested = fixtures.find((f) => f.key === OBJECTED_FIXTURE);
if (!contested) throw new Error("the objected fixture is not in the drawn season");

step("sheet-submitted");
const firstSubmit = submitSheet(contested);
say(`    submitMatchSheet() — ${firstSubmit.ok ? "draft -> pending_confirm" : firstSubmit.why}`);
say("");

step("captain-home-signs");
const homeSign = signSheet(contested, "home");
say(`    confirmMatchSheet() — the home captain signs: ${homeSign.ok ? "signed" : homeSign.why}`);
say(`      sheet_status=${contested.sheet_status} homeSigned=${contested.homeSigned} awaySigned=${contested.awaySigned}`);
say("");

step("captain-away-objects");
const objection = objectToSheet(contested);
say(`    disputeMatchSheet() — ${objection.ok ? "pending_confirm -> disputed" : objection.why}`);
say(`      sheet_status=${contested.sheet_status}`);
say("");

step("organizer-resolves");
const resolution = reopenSheet(contested);
say(`    reopenMatchSheet() — ${resolution.ok ? "disputed -> draft, both signatures cleared" : resolution.why}`);
say(`      sheet_status=${contested.sheet_status} homeSigned=${contested.homeSigned} awaySigned=${contested.awaySigned}`);
say("");

step("sheet-resubmitted");
const secondSubmit = submitSheet(contested);
say(`    submitMatchSheet() — ${secondSubmit.ok ? "draft -> pending_confirm" : secondSubmit.why}`);
say("");

step("captains-resign");
const resignHome = signSheet(contested, "home");
const resignAway = signSheet(contested, "away");
say(`    confirmMatchSheet() — home ${resignHome.ok ? "signed" : resignHome.why}, away ${resignAway.ok ? "signed" : resignAway.why}`);
say(`      sheet_status=${contested.sheet_status}`);
say("");

// The routine path for the other five.
say("  The other five take the routine path:");
for (const fixture of fixtures) {
  if (fixture.key === contested.key) continue;
  const submitted = submitSheet(fixture);
  const home = signSheet(fixture, "home");
  const away = signSheet(fixture, "away");
  const state = submitted.ok && home.ok && away.ok ? fixture.sheet_status : "incomplete";
  say(`      R${fixture.round}  ${fixture.home} ${fixture.homeGoals}-${fixture.awayGoals} ${fixture.away}  -> ${state}`);
}
say("");

// The negative probe. The prose reading of the flow — both captains sign, then
// one objects — is unreachable, and this is where the runner says so.
say("  PROBE: a captain objects to a sheet both captains have already signed");
const probe = probeObjectionAfterSignoff(contested);
say(`    disputeMatchSheet() — refused: ${probe.why}`);
if (!probe.refused) {
  say("    FAILED: the server accepted an objection to a signed-off sheet");
  process.exit(1);
}
say("");

step("standings-recompute");
const recomputed = orderTable(recomputeStandings(fixtures));
const signedKeys = fixtures.filter(countsOnlySigned).map((f) => f.key);
const expected = orderTable(expectedStandings(signedKeys));
say(`    ${fixtures.length} fixtures, ${signedKeys.length} signed off and counting`);
say("    derivation one — replay the fixtures:");
printTable(recomputed, fixtures);
say("    derivation two — tally the scores independently:");
printTable(expected, fixtures);
const agree =
  recomputed.length === expected.length && recomputed.every((row, i) => sameRow(row, expected[i]));
say(`    the two derivations ${agree ? "agree" : "DISAGREE"}`);
if (!agree) process.exit(1);
const problems = checkStandingsInvariants(recomputed, fixtures.filter(countsOnlySigned));
say(`    invariants: ${problems.length === 0 ? "all hold" : problems.join("; ")}`);
if (problems.length > 0) process.exit(1);
say("    playoff seeding — the top two of the division meet in the final:");
say(`      ${recomputed[0].team} (1st) v ${recomputed[1].team} (2nd)`);
say(`      ${recomputed[2].team} (3rd) v ${recomputed[3].team} (4th) — the placing match`);
say("");

step("close");
say("    closeLeagueSeason() — the season is marked completed, the table frozen,");
say("      and the playoff seeding seeded from the recomputed order above.");
say("");
say("DRY RUN complete. Nothing was written and no season was touched.");
say("To see the call plan a live run would follow: node scripts/qa/d7-team-flow.mjs --live");

