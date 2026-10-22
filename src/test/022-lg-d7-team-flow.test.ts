/**
 * 022 / lane LG / T037 — the D7 team-flow runner exists, walks the whole season
 * in the order the server actually allows, and is a DRY RUN by default.
 *
 * The flow this runner has to prove is the one a real season takes: the
 * organizer draws the fixtures, a result is typed, the sheet goes to both
 * captains, one of them objects, the organizer resolves it, the result stands
 * once both have signed — and the table on screen equals a recompute of the
 * fixtures. Then the season closes.
 *
 * Two things this test pins that a reader would otherwise get wrong:
 *
 *  1. A captain cannot dispute a sheet BOTH captains have already signed.
 *     `dispute_league_match_sheet` refuses anything that is not
 *     `pending_confirm`, so the literal reading of the flow ("both captains
 *     sign → one disputes") is unreachable. The objection has to land between
 *     the first and the second signature, and the runner proves the refusal
 *     rather than assuming it.
 *
 *  2. The runner must not touch a live season to say any of this. It is a dry
 *     run by default; `--live` refuses unless the operator sets the guard, and
 *     even then it only prints the call plan — Phase B authorizes no live E2E.
 *
 * Evidence class: LOCAL_TESTED. Not LIVE_DB_PROVEN.
 */
import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const REPO = join(__dirname, "..", "..");
const RUNNER = join(REPO, "scripts/qa/d7-team-flow.mjs");

/** The modules that own the team-flow server functions. */
const LEAGUES = readFileSync(join(REPO, "src/lib/leagues.functions.ts"), "utf8");
const SHEETS = readFileSync(join(REPO, "src/lib/league-sheet-confirm.functions.ts"), "utf8");

/** Comments stripped — a word in a comment must never satisfy an assertion. */
const RUNNER_SRC = () => readFileSync(RUNNER, "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, "");

function run(args: string[], env: Record<string, string> = {}): { code: number; out: string } {
  try {
    const out = execFileSync(process.execPath, [RUNNER, ...args], {
      cwd: REPO,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, ...env },
    });
    return { code: 0, out };
  } catch (e: any) {
    return { code: typeof e.status === "number" ? e.status : 1, out: `${e.stdout ?? ""}${e.stderr ?? ""}` };
  }
}

/** Step ids in the order the server allows them, as the runner prints them. */
const FLOW_ORDER = [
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

describe("T037 the D7 runner exists and is committed as a dry run", () => {
  it("scripts/qa/d7-team-flow.mjs is there", () => {
    expect(existsSync(RUNNER), "scripts/qa/d7-team-flow.mjs is missing").toBe(true);
  });

  it("runs with no arguments and says it is a dry run", () => {
    const { code, out } = run([]);
    expect(code, out).toBe(0);
    expect(out).toContain("DRY RUN");
    // A dry run that reaches for the network is not a dry run.
    expect(out).not.toMatch(/https?:\/\/(?!ilwirsports\.app)/);
  });

  it("walks the whole flow, in the order the server allows", () => {
    const { code, out } = run(["--dry-run"]);
    expect(code, out).toBe(0);
    let cursor = -1;
    for (const step of FLOW_ORDER) {
      const at = out.indexOf(step, cursor + 1);
      expect(at, `step ${step} is missing or out of order in the D7 output`).toBeGreaterThan(cursor);
      cursor = at;
    }
  });

  it("proves a captain cannot dispute a sheet both captains have signed", () => {
    // The negative probe. The server's own words, not a paraphrase.
    expect(RUNNER_SRC()).toContain("This score sheet is not waiting for confirmation");
    const { code, out } = run(["--dry-run"]);
    expect(code, out).toBe(0);
    expect(out).toMatch(/refused/i);
  });

  it("closes with the standings check and the close, and reports both", () => {
    const { code, out } = run(["--dry-run"]);
    expect(code, out).toBe(0);
    expect(out).toMatch(/standings/i);
    expect(out).toMatch(/recompute/i);
    expect(out).toMatch(/playoff/i);
  });
});

describe("T037 the runner never drives a live season on its own", () => {
  it("--live without the guard refuses, and says why", () => {
    const { code, out } = run(["--live"], { D7_LIVE: "" });
    expect(code, out).toBe(2);
    expect(out).toMatch(/D7_LIVE/);
    expect(out).toMatch(/dry run/i);
  });

  it("--live with the guard still refuses in Phase B, and prints the call plan", () => {
    const { code, out } = run(["--live"], { D7_LIVE: "1" });
    expect(code, out).toBe(2);
    // The plan is the deliverable: the exact server calls, in order.
    for (const fn of [
      "generateFixtures",
      "enterResult",
      "submitMatchSheet",
      "confirmMatchSheet",
      "disputeMatchSheet",
      "reopenMatchSheet",
      "closeLeagueSeason",
    ]) {
      expect(out, `the live plan must name ${fn}`).toContain(fn);
    }
  });

  it("carries no HTTP client at all — there is nothing to call with", () => {
    const src = RUNNER_SRC();
    expect(src).not.toMatch(/from ["']playwright["']/);
    expect(src).not.toMatch(/require\(["'](playwright|node:https?|undici)["']\)/);
    expect(src).not.toMatch(/\bfetch\s*\(/);
    expect(src).not.toMatch(/\bXMLHttpRequest\b/);
  });
});

describe("T037 every step names a real server function, performed by a legal actor", () => {
  const steps: Array<{ fn: string; module: string; actor: string }> = [
    { fn: "generateFixtures", module: LEAGUES, actor: "organizer" },
    { fn: "enterResult", module: LEAGUES, actor: "organizer" },
    { fn: "submitMatchSheet", module: SHEETS, actor: "organizer" },
    { fn: "confirmMatchSheet", module: SHEETS, actor: "captain" },
    { fn: "disputeMatchSheet", module: SHEETS, actor: "captain" },
    { fn: "reopenMatchSheet", module: SHEETS, actor: "organizer" },
    { fn: "closeLeagueSeason", module: LEAGUES, actor: "organizer" },
  ];

  for (const step of steps) {
    it(`${step.fn} is an export of its module, and the runner assigns it to a ${step.actor}`, () => {
      expect(step.module, `${step.fn} must be exported`).toMatch(
        new RegExp(`export const ${step.fn} = createServerFn`),
      );
      // The runner declares actor and function in the SAME step object, so a
      // step cannot be reassigned to a role the server would refuse.
      expect(RUNNER_SRC()).toMatch(
        new RegExp(`\\{[^{}]*actor:\\s*"${step.actor}"[^{}]*fn:\\s*"${step.fn}"[^{}]*\\}`),
      );
    });
  }

  it("keeps the sheet-gate rule the standings recompute applies", () => {
    // 015 T073: a played fixture counts only once its sheet is signed off.
    // The runner models that rule, and says so, or the standings comparison
    // silently proves the pre-015 arithmetic.
    const src = RUNNER_SRC();
    expect(src).toMatch(/sheet_status/);
    expect(src).toMatch(/countsOnlySigned/);
  });
});

describe("T037 the standings check is a real cross-check", () => {
  it("derives the table twice, by two different routes, and compares them", () => {
    const src = RUNNER_SRC();
    // Two independent derivations, not one function compared with itself.
    expect(src).toMatch(/function recomputeStandings\(/);
    expect(src).toMatch(/function expectedStandings\(/);
    // …and the invariants that hold for any correct table.
    expect(src).toMatch(/function checkStandingsInvariants\(/);
    expect(src).toMatch(/goals_for/);
    expect(src).toMatch(/goals_against/);
  });

  it("orders the table the way the app does — points, goal difference, goals scored", () => {
    // Contract C3. A runner that sorts by the wrong rule "proves" a table the
    // app will never render.
    const src = RUNNER_SRC();
    expect(src).toMatch(/b\.points - a\.points/);
    expect(src).toMatch(/gdB - gdA/);
    expect(src).toMatch(/b\.goals_for - a\.goals_for/);
  });
});
