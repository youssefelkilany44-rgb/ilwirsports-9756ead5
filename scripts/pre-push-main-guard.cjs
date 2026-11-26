#!/usr/bin/env node
/**
 * PRE-PUSH GUARD FOR `main` — every agent runs this before `git push origin HEAD:main`.
 *
 *   node scripts/pre-push-main-guard.cjs            # full gate (fetch, guards, tsc, tests)
 *   node scripts/pre-push-main-guard.cjs --quick    # skip tsc/tests/build (still checks remote + guards + review)
 *   node scripts/pre-push-main-guard.cjs --build    # force the production build step
 *
 * Installed as a real git `pre-push` hook (scripts/install-git-hooks.cjs) so
 * EVERY agent on this PC (Claude, Codex, Gemini, WorkBuddy, Cursor…) runs it on
 * `git push … main` — not only the ones that remember to.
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
 *  - tsc or the guard tests fail;
 *  - the CodeRabbit-style diff review (scripts/review-diff.cjs) has a Critical/Major finding;
 *  - bun.lock is out of sync with package.json (Lovable installs with `bun install --frozen-lockfile`);
 *  - a production `vite build` fails when the diff touches build boundaries
 *    (deps, vite/tsconfig, new package imports, *.server modules, wasm).
 *
 * Incident 2026-10-07: an undeclared `@capacitor/push-notifications` import
 * passed tsc and local tests, then failed Lovable's clean build → publishing
 * blocked ("Build errors need fixing"). The review + lockfile + build steps
 * exist so that can never reach main again.
 */
const { execSync } = require("node:child_process");
const { readFileSync, readdirSync, existsSync } = require("node:fs");
const path = require("node:path");
const { containsTruncateInDollarBody } = require("./truncate-body-guard.cjs");

const quick = process.argv.includes("--quick");
const forceBuild = process.argv.includes("--build");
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
    // Quoted format: cmd.exe does not understand the backslash-escaped spaces.
    const list = sh('git log "--format=%h %an %s" HEAD..origin/main');
    bad(`origin/main has ${ahead} commit(s) not in HEAD — merge them first (never force-push):\n${list}`);
  } else ok("origin/main is contained in HEAD (fast-forward push)");
  // Informational only. `|| true` is not a cmd.exe command, so on Windows the
  // shell form threw and failed the whole remote check; JS try/catch is portable.
  let bot = "";
  try {
    bot = sh('git log "--format=%h %s" --author=gpt-engineer-app -n 5 HEAD~20..HEAD');
  } catch {
    /* listing bot commits is advisory; the ahead-count check above is the gate */
  }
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
// 3.0. Supabase tracks numeric versions, not full filenames. Fail closed before
// any release (including quick checks) if two source migrations share a version.
try {
  ok(sh(`"${process.execPath}" scripts/verify-unique-migration-versions.cjs`, { timeout: 60_000 }));
  sh(`"${process.execPath}" --test scripts/test-unique-migration-versions.cjs`, { timeout: 60_000 });
  ok("migration-version guard negative controls");
} catch (e) {
  bad(`migration-version preflight failed:\n${String(e.stderr || e.stdout || e.message).slice(-2500)}`);
}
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
  if (containsTruncateInDollarBody(src) && !src.includes("-- allow-truncate")) {
    bad(`${f}: TRUNCATE inside a function body — use DELETE (readers are not blocked) or add '-- allow-truncate' with a reason`);
  }
}
ok(`scanned ${recent.length} recent migrations for TRUNCATE-in-function`);
try {
  sh(`"${process.execPath}" --test scripts/truncate-body-guard.test.cjs`, { timeout: 60_000 });
  ok("migration TRUNCATE body guard controls");
} catch (e) {
  bad(`migration TRUNCATE guard controls failed:\n${String(e.stdout || e.message).slice(-2500)}`);
}

// 3a. Committed closure (incident 2026-10-19): tsc below runs on the WORKING TREE, so an
//     untracked or uncommitted file can hide a HEAD that Lovable cannot build.
try {
  ok(sh(`"${process.execPath}" scripts/committed-closure-check.cjs`, { timeout: 300_000 }).split("\n").pop());
} catch (e) {
  bad(`committed code depends on uncommitted files:\n${String(e.stdout || e.message).slice(-2500)}`);
}

// 3b. CodeRabbit-style diff review (always, even --quick: it is static and fast).
try {
  const out = sh(`"${process.execPath}" scripts/review-diff.cjs`, { timeout: 120_000 });
  ok(`diff review clean${/(\d+) non-blocking/.exec(out)?.[1] > 0 ? " (non-blocking notes: run scripts/review-diff.cjs)" : ""}`);
} catch (e) {
  bad(`diff review found blocking issues:\n${String(e.stdout || e.message).slice(-2500)}`);
}

// 3c. Lockfile must match package.json exactly (what Lovable will install).
try {
  sh("bun install --frozen-lockfile --dry-run", { timeout: 300_000 });
  ok("bun.lock matches package.json (frozen-lockfile)");
} catch (e) {
  const msg = String(e.stderr || e.stdout || e.message);
  if (/not recognized|not found|ENOENT/i.test(msg)) process.stdout.write("  warn bun not on PATH — lockfile check skipped\n");
  else bad(`bun.lock is out of sync with package.json — run \`bun install\` and commit bun.lock:\n${msg.slice(0, 800)}`);
}

// 3d. Spec037 original 19 + additional 9 + latest 3 requirements; 16 merchant MCP
// families and 18 original workstreams must not silently disappear. This is
// structural completeness ONLY; it cannot mark any requirement live-accepted.
// On older branches without the new register, the separate PR #177 register
// remains gated by its own check until integrated.
if (existsSync(path.join(root, "specs/037-store-commerce-reliability/owner-annotations-31.md"))) {
  try {
    const verified = sh(`"${process.execPath}" scripts/verify-spec037-owner-ledger.cjs`, { timeout: 60_000 });
    if (!verified.includes("19 original + 9 new + 3 latest = 31")) throw new Error(verified);
    ok("Spec037 19+9+3=31 owner IDs / 16 MCP families / 18 original workstreams");
    sh(`"${process.execPath}" --test scripts/test-spec037-owner-ledger.cjs`, { timeout: 120_000 });
    ok("Spec037 ledger negative controls");
  } catch (e) {
    bad(`Spec037 completeness guard failed:\n${String(e.stdout || e.message).slice(-1500)}`);
  }
}

// 4. Type check + guard tests.
if (!quick) {
  try {
    // The full project check can exceed 10 minutes on a loaded candidate machine.
    // Spec036 R16: this large TS program exceeds Node's default 4 GB
    // heap on Windows (confirmed V8 OOM). Use the owner-tested 8 GB ceiling;
    // never weaken or skip TypeScript as a workaround.
    sh(`"${process.execPath}" node_modules/typescript/bin/tsc --noEmit`, {
      timeout: 1_200_000,
      env: { ...process.env, NODE_OPTIONS: "--max-old-space-size=8192" },
    });
    ok("tsc --noEmit");
  } catch (e) {
    bad(`tsc failed:\n${String(e.stdout || e.message)}`);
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

// 5. Production build when the diff can change what Lovable builds.
if (!quick && !fails.length) {
  let changed = [];
  try {
    changed = sh("git diff --name-only origin/main...HEAD").split("\n").filter(Boolean);
  } catch {}
  // A package imported for the first time in src/ (bare specifier not imported
  // anywhere at origin/main) changes what Lovable must resolve → build it.
  // NB: execSync runs cmd.exe on Windows — use double quotes, never single.
  let newImport = false;
  let newPkgs = [];
  try {
    const added = sh(`git diff -U0 origin/main...HEAD -- src ":(exclude)src/test"`);
    const specs = new Set();
    for (const l of added.split("\n")) {
      if (!l.startsWith("+") || l.startsWith("+++")) continue;
      for (const m of l.matchAll(/(?:from\s+|import\s*\(\s*(?:\/\*[^*]*\*\/\s*)?)["']([^"'.\/~][^"']*)["']/g)) {
        if (m[1].startsWith("@/") || m[1].startsWith("node:") || m[1].startsWith("virtual:")) continue;
        specs.add(m[1].startsWith("@") ? m[1].split("/").slice(0, 2).join("/") : m[1].split("/")[0]);
      }
    }
    for (const pkg of specs) {
      let seen = "";
      try {
        seen = sh(`git grep -l -F "\\"${pkg}" origin/main -- src`);
      } catch {
        seen = "";
      }
      if (!seen) newPkgs.push(pkg);
    }
    newImport = newPkgs.length > 0;
  } catch (e) {
    // Fail safe: if we cannot tell, build.
    newImport = true;
    newPkgs = [`(diff check failed: ${String(e.message).split("\n")[0]})`];
  }
  const boundary = changed.some((f) =>
    /^(package\.json|bun\.lockb?|vite\.config\.|tsconfig|wrangler\.|capacitor\.config|src\/routes\/__root\.tsx|src\/router\.tsx|src\/start\.ts|src\/server\.ts|src\/lib\/client-only-shell-guard\.ts)/.test(f) ||
    /\.server\.(t|j)sx?$/.test(f) || /\.functions\.(t|j)sx?$/.test(f) || /^src\/lib\/mcp\//.test(f) || /\.wasm/.test(f),
  );
  // OWNER RULE 2026-10-11: never run a local production build by default. It
  // needs ~8 GB of free commit memory on this PC and twice crashed the machine's
  // headroom (0xC0000409 / OOM). The workflow is push → Lovable builds → test the
  // live URL. The 2026-10-07 break class (undeclared import) is still caught
  // here by review R1 + the frozen-lockfile check, and the CI twin
  // (.github/workflows/push-gate.yml) builds off-machine. `--build` remains for
  // an explicit, deliberate local build.
  if (!forceBuild && (boundary || newImport)) {
    const why = boundary ? "build boundary touched" : `first import of ${newPkgs.join(", ")}`;
    ok(`production build NOT run locally (owner rule: no local builds; ${why}) — Lovable builds on push; verify its build + the live URL`);
  } else if (forceBuild) {
    const backup = readFileSync(path.join(root, "public/version.json"), "utf8");
    const fs = require("node:fs");
    const logFile = path.join(require("node:os").tmpdir(), "ilwir-prepush-build.log");
    // Local-machine glitches (Windows file locks / AV "UNKNOWN: stat", heap OOM,
    // killed process) are retried once; a real compile/resolve error is not.
    const LOCAL_GLITCH = /UNKNOWN: unknown error|EBUSY|EPERM|heap out of memory|Allocation failed/i;
    const REAL_ERROR = /Could not resolve|is not exported by|Rollup failed to resolve|SyntaxError|Transform failed|\[plugin [^\]]+\] .*Error/i;
    // Match the package build heap, but never start the explicit local build without headroom.
    const runBuild = () => {
      if (require("node:os").freemem() < 16 * 1024 ** 3) {
        throw new Error("Qualified local build requires at least 16 GiB free physical memory");
      }
      return sh(`"${process.execPath}" node_modules/vite/bin/vite.js build`, {
        timeout: 1_800_000,
        env: { ...process.env, NODE_OPTIONS: "--max-old-space-size=12288" },
        maxBuffer: 256 * 1024 * 1024,
      });
    };
    const why = "forced";
    try {
      for (let attempt = 1; ; attempt++) {
        try {
          runBuild();
          ok(`production build (${why}${attempt > 1 ? `, passed on retry ${attempt}` : ""})`);
          break;
        } catch (e) {
          const log = String(e.stdout || "") + String(e.stderr || "");
          fs.writeFileSync(logFile, log);
          const glitch = (LOCAL_GLITCH.test(log) || e.status == null) && !REAL_ERROR.test(log);
          if (glitch && attempt < 2) {
            process.stdout.write(`  warn build hit a local-machine glitch (exit=${e.status ?? "killed"}); retrying once…\n`);
            continue;
          }
          const i = log.search(/error during build|Rollup failed|Could not resolve|Build failed|FATAL ERROR/i);
          bad(
            `production build FAILED (exit=${e.status ?? "?"}${glitch ? ", local glitch twice — free memory / pause antivirus and retry" : ""}) — full log: ${logFile}\n` +
              (i >= 0 ? log.slice(i) : log.slice(-1200)).slice(0, 1500),
          );
          break;
        }
      }
    } finally {
      fs.writeFileSync(path.join(root, "public/version.json"), backup);
    }
  } else ok("production build skipped (no build-boundary change; use --build to force)");
}

if (fails.length) {
  process.stdout.write(`\nPRE-PUSH GUARD: ${fails.length} problem(s). DO NOT PUSH main.\n`);
  process.exit(1);
}
process.stdout.write("\nPRE-PUSH GUARD: OK — safe to push main (fast-forward only).\n");
