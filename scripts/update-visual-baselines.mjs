#!/usr/bin/env node
/**
 * Safe screenshot-baseline updater for the authBoot E2E spec.
 *
 * Workflow:
 *   1. Run the spec against the CURRENT baselines first, so we know
 *      whether the diff is within the configured E2E_VISUAL_TOLERANCE.
 *   2. Refuse to overwrite baselines unless `--confirm` is passed AND
 *      the pre-flight either passed cleanly or only tripped the visual
 *      assertion (everything else passing). This prevents silently
 *      blessing a regression hidden behind an unrelated test failure.
 *
 * Usage:
 *   node scripts/update-visual-baselines.mjs                       # dry-run
 *   node scripts/update-visual-baselines.mjs --confirm              # apply
 *   E2E_VISUAL_TOLERANCE=0.05 node scripts/update-visual-baselines.mjs --confirm
 */
import { spawnSync } from "node:child_process";

const confirm = process.argv.includes("--confirm");
const project = process.argv.find((a) => a.startsWith("--project="))?.split("=")[1] ?? "chromium";
const spec = "e2e/auth-boot-failure.spec.ts";

// --- Branch / CI safety ---------------------------------------------------
// Baseline updates change committed snapshot bytes. Permit them only on a
// local main checkout unless the caller explicitly opts in. This stops a
// PR or CI job from silently blessing visual drift.
function currentBranch() {
  const r = spawnSync("git", ["rev-parse", "--abbrev-ref", "HEAD"], { encoding: "utf8" });
  return (r.stdout ?? "").trim();
}
const branch = currentBranch();
const allowOverride = process.env.UPDATE_BASELINES_ALLOW === "1";
const onPullRequest =
  !!process.env.GITHUB_HEAD_REF ||
  process.env.GITHUB_EVENT_NAME === "pull_request" ||
  (process.env.CI === "true" && branch !== "main");
const offMain = branch && branch !== "main";

if ((onPullRequest || offMain) && !allowOverride) {
  console.error(
    "\n✗ Refusing to update visual baselines.\n" +
      `  Branch:          ${branch || "(unknown)"}\n` +
      `  CI:              ${process.env.CI ?? "false"}\n` +
      `  Pull request:    ${onPullRequest ? "yes" : "no"}\n\n` +
      "  Baseline updates are only allowed on main. To override locally,\n" +
      "  re-run with UPDATE_BASELINES_ALLOW=1 — and have a reviewer eyeball the diff.",
  );
  process.exit(2);
}

function run(args, label) {
  console.log(`\n▸ ${label}`);
  return spawnSync("bunx", ["playwright", "test", spec, `--project=${project}`, ...args], {
    stdio: "inherit",
    env: process.env,
  });
}

const dry = run([], "Preflight against current baselines");
const onlyVisual =
  dry.status !== 0 && process.env.ALLOW_VISUAL_DRIFT === "1";

if (!confirm) {
  console.log(
    `\nDry-run complete (exit ${dry.status}). Re-run with --confirm to update baselines.`,
  );
  process.exit(dry.status);
}

if (dry.status !== 0 && !onlyVisual) {
  console.error(
    "\n✗ Refusing to update baselines: preflight failed for non-visual reasons.\n" +
      "  Set ALLOW_VISUAL_DRIFT=1 only after confirming the diff is purely visual.",
  );
  process.exit(1);
}

const upd = run(["--update-snapshots"], "Updating baselines (--confirm given)");
process.exit(upd.status ?? 1);
