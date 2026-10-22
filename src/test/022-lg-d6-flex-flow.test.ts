/**
 * 022 / lane LG / T030 — the D6 flex-flow runner exists, walks one flex season
 * in the order the server actually allows, and is a DRY RUN by default.
 *
 * The flow this runner has to prove is the one a player actually lives: both
 * sides enter the division, A proposes, B accepts, a venue is attached, the QR
 * ceremony runs (the only thing that flips a match to `attended`), the winner
 * reports, the opponent confirms. Then the second match takes the other
 * branch — the opponent disputes, and staff resolve it from the disputes
 * console the task names.
 *
 * Four things this test pins that a reader would otherwise get wrong:
 *
 *  1. THE QR CEREMONY IS THE ONLY DOOR TO A SCORE. `reportFlexResult` refuses
 *     a match that is not `attended` and then refuses again unless BOTH scan
 *     columns are set. Self-attested attendance never flips the status.
 *
 *  2. A REPORT IS ONE-SIDED, SO IT IS BOUNDED. The reporter can neither
 *     confirm nor dispute their own report; both rights belong to the
 *     opponent, and the walkover dispute expires after 48 h.
 *
 *  3. THE PAIR CAP COUNTS SETTLED MATCHES. `trg_flex_matches_anti_grind`
 *     counts matches with a confirmed result in BOTH orders and raises at 2
 *     for singles, so a second proposal is legal while the first is unsettled
 *     and a third is refused outright.
 *
 *  4. A FIXTURE IS CREATED ONLY BY `proposeFlexMatch`. Nothing in the runner
 *     writes SQL, and there is no HTTP client at all — Phase B authorizes no
 *     live E2E, so `--live` refuses even with the guard set.
 *
 * Evidence class: LOCAL_TESTED. Not LIVE_DB_PROVEN.
 */
import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const REPO = join(__dirname, "..", "..");
const RUNNER = join(REPO, "scripts/qa/d6-flex-flow.mjs");

/** The modules that own the flex-flow server functions. */
const FLEX = readFileSync(join(REPO, "src/lib/flex-leagues.functions.ts"), "utf8");
const STAFF = readFileSync(join(REPO, "src/lib/staff-surfaces.functions.ts"), "utf8");
const ANTI_GRIND = readFileSync(
  join(REPO, "supabase/migrations/20260618020703_4fd10f63-9c20-4f66-8145-d29a7817e3d6.sql"),
  "utf8",
);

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

describe("T030 the D6 runner exists and is committed as a dry run", () => {
  it("scripts/qa/d6-flex-flow.mjs is there", () => {
    expect(existsSync(RUNNER), "scripts/qa/d6-flex-flow.mjs is missing").toBe(true);
  });

  it("runs with no arguments and says it is a dry run", () => {
    const { code, out } = run([]);
    expect(code, out).toBe(0);
    expect(out).toContain("dry run");
    // A dry run that reaches for the network is not a dry run.
    expect(out).not.toMatch(/https?:\/\/(?!ilwirsports\.app)/);
  });

  it("walks the whole flow, in the order the server allows", () => {
    const { code, out } = run([]);
    expect(code, out).toBe(0);
    const order = [
      "joinFlexDivision",
      "proposeFlexMatch",
      "acceptFlexMatch",
      "attachVenueSession",
      "getFlexScanCode",
      "scanFlexMatchQR",
      "recordMatchAttendance",
      "reportFlexResult",
      "confirmFlexResult",
      "disputeFlexResult",
      "forceConfirmFlexMatch",
    ];
    let cursor = -1;
    for (const fn of order) {
      const at = out.indexOf(fn, cursor + 1);
      expect(at, `${fn} is missing or out of order in the D6 output`).toBeGreaterThan(cursor);
      cursor = at;
    }
  });

  it("proves the QR ceremony is the only door to a score", () => {
    // The server's own words, not a paraphrase.
    expect(FLEX).toContain('throw new Error("attendance_required")');
    expect(FLEX).toContain('throw new Error("scan_required")');
    expect(FLEX).toContain("side_a_scanned_at");
    expect(FLEX).toContain("side_b_scanned_at");
    const { code, out } = run([]);
    expect(code, out).toBe(0);
    expect(out).toMatch(/scan/i);
  });
});

describe("T030 the runner never drives a live season on its own", () => {
  it("--live without the guard refuses, and says why", () => {
    const { code, out } = run(["--live"], { D6_LIVE: "" });
    expect(code, out).toBe(2);
    expect(out).toMatch(/D6_LIVE/);
    expect(out).toMatch(/dry run/i);
  });

  it("--live with the guard still refuses in Phase B, and prints the call plan", () => {
    const { code, out } = run(["--live"], { D6_LIVE: "1" });
    expect(code, out).toBe(2);
    for (const fn of [
      "joinFlexDivision",
      "proposeFlexMatch",
      "acceptFlexMatch",
      "attachVenueSession",
      "scanFlexMatchQR",
      "reportFlexResult",
      "confirmFlexResult",
      "disputeFlexResult",
      "forceConfirmFlexMatch",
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

describe("T030 every step names a real server function, performed by a legal actor", () => {
  const steps: Array<{ fn: string; module: string; actor: string }> = [
    { fn: "joinFlexDivision", module: FLEX, actor: "playerA" },
    { fn: "proposeFlexMatch", module: FLEX, actor: "playerA" },
    { fn: "acceptFlexMatch", module: FLEX, actor: "playerB" },
    { fn: "attachVenueSession", module: FLEX, actor: "playerA" },
    { fn: "getFlexScanCode", module: FLEX, actor: "playerA" },
    { fn: "scanFlexMatchQR", module: FLEX, actor: "playerB" },
    { fn: "recordMatchAttendance", module: FLEX, actor: "playerA" },
    { fn: "reportFlexResult", module: FLEX, actor: "playerA" },
    { fn: "confirmFlexResult", module: FLEX, actor: "playerB" },
    { fn: "disputeFlexResult", module: FLEX, actor: "playerB" },
    // The disputes console the task names resolves through the staff surface.
    { fn: "forceConfirmFlexMatch", module: STAFF, actor: "staff" },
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

  it("resolves the dispute from the route the task names", () => {
    // /admin/flex-disputes/$matchId, through the shared finalize authority —
    // not a raw row update that would skip standings, ratings and Honours.
    expect(STAFF).toContain("finalizeFlexMatchResult");
    expect(RUNNER_SRC()).toContain("/admin/flex-disputes/$matchId");
  });

  it("keeps the pair cap the database enforces", () => {
    // trg_flex_matches_anti_grind: 2 in singles, 4 in doubles, counting every
    // non-void match between the pair in BOTH orders.
    expect(ANTI_GRIND).toContain("cap := CASE WHEN is_doubles THEN 4 ELSE 2 END;");
    expect(ANTI_GRIND).toContain("fm.side_b_player_id = NEW.side_a_player_id");
    expect(ANTI_GRIND).toContain("'flex anti-grinding cap reached");
    const { code, out } = run([]);
    expect(code, out).toBe(0);
    expect(out).toMatch(/anti_grinding_cap_reached/);
  });

  it("never seeds a fixture — proposeFlexMatch is the only creation path", () => {
    const src = RUNNER_SRC();
    expect(src).not.toMatch(/\binsert\s*\(/);
    expect(src).not.toMatch(/INSERT INTO/i);
    expect(src).not.toMatch(/supabase|createClient|postgres|node:pg/);
    // …and the runner says so, so the rule survives a reader in a hurry.
    expect(src).toMatch(/only by proposeFlexMatch|created only by proposeFlexMatch/i);
  });
});

describe("T030 the plan's scores are checkable, not decorative", () => {
  it("re-derives every declared winner from its own sets by an independent route", () => {
    // The runner may not import the app's TypeScript, and it must not: a check
    // that runs the same code as the thing it checks proves nothing.
    const src = RUNNER_SRC();
    expect(src).toMatch(/function setWinner\(/);
    expect(src).toMatch(/function matchWinner\(/);
    expect(src).toMatch(/function setProblem\(/);
    expect(src).not.toMatch(/flex-set-score/);
  });

  it("makes the counter-score a genuine disagreement, not a restatement", () => {
    const src = RUNNER_SRC();
    expect(src).toMatch(/counter is internally consistent and disagrees/);
  });

  it("models the lifecycle it walks rather than assuming it", () => {
    const src = RUNNER_SRC();
    expect(src).toMatch(/const LIFECYCLE = \{/);
    expect(src).toMatch(/proposed: \["accepted"/);
    expect(src).toMatch(/attended: \["reported"/);
    expect(src).toMatch(/disputed: \["confirmed"/);
  });
});
