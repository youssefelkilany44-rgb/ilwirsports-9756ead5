#!/usr/bin/env node
/**
 * Keeps the branch-protection required status check name in sync with the
 * SECDEF audit workflow job name. Run in CI (on main) and locally before
 * editing the workflow. Requires the `gh` CLI authenticated with admin scope
 * on the repo (skipped automatically if unavailable).
 *
 * Usage:
 *   node scripts/sync-secdef-required-check.mjs              # verify only
 *   node scripts/sync-secdef-required-check.mjs --apply      # write to GitHub
 *   BRANCHES=main,release node scripts/sync-secdef-required-check.mjs --apply
 */
import { readFileSync } from "node:fs";
import { execSync } from "node:child_process";
import { load } from "js-yaml";

const WORKFLOW = ".github/workflows/secdef-audit.yml";
const BRANCHES = (process.env.BRANCHES ?? "main")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);
const APPLY = process.argv.includes("--apply");

const yml = load(readFileSync(WORKFLOW, "utf8"));
const jobIds = Object.keys(yml.jobs ?? {});
if (jobIds.length !== 1) {
  console.error(
    `FAIL: expected exactly 1 job in ${WORKFLOW}, found: ${jobIds.join(", ") || "(none)"}`,
  );
  process.exit(1);
}
const jobName = jobIds[0];
console.log(`workflow job id: ${jobName}`);

let repo;
try {
  repo = execSync("gh repo view --json nameWithOwner -q .nameWithOwner", {
    encoding: "utf8",
  }).trim();
} catch {
  console.log("gh CLI unavailable — printing intended commands instead.");
  for (const b of BRANCHES) {
    console.log(
      `gh api -X PUT repos/<owner>/<repo>/branches/${b}/protection/required_status_checks \\`,
    );
    console.log(`  -F strict=true -F contexts[]='${jobName}'`);
  }
  process.exit(0);
}

let failed = false;
for (const branch of BRANCHES) {
  let current = [];
  try {
    const json = execSync(
      `gh api repos/${repo}/branches/${branch}/protection/required_status_checks 2>/dev/null`,
      { encoding: "utf8" },
    );
    current = JSON.parse(json).contexts ?? [];
  } catch {
    console.log(`[${branch}] no protection rule yet`);
  }
  const has = current.includes(jobName);
  console.log(
    `[${branch}] required checks: ${current.join(", ") || "(none)"} — ${has ? "ok" : "MISSING " + jobName}`,
  );
  if (!has) {
    failed = true;
    if (APPLY) {
      const contexts = [...new Set([...current, jobName])];
      const flags = contexts.map((c) => `-F contexts[]='${c}'`).join(" ");
      execSync(
        `gh api -X PATCH repos/${repo}/branches/${branch}/protection/required_status_checks -F strict=true ${flags}`,
        { stdio: "inherit" },
      );
      console.log(`[${branch}] applied → ${contexts.join(", ")}`);
      failed = false;
    }
  }
}
if (failed) {
  console.error(`\nFAIL: branch protection out of sync. Re-run with --apply to fix.`);
  process.exit(1);
}
console.log("OK — branch protection in sync.");
