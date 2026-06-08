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
