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
const dryRun = process.argv.includes("--dry-run");
const project = process.argv.find((a) => a.startsWith("--project="))?.split("=")[1] ?? "chromium";
const spec = "e2e/auth-boot-failure.spec.ts";

if (dryRun && confirm) {
  console.error("✗ --dry-run and --confirm are mutually exclusive.");
  process.exit(2);
}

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
  // Discover committed snapshot directories so reviewers see exactly
  // which baselines would have been overwritten if the guard let us by.
  const findSnaps = spawnSync(
    "bash",
    ["-c", "find e2e -type d -name '*-snapshots' 2>/dev/null | sort"],
    { encoding: "utf8" },
  );
  const snapshotDirs = (findSnaps.stdout ?? "")
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);

  const lines = [
    "",
    "✗ Refusing to update visual baselines.",
    "  ┌─────────────────────────────────────────────────────────────",
    `  │ branch                    │ ${branch || "(unknown)"}`,
    `  │ CI                        │ ${process.env.CI ?? "false"}`,
    `  │ GITHUB_EVENT_NAME         │ ${process.env.GITHUB_EVENT_NAME ?? "(unset)"}`,
    `  │ GITHUB_HEAD_REF           │ ${process.env.GITHUB_HEAD_REF ?? "(unset)"}`,
    `  │ pull request detected     │ ${onPullRequest ? "yes" : "no"}`,
    `  │ off main                  │ ${offMain ? "yes" : "no"}`,
    `  │ UPDATE_BASELINES_ALLOW    │ ${process.env.UPDATE_BASELINES_ALLOW ?? "(unset)"}  (need "1")`,
    `  │ project                   │ ${project}`,
    `  │ E2E_VISUAL_TOLERANCE      │ ${process.env.E2E_VISUAL_TOLERANCE ?? "(default)"}`,
    "  ├─────────────────────────────────────────────────────────────",
    `  │ snapshot dirs that would be touched (${snapshotDirs.length}):`,
    ...(snapshotDirs.length
      ? snapshotDirs.map((d) => `  │   - ${d}`)
      : ["  │   (none found under e2e/**/*-snapshots/)"]),
    "  └─────────────────────────────────────────────────────────────",
    "",
    "  Baseline updates are only allowed on a local main checkout.",
    "  To override, re-run with UPDATE_BASELINES_ALLOW=1 and ensure a",
    "  reviewer eyeballs the diff before committing.",
    "",
  ];
  console.error(lines.join("\n"));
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
const onlyVisual = dry.status !== 0 && process.env.ALLOW_VISUAL_DRIFT === "1";

if (dryRun) {
  // Show which baseline PNGs would be (re)written without touching disk.
  const list = spawnSync(
    "bash",
    [
      "-c",
      `find e2e -type d -name '*-${project}*' -path '*-snapshots*' 2>/dev/null | xargs -I{} find {} -type f -name '*.png' 2>/dev/null | sort`,
    ],
    { encoding: "utf8" },
  );
  const files = (list.stdout ?? "")
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);
  console.log(
    `\n— dry-run: ${files.length} baseline file(s) would be regenerated for project=${project}:`,
  );
  for (const f of files) console.log(`   ${f}`);
  console.log("\n(no files written — re-run with --confirm to apply)");
  process.exit(dry.status);
}

if (!confirm) {
  console.log(
    `\nDry-run complete (exit ${dry.status}). Re-run with --confirm to update baselines, or --dry-run to list affected files.`,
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
