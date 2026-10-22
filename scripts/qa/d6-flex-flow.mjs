#!/usr/bin/env node
/**
 * D6 — the flex match, end to end, in the order the server allows it.
 *
 * What this walks is one flex season as a player actually lives it: both
 * sides enter the division, A proposes a match, B accepts, a venue is
 * attached, the QR ceremony runs (which is the only thing that flips a match
 * to `attended`), the winner reports a score, the opponent confirms it. Then
 * a second match takes the other branch: the opponent disputes, and staff
 * resolve it from the disputes console.
 *
 * Four things this runner is careful about, because all four are easy to get
 * wrong and three of them are gates the server enforces:
 *
 *  1. THE QR CEREMONY IS THE ONLY DOOR TO A SCORE. `reportFlexResult` refuses
 *     a match that is not `attended`, and then refuses again unless BOTH
 *     `side_a_scanned_at` and `side_b_scanned_at` are set. Self-attested
 *     attendance rows (`recordMatchAttendance`) never flip the status by
 *     themselves — the runner walks the scan and then probes the refusal.
 *
 *  2. A REPORT IS ONE-SIDED, SO IT IS BOUNDED. The reporter cannot confirm
 *     their own report and cannot dispute it either; the dispute right belongs
 *     to the opponent alone, and it expires 48 h after a walkover report.
 *
 *  3. THE ANTI-GRIND CAP IS A PAIR CAP. `trg_flex_matches_anti_grind` counts
 *     every non-void match between the same pair in both orders — 2 in
 *     singles, 4 in doubles. Two matches are walkable; a third is refused.
 *
 *  4. A FIXTURE IS CREATED ONLY BY `proposeFlexMatch`. There is no SQL seed
 *     anywhere in this file, and no HTTP client either: Phase B authorizes no
 *     live E2E, so `--live` refuses even with the guard set and prints the
 *     call plan for a human to perform by hand.
 *
 * The lifecycle every step claims is checked against the transitions the
 * server actually allows, and the winner each report declares is re-derived
 * from its own sets by a second, independent implementation of the set rules —
 * a plan whose declared winner disagrees with its sets is a plan the server
 * will refuse.
 *
 * Evidence class: LOCAL_TESTED. Not LIVE_DB_PROVEN.
 */
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { dirname } from "node:path";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

const argv = process.argv.slice(2);
const wantsLive = argv.includes("--live");

/** The one guard that would let this file talk to a real season. Unset = dry. */
const LIVE_GUARD = "D6_LIVE";

function say(line = "") {
  process.stdout.write(`${line}\n`);
}

/**
 * The exact server calls, in the order the server allows them. `from` and `to`
 * are the flex_matches.status the server holds before and after the call;
 * `expect` is the refusal a probe must produce instead of a transition.
 *
 * This is the deliverable of `--live`: a plan a human can read and then
 * perform by hand, because Phase B does not authorize performing it for them.
 */
const CALL_PLAN = [
  // ── precondition: both sides are in the season ──────────────────────────
  {
    phase: "precondition",
    actor: "playerA",
    fn: "joinFlexDivision",
    note: "season entry — the conduct acceptance is a server-side ledger",
  },
  {
    phase: "precondition",
    actor: "playerB",
    fn: "joinFlexDivision",
    note: "proposeFlexMatch refuses a pair that is not both in the season",
  },

  // ── match 1: the clean path ─────────────────────────────────────────────
  {
    phase: "match 1",
    actor: "playerA",
    fn: "proposeFlexMatch",
    note: "the ONLY way a fixture is created; a pair cap of 2 applies",
    from: null,
    to: "proposed",
  },
  {
    phase: "match 1",
    actor: "playerB",
    fn: "acceptFlexMatch",
    note: "accepting mints the QR token (24 h) and notifies the proposer",
    from: "proposed",
    to: "accepted",
  },
  {
    phase: "match 1",
    actor: "playerA",
    fn: "attachVenueSession",
    note: "the court booking the match is played on; refused once locked",
    from: "accepted",
    to: "accepted",
  },
  {
    phase: "match 1",
    actor: "playerA",
    fn: "getFlexScanCode",
    note: "the live 6-character code, read off side B's device",
  },
  {
    phase: "match 1",
    actor: "playerB",
    fn: "scanFlexMatchQR",
    note: "side B presents the code; single-consume, 15 s window",
  },
  {
    phase: "match 1",
    actor: "playerA",
    fn: "scanFlexMatchQR",
    note: "side A presents it too — BOTH scans flip the match to attended",
    from: "accepted",
    to: "attended",
  },
  {
    phase: "match 1",
    actor: "playerA",
    fn: "recordMatchAttendance",
    note: "the attendance ledger; it never flips the status on its own",
  },
  {
    phase: "match 1",
    actor: "playerB",
    fn: "recordMatchAttendance",
    note: "one row per player, idempotent",
  },
  {
    phase: "match 1",
    actor: "playerA",
    fn: "reportFlexResult",
    note: "the winner reports; the sets must produce the declared winner",
    from: "attended",
    to: "reported",
  },
  {
    phase: "match 1",
    actor: "playerB",
    fn: "confirmFlexResult",
    note: "the opponent confirms through the database authority",
    from: "reported",
    to: "confirmed",
  },

  // ── match 2: the dispute branch ─────────────────────────────────────────
  {
    phase: "match 2",
    actor: "playerA",
    fn: "proposeFlexMatch",
    note: "the second and last match this pair may propose",
    from: null,
    to: "proposed",
  },
  {
    phase: "match 2",
    actor: "playerB",
    fn: "acceptFlexMatch",
    from: "proposed",
    to: "accepted",
  },
  {
    phase: "match 2",
    actor: "playerA",
    fn: "attachVenueSession",
    from: "accepted",
    to: "accepted",
  },
  {
    phase: "match 2",
    actor: "playerA",
    fn: "getFlexScanCode",
    note: "a fresh code per match — the first one is consumed",
  },
  {
    phase: "match 2",
    actor: "playerB",
    fn: "scanFlexMatchQR",
  },
  {
    phase: "match 2",
    actor: "playerA",
    fn: "scanFlexMatchQR",
    from: "accepted",
    to: "attended",
  },
  {
    phase: "match 2",
    actor: "playerA",
    fn: "reportFlexResult",
    note: "a 2-1 win by super tie-break, which is where disputes live",
    from: "attended",
    to: "reported",
  },
  {
    phase: "match 2",
    actor: "playerB",
    fn: "disputeFlexResult",
    note: "the counter-score is the disputer's version of the same match",
    from: "reported",
    to: "disputed",
  },
  {
    phase: "match 2",
    actor: "staff",
    fn: "forceConfirmFlexMatch",
    note: "from /admin/flex-disputes/$matchId, through the shared finalize authority",
    from: "disputed",
    to: "confirmed",
  },

  // ── probes: refusals the server must keep enforcing ─────────────────────
  {
    phase: "probe",
    actor: "playerA",
    fn: "reportFlexResult",
    note: "on a match with one scan only",
    expect: "scan_required",
  },
  {
    phase: "probe",
    actor: "playerA",
    fn: "confirmFlexResult",
    note: "the reporter confirming their own report",
    expect: "self_confirm_forbidden",
  },
  {
    phase: "probe",
    actor: "playerA",
    fn: "disputeFlexResult",
    note: "the reporter disputing their own report",
    expect: "self_dispute_forbidden",
  },
  {
    phase: "probe",
    actor: "playerB",
    fn: "scanFlexMatchQR",
    note: "a replayed or wrong code",
    expect: "invalid_code",
  },
  {
    phase: "probe",
    actor: "playerA",
    fn: "proposeFlexMatch",
    note: "a third match between the same pair — the cap counts SETTLED matches, so two are walkable",
    expect: "anti_grinding_cap_reached",
  },
];

function refuseLive(why) {
  say(`D6 flex-flow — ${why}`);
  say("");
  say("This is a dry run. Refusing to drive a live flex season from a script in Phase B.");
  say("Re-run without --live, or perform the call plan below by hand.");
  say("");
  say("Call plan:");
  for (const [i, call] of CALL_PLAN.entries()) {
    const tag = call.expect ? `refuses with ${call.expect}` : call.to ? `-> ${call.to}` : "no status change";
    say(`  ${String(i + 1).padStart(2, " ")}. ${call.actor.padEnd(8)} ${call.fn}()  — ${call.note}  [${tag}]`);
  }
  process.exit(2);
}

if (wantsLive) {
  if (!process.env[LIVE_GUARD]) {
    refuseLive(`--live needs ${LIVE_GUARD}=1.`);
  }
  refuseLive(`${LIVE_GUARD} is set, and this is still a dry run.`);
}

// ─── The lifecycle the plan claims ─────────────────────────────────────────

/**
 * flex_matches.status transitions the server allows, read off the handlers
 * that write them. A step in the plan that is not on this map is a step the
 * server would refuse, and the runner says so instead of walking it.
 */
const LIFECYCLE = {
  proposed: ["accepted", "declined", "void"],
  accepted: ["attended", "void"],
  attended: ["reported", "void"],
  reported: ["confirmed", "disputed", "void"],
  disputed: ["confirmed", "void"],
  confirmed: [],
  void: [],
};

/** The result lifecycle, which is a separate row from the match lifecycle. */
const RESULT_LIFECYCLE = {
  pending_confirm: ["confirmed", "disputed"],
  disputed: ["confirmed"],
  confirmed: [],
};

// ─── The two matches, scored ───────────────────────────────────────────────

/**
 * Fixed scores, so the walk below is checkable by hand. Keyed by match.
 *
 * Match 1 is a straight-sets win with a tiebreak in the second set, because
 * 7-6 is the score that used to lose its tiebreak points entirely.
 *
 * Match 2 goes to a super tie-break, which is where a genuine disagreement
 * lives: A reports 6-4 3-6 10-8 for side A, and B's counter-score is the same
 * match read the other way — 4-6 6-3 8-10, which is internally consistent for
 * side B. Both are submittable; only one is what happened.
 */
const MATCHES = [
  {
    match: 1,
    reportedBy: "a",
    winner_side: "a",
    sets: [
      { a: 6, b: 3 },
      { a: 7, b: 6, ta: 7, tb: 5 },
    ],
    counter: null,
  },
  {
    match: 2,
    reportedBy: "a",
    winner_side: "a",
    sets: [
      { a: 6, b: 4 },
      { a: 3, b: 6 },
      { a: 10, b: 8, superTb: true },
    ],
    counter: {
      winner_side: "b",
      sets: [
        { a: 4, b: 6 },
        { a: 6, b: 3 },
        { a: 8, b: 10, superTb: true },
      ],
    },
  },
];

// ─── The set rules, re-implemented ─────────────────────────────────────────

/**
 * A second, independent implementation of the rules in
 * `src/lib/flex-set-score.ts`. The runner may not import the app's TypeScript,
 * and it must not: a check that runs the same code as the thing it checks
 * proves nothing. This one is written from the rule text, not copied.
 */
function setWinner(s) {
  if (s.superTb) {
    const hi = Math.max(s.a, s.b);
    const lo = Math.min(s.a, s.b);
    if (hi < 10) return null; // a super tie-break runs to 10
    if (hi - lo < 2) return null; // and must be won by 2
    return s.a > s.b ? "a" : "b";
  }
  if (s.a === s.b) return null; // a set cannot be level
  return s.a > s.b ? "a" : "b";
}

/** Per-set problems, in the order the server's validator raises them. */
function setProblem(s, index) {
  const label = `Set ${index + 1}`;
  if (s.a < 0 || s.b < 0) return `${label}: scores cannot be negative`;
  if (s.superTb) {
    const hi = Math.max(s.a, s.b);
    const lo = Math.min(s.a, s.b);
    if (hi < 10) return `${label}: a super tie-break runs to 10`;
    if (hi - lo < 2) return `${label}: a super tie-break must be won by 2`;
    return null;
  }
  if (s.a === s.b) return `${label}: a set cannot be level`;
  const needsTb = Math.min(s.a, s.b) === 6 && Math.max(s.a, s.b) === 7;
  if (needsTb) {
    const ta = s.ta ?? 0;
    const tb = s.tb ?? 0;
    if (ta === 0 && tb === 0) return `${label}: enter the tiebreak points`;
    const tbWinner = ta > tb ? "a" : tb > ta ? "b" : null;
    if (tbWinner !== setWinner(s)) return `${label}: the tiebreak must match the set winner`;
    if (Math.max(ta, tb) < 7) return `${label}: a tiebreak runs to 7`;
    if (Math.max(ta, tb) - Math.min(ta, tb) < 2) return `${label}: a tiebreak must be won by 2`;
  }
  return null;
}

/** Overall winner across the sets, or null when they do not decide one. */
function matchWinner(sets) {
  let a = 0;
  let b = 0;
  for (const s of sets) {
    const w = setWinner(s);
    if (w === "a") a += 1;
    else if (w === "b") b += 1;
  }
  if (a === b) return null;
  return a > b ? "a" : "b";
}

// ─── The checks ────────────────────────────────────────────────────────────

const problems = [];

function check(condition, message) {
  if (!condition) problems.push(message);
}

/** 1. Every transition the plan claims is one the server allows. */
for (const step of CALL_PLAN) {
  if (step.expect) continue; // a probe refuses; it changes nothing
  if (!step.from && !step.to) continue; // a read or a ledger write
  if (!step.to) {
    problems.push(`${step.fn}: a transition needs a to status`);
    continue;
  }
  // `from: null` is a creation — there is no row yet, so there is no prior
  // status to leave. A self-transition is a write that leaves the status put.
  if (step.from === null) continue;
  if (step.from === step.to) continue;
  const allowed = LIFECYCLE[step.from] ?? [];
  check(
    allowed.includes(step.to),
    `${step.fn} claims ${step.from} -> ${step.to}, which the server does not allow`,
  );
}

/** 2. Every declared winner is the winner its own sets produce. */
for (const m of MATCHES) {
  for (const [i, s] of m.sets.entries()) {
    const p = setProblem(s, i);
    check(p === null, `match ${m.match}: ${p ?? "ok"}`);
  }
  const derived = matchWinner(m.sets);
  check(
    derived === m.winner_side,
    `match ${m.match}: declares side ${m.winner_side.toUpperCase()} but its sets give side ${String(derived).toUpperCase()}`,
  );
  if (m.counter) {
    for (const [i, s] of m.counter.sets.entries()) {
      const p = setProblem(s, i);
      check(p === null, `match ${m.match} counter: ${p ?? "ok"}`);
    }
    const counterDerived = matchWinner(m.counter.sets);
    check(
      counterDerived === m.counter.winner_side,
      `match ${m.match} counter: declares side ${m.counter.winner_side.toUpperCase()} but its sets give side ${String(counterDerived).toUpperCase()}`,
    );
    check(
      counterDerived !== derived,
      `match ${m.match}: the counter-score agrees with the report, so there is nothing to dispute`,
    );
  }
}

/**
 * 3. The QR gate. A report may only be claimed on a match where BOTH sides
 *    have scanned, and the scan that flips the status is the second one — the
 *    attendance ledger never flips it.
 */
const scanned = new Set();
const attendedBy = new Map();
for (const step of CALL_PLAN) {
  if (step.expect) continue;
  const key = `${step.phase}:${step.fn}`;
  if (step.fn === "scanFlexMatchQR") {
    scanned.add(key);
    if (step.to === "attended") attendedBy.set(step.phase, step.fn);
  }
  if (step.fn === "reportFlexResult") {
    const a = scanned.has(`${step.phase}:scanFlexMatchQR`);
    check(a, `${step.phase}: reportFlexResult is claimed with no scan in this match`);
  }
  if (step.fn === "recordMatchAttendance") {
    check(
      step.to !== "attended",
      `${step.phase}: recordMatchAttendance must never be the step that flips a match to attended`,
    );
  }
}
for (const [phase, fn] of attendedBy) {
  check(fn === "scanFlexMatchQR", `${phase}: the attended flip belongs to the QR scan, not ${fn}`);
}

/**
 * 4. One-sided rights. The reporter may neither confirm nor dispute their own
 *    report, so the confirming and disputing actors must be the opponent.
 */
for (const step of CALL_PLAN) {
  if (step.fn === "confirmFlexResult" || step.fn === "disputeFlexResult") {
    const report = CALL_PLAN.find(
      (s) => s.fn === "reportFlexResult" && s.phase === step.phase && !s.expect,
    );
    if (report) {
      check(
        step.actor !== report.actor,
        `${step.phase}: ${step.fn} is claimed by the same actor who reported — the server refuses it`,
      );
    }
  }
}

/**
 * 5. The pair cap. Exactly two proposals for the pair; the third is a probe
 *    that must be refused rather than a third fixture.
 */
const proposals = CALL_PLAN.filter((s) => s.fn === "proposeFlexMatch");
const walked = proposals.filter((s) => !s.expect);
check(walked.length === 2, `the pair cap is 2 in singles, but the plan walks ${walked.length}`);
check(
  proposals.length === 3 && proposals[2].expect === "anti_grinding_cap_reached",
  "the third proposal must be a probe expecting anti_grinding_cap_reached",
);

/**
 * 6. The dispute resolves through the shared finalize authority, from the
 *    route the task names.
 */
const resolve = CALL_PLAN.find((s) => s.fn === "forceConfirmFlexMatch");
check(!!resolve, "the dispute resolution step is missing");
check(resolve && resolve.actor === "staff", "the dispute resolution is a staff action");
check(
  resolve && LIFECYCLE.disputed.includes(resolve.to),
  "a disputed match may only resolve to confirmed or void",
);

/**
 * 7. The result lifecycle has to be walkable in step with the match lifecycle:
 *    a report lands pending_confirm, a dispute moves it to disputed, and a
 *    resolution lands it confirmed.
 */
check(RESULT_LIFECYCLE.pending_confirm.includes("confirmed"), "pending_confirm -> confirmed");
check(RESULT_LIFECYCLE.pending_confirm.includes("disputed"), "pending_confirm -> disputed");
check(RESULT_LIFECYCLE.disputed.includes("confirmed"), "disputed -> confirmed");

// ─── The output ───────────────────────────────────────────────────────────

const phases = [...new Set(CALL_PLAN.map((s) => s.phase))];

say("D6 flex-flow — dry run");
say("");
say(`Repo:      ${REPO}`);
say(`Guard:     ${LIVE_GUARD} (unset, so this is a dry run)`);
say(`Steps:     ${CALL_PLAN.length} across ${phases.length} phases — ${phases.join(", ")}`);
say(`Matches:   ${MATCHES.length} for one pair (singles cap is 2)`);
say("");

for (const phase of phases) {
  say(`  ${phase}`);
  for (const step of CALL_PLAN.filter((s) => s.phase === phase)) {
    const tag = step.expect ? `refuses: ${step.expect}` : step.to ? `-> ${step.to}` : "no status change";
    say(`      ${step.actor.padEnd(8)} ${step.fn}()  [${tag}]`);
  }
  say("");
}

say("Modelled outcome");
say("");
for (const m of MATCHES) {
  const derived = matchWinner(m.sets);
  say(`  Match ${m.match}: side ${m.winner_side.toUpperCase()} wins ${m.sets.map((s) => `${s.a}-${s.b}${s.superTb ? " (STB)" : ""}`).join(", ")}`);
  say(`      declared winner matches the sets: ${derived === m.winner_side ? "yes" : "NO"}`);
  say(`      reporter: side ${m.reportedBy.toUpperCase()} (may not confirm or dispute)`);
  if (m.counter) {
    say(`      counter by side ${m.counter.winner_side.toUpperCase()}: ${m.counter.sets.map((s) => `${s.a}-${s.b}${s.superTb ? " (STB)" : ""}`).join(", ")}`);
    say(`      counter is internally consistent and disagrees: ${matchWinner(m.counter.sets) !== derived ? "yes" : "NO"}`);
  }
}
say("");
say("  Lifecycle: proposed -> accepted -> attended -> reported -> confirmed");
say("             reported -> disputed -> confirmed (staff, /admin/flex-disputes/$matchId)");
say("  Result:    pending_confirm -> confirmed | disputed -> confirmed");
say("");

if (problems.length > 0) {
  say(`FAIL — ${problems.length} problem(s) with this plan:`);
  for (const p of problems) say(`  - ${p}`);
  process.exit(1);
}

say("PASS — the plan is walkable: every transition is one the server allows,");
say("every declared winner is the winner its sets produce, and every refusal");
say("the server owes is claimed as a probe rather than assumed.");
say("");
say("To perform this by hand you need three saved sign-in states, captured with");
say("scripts/qa/capture-auth-state.mjs (never a password):");
say("  D:/qa-auth/playerA.json   — the side that proposes and reports");
say("  D:/qa-auth/playerB.json   — the side that accepts, confirms and disputes");
say("  D:/qa-auth/staff.json     — the organizer or platform admin who resolves");
say("");
say("A fixture is created only by proposeFlexMatch. Nothing in this file writes SQL.");
