#!/usr/bin/env node
/**
 * ILWIR SPORTS — LOCAL QUALITY GATE
 *
 * WHY THIS EXISTS
 * ---------------
 * This repo has 51 CI workflows, 777 unit-test files, 119 Playwright specs and
 * 18 audit scripts. As of 2026-09-14 none of them execute: 6,148 workflow runs,
 * 100% conclusion=failure, every job reporting `runner_id: 0`, `steps: 0` and a
 * ~2s duration. The GitHub Actions runner pool never picks up a job. `prepush`
 * is declared in package.json but `pre-push` was never installed in .git/hooks.
 *
 * So every standard this project has written is currently UNENFORCED. Until the
 * runner quota is restored, the gate has to run LOCALLY, and it has to be one
 * command that a human or an agent can run before handing work over.
 *
 * WHAT IT DOES
 * ------------
 * Runs the real gates, in the order this repo actually requires, and reports
 * honest PASS / FAIL / SKIP per step with real numbers. Exits non-zero if any
 * required step fails. It never reports success for a step it did not run.
 *
 * ORDER MATTERS
 * -------------
 * `tsc` fails with `TS2307 @/generated/repo-info` on a clean tree unless
 * `scripts/regen-repo-info.sh` runs first. That single fact has cost this team
 * real time more than once, so step 1 is not optional.
 *
 * USAGE
 * -----
 *   node scripts/quality-gate.mjs                     # typecheck + lint + unit
 *   node scripts/quality-gate.mjs --focused           # only tests touching changed files
 *   node scripts/quality-gate.mjs --focused=src/test/league-roster.test.ts
 *   node scripts/quality-gate.mjs --build             # add production build
 *   node scripts/quality-gate.mjs --json              # machine-readable summary
 *
 * EXIT CODES
 * ----------
 *   0  every required step passed
 *   1  at least one required step failed
 *   2  the gate could not run (bad usage / not a repo)
 */

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

const argv = process.argv.slice(2);
const has = (flag) => argv.includes(flag);
const valueOf = (name) => {
  const hit = argv.find((a) => a.startsWith(`${name}=`));
  return hit ? hit.slice(name.length + 1) : null;
};

const JSON_OUT = has("--json");
const WITH_BUILD = has("--build");
const SKIP_LINT = has("--skip-lint");
const FOCUSED = has("--focused") || valueOf("--focused") !== null;
const FOCUSED_EXPLICIT = valueOf("--focused");

const repoRoot = resolve(process.cwd());
if (!existsSync(join(repoRoot, "package.json"))) {
  console.error("✗ quality-gate: no package.json here. Run from the repo root.");
  process.exit(2);
}

const results = [];
const startedAt = Date.now();

function run(cmd, args, { timeoutMs = 30 * 60 * 1000 } = {}) {
  const r = spawnSync(cmd, args, {
    cwd: repoRoot,
    encoding: "utf8",
    shell: process.platform === "win32",
    timeout: timeoutMs,
    env: { ...process.env, FORCE_COLOR: "0" },
  });
  return {
    code: r.status,
    out: `${r.stdout ?? ""}${r.stderr ?? ""}`.trim(),
    timedOut: r.error?.code === "ETIMEDOUT",
  };
}

function record(name, status, detail, extra = {}) {
  results.push({ name, status, detail, ...extra });
  const icon = status === "PASS" ? "✓" : status === "FAIL" ? "✗" : "•";
  if (!JSON_OUT) console.log(`${icon} ${name.padEnd(26)} ${detail}`);
}

/** Extract a "Tests  N passed" style count from vitest output. */
function vitestCounts(out) {
  const files = out.match(/Test Files\s+(\d+) passed(?:.*?(\d+) failed)?/);
  const tests = out.match(/Tests\s+(\d+) passed(?:.*?(\d+) failed)?/);
  if (!tests) return null;
  const failed = Number(tests[2] ?? 0);
  return { files: Number(files?.[1] ?? 0), passed: Number(tests[1] ?? 0), failed };
}

/** Changed files vs a base ref, INCLUDING untracked ones; empty when git cannot answer. */
function changedFiles() {
  const base = valueOf("--base") ?? "HEAD";
  const tracked = run("git", ["diff", "--name-only", base]);
  // Untracked files matter: a brand-new script or spec is exactly the thing a
  // reviewer most wants linted, and `git diff` never shows it.
  const untracked = run("git", ["ls-files", "--others", "--exclude-standard"]);
  const all = [tracked, untracked]
    .filter((r) => r.code === 0)
    .flatMap((r) => r.out.split("\n"))
    .map((s) => s.trim())
    .filter(Boolean);
  return [...new Set(all)];
}

// ── Step 1: generated repo info (MUST precede tsc) ───────────────────────────
{
  const r = run("bash", ["scripts/regen-repo-info.sh"]);
  if (r.code === 0) {
    record("gen:repo-info", "PASS", "generated @/generated/repo-info");
  } else {
    // Known to rewrite tracked files; a failure here poisons the typecheck.
    record("gen:repo-info", "FAIL", `exit ${r.code} — tsc will fail with TS2307`);
    if (!JSON_OUT) console.log(r.out.split("\n").slice(-12).join("\n"));
  }
}

// ── Step 2: TypeScript ──────────────────────────────────────────────────────
{
  const r = run("npx", ["tsc", "-p", "tsconfig.json", "--noEmit"]);
  if (r.code === 0) {
    record("typecheck", "PASS", "0 errors");
  } else {
    const errs = (r.out.match(/error TS\d+/g) ?? []).length;
    record("typecheck", "FAIL", `${errs} TS error(s)`, { errors: errs });
    if (!JSON_OUT) console.log(r.out.split("\n").slice(0, 25).join("\n"));
  }
}

// ── Step 3: Lint ────────────────────────────────────────────────────────────
// Default is CHANGED FILES ONLY. `eslint .` over this repo is both very slow and
// genuinely unreliable here — it dies with a native V8 stack under memory
// pressure (observed 2026-09-14), and it is red at base anyway because
// `audit-tmp.mjs` was committed to the repo root and `e2e/_helpers/…` uses `any`.
// Linting the diff is the signal; linting the world is noise. Use --lint-all to
// opt into the full sweep.
if (SKIP_LINT) {
  record("lint", "SKIP", "--skip-lint");
} else if (has("--lint-all")) {
  const r = run("npx", ["eslint", "."]);
  if (r.code === 0) record("lint", "PASS", "whole repo clean");
  else {
    const errs = (r.out.match(/\d+ error/g) ?? []).slice(0, 3).join(", ");
    record("lint", "FAIL", errs || `exit ${r.code}`);
    if (!JSON_OUT) console.log(r.out.split("\n").slice(0, 25).join("\n"));
  }
} else {
  const lintable = changedFiles().filter((f) => /\.(ts|tsx|js|jsx|mjs|cjs)$/.test(f));
  if (lintable.length === 0) {
    record("lint", "SKIP", "no changed lintable files");
  } else {
    const r = run("npx", ["eslint", ...lintable]);
    if (r.code === 0) {
      record("lint", "PASS", `${lintable.length} changed file(s) clean`);
    } else {
      const errs = (r.out.match(/\d+ error/g) ?? []).slice(0, 3).join(", ");
      record("lint", "FAIL", errs || `exit ${r.code}`, { files: lintable });
      if (!JSON_OUT) console.log(r.out.split("\n").slice(0, 30).join("\n"));
    }
  }
}

// ── Step 4: Unit tests ──────────────────────────────────────────────────────
{
  let args = ["vitest", "run", "--project", "unit"];
  let label = "full unit suite";

  if (FOCUSED) {
    let targets = [];
    if (FOCUSED_EXPLICIT) {
      targets = FOCUSED_EXPLICIT.split(",")
        .map((s) => s.trim())
        .filter(Boolean);
    } else {
      // Only run specs that exist and are named after a changed file's basename.
      const changed = changedFiles().filter(
        (f) => f.startsWith("src/") && !f.includes("/test/") && !f.startsWith("src/generated/"),
      );
      const all = run("git", ["ls-files", "src/test/*.test.ts", "src/test/*.test.tsx"]);
      const specs = all.out
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean);
      const stems = changed.map((f) =>
        f
          .split("/")
          .pop()
          .replace(/\.(ts|tsx)$/, ""),
      );
      targets = specs.filter((s) => stems.some((stem) => s.includes(stem)));
    }
    if (targets.length === 0) {
      record("unit", "SKIP", "focused: no spec matched changed files");
      args = null;
    } else {
      args = ["vitest", "run", "--project", "unit", ...targets];
      label = `focused: ${targets.length} spec(s)`;
    }
  }

  if (args) {
    // Serial workers: the default pool can hard-crash a worker under memory
    // pressure on this machine. Slower, but it does not lie to us.
    const r = run("npx", [...args, "--maxWorkers=1", "--minWorkers=1"], {
      timeoutMs: 60 * 60 * 1000,
    });
    const counts = vitestCounts(r.out);
    if (r.code === 0 && counts) {
      record("unit", "PASS", `${counts.files} files / ${counts.passed} tests`, {
        counts,
        scope: label,
      });
    } else if (r.timedOut) {
      record("unit", "FAIL", "timed out — not a pass", { scope: label });
    } else {
      record(
        "unit",
        "FAIL",
        counts ? `${counts.passed} passed / ${counts.failed} FAILED` : `exit ${r.code}`,
        { counts, scope: label },
      );
      if (!JSON_OUT) console.log(r.out.split("\n").slice(-30).join("\n"));
    }
  }
}

// ── Step 5: Whitespace / conflict markers ───────────────────────────────────
{
  const r = run("git", ["diff", "--check"]);
  if (r.code === 0) {
    record("git diff --check", "PASS", "no whitespace errors or conflict markers");
  } else {
    record("git diff --check", "FAIL", "whitespace errors or conflict markers");
    if (!JSON_OUT) console.log(r.out.split("\n").slice(0, 15).join("\n"));
  }
}

// ── Step 6: Production build (opt-in) ───────────────────────────────────────
if (WITH_BUILD) {
  const r = run("npm", ["run", "build"], { timeoutMs: 45 * 60 * 1000 });
  if (r.code === 0) {
    record("build", "PASS", "vite build ok");
  } else {
    record("build", "FAIL", `exit ${r.code}`);
    if (!JSON_OUT) console.log(r.out.split("\n").slice(-30).join("\n"));
  }
} else {
  record("build", "SKIP", "not requested (--build)");
}

// ── Summary ─────────────────────────────────────────────────────────────────
const failed = results.filter((r) => r.status === "FAIL");
const passed = results.filter((r) => r.status === "PASS");
const skipped = results.filter((r) => r.status === "SKIP");
const seconds = ((Date.now() - startedAt) / 1000).toFixed(1);
const verdict = failed.length === 0 ? "GREEN" : "RED";

if (JSON_OUT) {
  console.log(
    JSON.stringify(
      {
        verdict,
        seconds: Number(seconds),
        passed: passed.length,
        failed: failed.length,
        skipped: skipped.length,
        steps: results,
      },
      null,
      2,
    ),
  );
} else {
  console.log("");
  console.log("─".repeat(64));
  console.log(
    `${verdict}  ${passed.length} passed · ${failed.length} failed · ${skipped.length} skipped · ${seconds}s`,
  );
  if (skipped.length) {
    console.log(`     skipped: ${skipped.map((s) => s.name).join(", ")}`);
  }
  console.log("─".repeat(64));
  if (failed.length === 0) {
    console.log("Report these exact numbers. Do not say 'tests pass' without them.");
  }
}

// Persist a machine-readable artefact for handoff packets.
try {
  const dir = join(repoRoot, "reports");
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, "quality-gate.json"),
    JSON.stringify(
      { verdict, ranAt: new Date().toISOString(), seconds: Number(seconds), steps: results },
      null,
      2,
    ),
  );
} catch {
  // A failed artefact write must never change the gate's verdict.
}

process.exit(failed.length === 0 ? 0 : 1);
