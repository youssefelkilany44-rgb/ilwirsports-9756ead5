#!/usr/bin/env node
/**
 * PRE-PUSH GUARD FOR `main` — every agent runs this before `git push origin HEAD:main`.
 *
 *   node scripts/pre-push-main-guard.cjs            # full gate (fetch, guards, tsc, tests)
 *   node scripts/pre-push-main-guard.cjs --quick    # skip tsc/tests (still checks remote + guards)
 *
 * WHY (incidents 2026-09-30, 10-02, 10-04): Lovable's bot (`gpt-engineer-app[bot]`)
 * commits straight to `main` whenever the owner clicks "Fix error", "Try to fix",
 * or the security scanner. Those commits have, THREE times, silently removed the
 * preview-auth A-B-A guard and regenerated generated files. Pushing without first
 * fetching and inspecting them either (a) fails non-fast-forward, tempting a force
 * push that destroys the bot's DB-applied migration files, or (b) ships a build
 * whose code no longer matches the live DB. Separately, applying migrations while
 * the site is live triggered lock pile-ups (TRUNCATE behind schema-dump readers)
 * that hung SSR pages after publish.
 *
 * The gate FAILS (exit 1) when:
 *  - origin/main has commits not in HEAD (merge them first: `git merge --ff-only origin/main`
 *    or rebase; NEVER force-push main);
 *  - a protected file lost its guard marker (see GUARDS);
 *  - a migration file uses TRUNCATE inside a function body without an
 *    explicit `-- allow-truncate` comment (lock-pileup hazard);
 *  - tsc or the guard tests fail.
 */
const { execSync } = require("node:child_process");
const { readFileSync, readdirSync } = require("node:fs");
const path = require("node:path");

const quick = process.argv.includes("--quick");
const root = path.resolve(__dirname, "..");
const sh = (cmd, opts = {}) =>
  execSync(cmd, { cwd: root, stdio: ["ignore", "pipe", "pipe"], encoding: "utf8", ...opts }).trim();
const fails = [];
const ok = (m) => process.stdout.write(`  ok   ${m}\n`);
const bad = (m) => {
  fails.push(m);
  process.stdout.write(`  FAIL ${m}\n`);
};

// 1. Remote main must already be in HEAD.
try {
  sh("git fetch -q origin main", { timeout: 60_000 });
  const ahead = sh("git rev-list --count HEAD..origin/main");
  if (ahead !== "0") {
    const list = sh("git log --format=%h\\ %an\\ %s HEAD..origin/main");
    bad(`origin/main has ${ahead} commit(s) not in HEAD — merge them first (never force-push):\n${list}`);
  } else ok("origin/main is contained in HEAD (fast-forward push)");
  const bot = sh("git log --format=%h\\ %s --author=gpt-engineer-app -n 5 HEAD~20..HEAD || true");
  if (bot) process.stdout.write(`  info recent Lovable bot commits in range (review them):\n${bot.replace(/^/gm, "       ")}\n`);
} catch (e) {
  bad(`git fetch/compare failed: ${String(e.message).split("\n")[0]}`);
}

// 2. Protected guard markers.
const GUARDS = [
  {
    file: "src/integrations/supabase/previewAuthStorage.ts",
    must: ["const revisions = new Map<string, number>()", "revision(key) !== startedAt"],
    why: "preview-auth A-B-A guard (bot strips it on 'Refreshed Supabase keys')",
  },
  {
    file: "src/lib/ssr-error-sanitizer.ts",
    must: ["if (response.status < 500) {"],
    why: "healthy SSR must stream unbuffered",
  },
];
for (const g of GUARDS) {
  let src = "";
  try {
    src = readFileSync(path.join(root, g.file), "utf8");
  } catch {
    bad(`${g.file} missing`);
    continue;
  }
  const missing = g.must.filter((m) => !src.includes(m));
  if (missing.length) bad(`${g.file}: guard removed (${g.why}) — restore from git history`);
  else ok(`${g.file} guard intact`);
}

// 3. No TRUNCATE in new migration function bodies (lock pile-up hazard).
const migDir = path.join(root, "supabase/migrations");
// Already-applied files whose TRUNCATE was superseded by a later forward
// migration (never edit an applied file — its sha256 is pinned in the runbook).
const SUPERSEDED = new Set([
  "20261003109000_badge_min_units.sql", // -> 20261005091000_best_sellers_refresh_nonblocking.sql
]);
const recent = readdirSync(migDir)
  .filter((f) => /^2026(1[0-2]|09[2-3])\d+_.*\.sql$/.test(f))
  .filter((f) => !SUPERSEDED.has(f));
for (const f of recent) {
  const src = readFileSync(path.join(migDir, f), "utf8");
  const code = src.replace(/--[^\n]*/g, "");
  if (/\$\w*\$[\s\S]*?\bTRUNCATE\b[\s\S]*?\$\w*\$/i.test(code) && !src.includes("-- allow-truncate")) {
    bad(`${f}: TRUNCATE inside a function body — use DELETE (readers are not blocked) or add '-- allow-truncate' with a reason`);
  }
}
ok(`scanned ${recent.length} recent migrations for TRUNCATE-in-function`);

// 4. Type check + guard tests.
if (!quick) {
  try {
    sh(`"${process.execPath}" node_modules/typescript/bin/tsc --noEmit`, { timeout: 600_000 });
    ok("tsc --noEmit");
  } catch (e) {
    bad(`tsc failed:\n${String(e.stdout || e.message).slice(0, 1500)}`);
  }
  try {
    sh(
      `"${process.execPath}" node_modules/vitest/vitest.mjs run src/test/phase-c-hotfix-1004.test.tsx src/test/preview-auth-storage-race.test.ts`,
      { timeout: 600_000 },
    );
    ok("guard tests");
  } catch (e) {
    bad(`guard tests failed:\n${String(e.stdout || e.message).slice(-1500)}`);
  }
}

if (fails.length) {
  process.stdout.write(`\nPRE-PUSH GUARD: ${fails.length} problem(s). DO NOT PUSH main.\n`);
  process.exit(1);
}
process.stdout.write("\nPRE-PUSH GUARD: OK — safe to push main (fast-forward only).\n");
