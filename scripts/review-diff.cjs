#!/usr/bin/env node
/**
 * ILWIR DIFF REVIEWER — a local, CodeRabbit-style review of everything that is
 * about to reach `main` (origin/main..HEAD + uncommitted changes).
 *
 *   node scripts/review-diff.cjs              # review, exit 1 on any Critical/Major
 *   node scripts/review-diff.cjs --base <ref>  # review <ref>..HEAD instead
 *   node scripts/review-diff.cjs --json        # machine-readable findings
 *
 * Like CodeRabbit, every finding has a CATEGORY and a SEVERITY:
 *   🔴 Critical / 🟠 Major  → block the push
 *   🟡 Minor / 🔵 Trivial   → printed, do not block
 *
 * WHY (incident 2026-10-07): src/lib/native-push.ts did
 *   import(/* @vite-ignore *\/ "@capacitor/push-notifications" as string)
 * for a package that was NOT in package.json. tsc passed (cast to string), the
 * local build passed (node_modules happened to resolve differently), but
 * Lovable's clean `bun install` + vite build failed → "Build errors need
 * fixing", publishing blocked. Every rule below is a bug class that has already
 * broken this project once; the comment on each rule names the incident.
 */
const { execSync } = require("node:child_process");
const { readFileSync, existsSync } = require("node:fs");
const path = require("node:path");
const { builtinModules } = require("node:module");

const root = path.resolve(__dirname, "..");
const args = process.argv.slice(2);
const asJson = args.includes("--json");
const baseIdx = args.indexOf("--base");
const base = baseIdx >= 0 ? args[baseIdx + 1] : "origin/main";
const sh = (c) => execSync(c, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

const pkg = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"));
const declared = new Set([
  ...Object.keys(pkg.dependencies || {}),
  ...Object.keys(pkg.devDependencies || {}),
  ...Object.keys(pkg.optionalDependencies || {}),
  ...Object.keys(pkg.peerDependencies || {}),
]);
const builtins = new Set([...builtinModules, ...builtinModules.map((m) => `node:${m}`)]);

// Changed files: committed-but-unpushed + working tree (staged or not).
let files = [];
try {
  const committed = sh(`git diff --name-only --diff-filter=ACMR ${base}...HEAD`).split("\n");
  const working = sh("git diff --name-only --diff-filter=ACMR HEAD").split("\n");
  files = [...new Set([...committed, ...working])].filter(Boolean);
} catch (e) {
  console.error(`review-diff: cannot diff against ${base}: ${String(e.message).split("\n")[0]}`);
  process.exit(2);
}

const findings = [];
const add = (severity, category, file, line, rule, message, fix) =>
  findings.push({ severity, category, file, line, rule, message, fix });

/** Added lines per file (so pre-existing debt is not re-flagged). */
function addedLines(file) {
  let diff = "";
  try {
    diff = sh(`git diff -U0 ${base} -- "${file}"`);
  } catch {
    return [];
  }
  const out = [];
  let ln = 0;
  for (const l of diff.split("\n")) {
    const h = /^@@ -\d+(?:,\d+)? \+(\d+)/.exec(l);
    if (h) {
      ln = Number(h[1]);
      continue;
    }
    if (l.startsWith("+") && !l.startsWith("+++")) out.push({ n: ln++, text: l.slice(1) });
    else if (!l.startsWith("-")) ln++;
  }
  return out;
}

const pkgName = (spec) => (spec.startsWith("@") ? spec.split("/").slice(0, 2).join("/") : spec.split("/")[0]);
const isBare = (s) => !s.startsWith(".") && !s.startsWith("/") && !s.startsWith("@/") && !s.startsWith("~") && !s.startsWith("virtual:") && !/^[a-z]+:\/\//i.test(s);
const { isClientReachable, isServerOnlyRoute } = require("./review-diff-paths.cjs");
const code = files.filter((f) => /\.(c|m)?(t|j)sx?$/.test(f) && existsSync(path.join(root, f)));

for (const f of code) {
  const src = readFileSync(path.join(root, f), "utf8");
  const added = addedLines(f);
  const addedText = added.map((a) => a.text).join("\n");

  // R1 (2026-10-07 build break): every bare import must be a declared dependency.
  //     Static, dynamic, `as string` casts and @vite-ignore all count — Lovable's
  //     clean install only has what package.json/bun.lock declare.
  const importRe = /(?:from\s+|import\s*\(\s*(?:\/\*[^*]*\*\/\s*)?|require\(\s*)["']([^"']+)["']/g;
  for (const { n, text } of added) {
    // Regex literals / RegExp strings in tests mention `from "./x"` as data, not imports.
    // Phase C: `.toMatch(/…/)` assertions are the same case as `.match(/…/)`.
    if (/\.matchAll\(|new RegExp\(|\.(?:to)?[mM]atch\(\s*\//.test(text)) continue;
    let m;
    importRe.lastIndex = 0;
    while ((m = importRe.exec(text))) {
      const spec = m[1].split("?")[0];
      if (!isBare(spec) || builtins.has(spec) || spec.startsWith("cloudflare:")) continue;
      // A backslash cannot appear in a package name — it is an escaped regex literal.
      if (spec.includes("\\")) continue;
      const name = pkgName(spec);
      // Test files are never bundled by Lovable's build. A test-only import that
      // resolves (e.g. a transitive dep) is reported, but cannot break the build.
      const isTestFile = /(^|\/)src\/test\/|\.(test|spec)\.[cm]?[tj]sx?$/.test(f);
      if (!declared.has(name) && isTestFile && existsSync(path.join(root, "node_modules", name))) {
        add("minor", "Stability & Availability", f, n, "R1-undeclared-dependency",
          `test imports "${spec}"; "${name}" resolves transitively but is not declared in package.json.`,
          `declare it as a devDependency if CI ever installs without hoisting.`);
        continue;
      }
      if (!declared.has(name) && !f.startsWith("supabase/functions/")) {
        add("critical", "Stability & Availability", f, n, "R1-undeclared-dependency",
          `imports "${spec}" but "${name}" is not in package.json — Lovable's clean install will fail the build.`,
          `bun add ${name} (commit package.json + bun.lock), or remove the import.`);
      }
    }
  }

  // R2 (2026-10-06 client build break): client-reachable code must not import server-only modules.
  if (isClientReachable(f) && !isServerOnlyRoute(f, src)) {
    for (const { n, text } of added) {
      const m = /["'](@\/[^"']+\.server)["']/.exec(text) || /["'](@\/integrations\/supabase\/client\.server)["']/.exec(text);
      if (m && !/createServerFn|\.handler\(/.test(src)) {
        add("major", "Stability & Availability", f, n, "R2-server-import-in-client",
          `client-reachable file imports server-only "${m[1]}" — breaks the client bundle / leaks server code.`,
          "Call it from inside a createServerFn handler, or move the helper to a *.server.ts module only servers import.");
      }
      if (/["']node:[a-z_]+["']/.test(text)) {
        add("major", "Stability & Availability", f, n, "R2-node-builtin-in-client",
          "client-reachable file imports a node: builtin.", "Move it behind a server function.");
      }
    }
  }

  // R3 (2026-10-06 D-016): Workers forbid eval / new Function / runtime wasm compile.
  // Node-only QA scripts and tests never run on Workers; `page.$$eval(` / `x.eval(` are
  // Playwright/method calls, not the global function; false positive found 2026-10-22.
  const workerShipped = !/^scripts\/qa\//.test(f) && !/^src\/test\//.test(f);
  for (const { n, text } of workerShipped ? added : []) {
    if (/\bnew Function\s*\(|(?<![$.\w])eval\s*\(/.test(text))
      add("critical", "Stability & Availability", f, n, "R3-eval-on-workers",
        "eval/new Function is forbidden on Cloudflare Workers (always throws in production).", "Use a static import or a supported API.");
    if (/WebAssembly\.(compile|instantiate)\s*\(/.test(text) && !isClientReachable(f))
      add("major", "Stability & Availability", f, n, "R3-wasm-runtime-compile",
        "Workers refuse to compile wasm from bytes at runtime.", "Use a build-time module import, and fail open.");
  }

  // R4: secrets & credentials in source. (This file holds the detection
  // regex itself, so it is the one file exempt from its own rule.)
  for (const { n, text } of f === "scripts/review-diff.cjs" ? [] : added) {
    if (/(sk_live_|sk_test_|AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY-----|eyJhbGciOi[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,})/.test(text))
      add("critical", "Security & Privacy", f, n, "R4-secret-in-source", "looks like a credential/JWT committed to source.", "Move it to Lovable Secrets; rotate it.");
  }

  // R5: service-role / RLS bypass reachable from MCP tools without a guard.
  if (f.startsWith("src/lib/mcp/tools/") && /supabaseServiceRole\(|supabaseAdmin/.test(addedText) &&
      !/requireStaff|requireAdmin|requireSessionHost|isAuthenticated\(\)/.test(src)) {
    add("critical", "Security & Privacy", f, 1, "R5-mcp-service-role-unguarded",
      "MCP tool uses the service role without requireStaff/requireAdmin/requireSessionHost.", "Add the guard before any service-role call.");
  }

  // R6: swallowed errors on money / attendance paths (2026-10-06 D-050 silent void).
  if (/refund|payment|hitpay|checkout|attendance|flex|membership/i.test(f)) {
    for (const { n, text } of added) {
      if (/catch\s*(\([^)]*\))?\s*\{\s*(\/\*[^*]*\*\/)?\s*\}/.test(text))
        add("major", "Data Integrity & Integration", f, n, "R6-swallowed-error-money-path",
          "empty catch on a money/attendance path hides failures (D-050 voids silently did nothing).", "Log + report, or rethrow.");
    }
  }

  // R7: invented enum labels (2026-10-06 D-030: payment_status had no 'paid').
  // Table-aware: orders.status legitimately uses 'paid'; only flag a payments
  // chain. A file can contain both .from("payments") and .from("orders"), which
  // made the old file-level test a false positive.
  const tableByLine = [];
  {
    let currentTable = null;
    src.split("\n").forEach((line, i) => {
      const m = /\.from\(\s*["']([^"']+)["']\s*\)/.exec(line);
      if (m) currentTable = m[1];
      tableByLine[i + 1] = currentTable;
    });
  }
  for (const { n, text } of added) {
    if (tableByLine[n] !== "payments") continue;
    // Only lines that FILTER or WRITE a status column — not comparisons of an
    // already-read orders.status (`cur.status !== "paid"` is valid: orders has 'paid').
    const statusOp = /\.(eq|neq|in|update|insert|upsert|filter|match)\(\s*["']status["']|\bstatus\s*:\s*["'](paid|partially_refunded)["']/.test(text);
    if (/["'](paid|partially_refunded)["']/.test(text) && statusOp)
      add("critical", "Data Integrity & Integration", f, n, "R7-payment-status-enum",
        "payments.status enum = pending|succeeded|failed|refunded|pending_review — 'paid'/'partially_refunded' make PostgREST reject the query.",
        "Use the live enum labels (orders.status is the enum that has 'paid').");
  }

  // R8: debug leftovers.
  for (const { n, text } of added) {
    if (/\bdebugger;/.test(text) || /\.only\(/.test(text))
      add("major", "Maintainability & Code Quality", f, n, "R8-debug-leftover", "debugger / test .only left in.", "Remove it.");
    if (/console\.log\(/.test(text) && isClientReachable(f))
      add("trivial", "Maintainability & Code Quality", f, n, "R8-console-log", "console.log in client code.", "Remove or use the logger.");
  }
}

// R9: lockfile must move with package.json (Lovable installs with bun).
const touchedPkg = files.includes("package.json");
const touchedLock = files.includes("bun.lock") || files.includes("bun.lockb");
if (touchedPkg && !touchedLock) {
  try {
    const pd = sh(`git diff ${base} -- package.json`);
    if (/^[+-]\s+"[^"]+":\s*"[^"]+",?$/m.test(pd))
      add("critical", "Stability & Availability", "package.json", 1, "R9-lockfile-drift",
        "dependencies changed but bun.lock did not — Lovable's install will differ from yours.", "Run `bun install` and commit bun.lock.");
  } catch {}
}

// R10: protected files the Lovable bot keeps rewriting (A-B-A guard, 4× incidents).
// 021 T057 / FR-035 — every marker must be present; the bot has stripped each one.
const PROTECTED = [
  { file: "src/integrations/supabase/previewAuthStorage.ts", markers: ["const revisions = new Map<string, number>()", "revision(key) !== startedAt"], why: "preview-auth A-B-A guard (bot strips it on 'Refreshed Supabase keys')" },
  { file: "src/lib/ssr-error-sanitizer.ts", markers: ["if (response.status < 500) {"], why: "healthy SSR must stream unbuffered" },
];
for (const { file: f, markers, why } of PROTECTED) {
  const src = existsSync(path.join(root, f)) ? readFileSync(path.join(root, f), "utf8") : null;
  for (const marker of markers) {
    if (src !== null && src.includes(marker)) continue;
    add("critical", "Security & Privacy", f, 1, "R10-guard-stripped", `guard marker missing: ${why}.`, `git show 30507d72f:${f} > ${f}`);
  }
}

// R11: migrations — forward-only, no edits to applied files, no TRUNCATE in functions, lock_timeout.
for (const f of files.filter((x) => x.startsWith("supabase/migrations/") && x.endsWith(".sql"))) {
  let status = "";
  try { status = sh(`git diff --name-status ${base} -- "${f}"`); } catch {}
  if (/^M/.test(status))
    add("critical", "Data Integrity & Integration", f, 1, "R11-edited-applied-migration", "an existing migration was edited — migrations are forward-only.", "Revert it and add a new migration.");
  const src = existsSync(path.join(root, f)) ? readFileSync(path.join(root, f), "utf8") : "";
  if (/SECURITY DEFINER/i.test(src) && !/REVOKE[\s\S]*FROM[\s\S]*(PUBLIC|anon)/i.test(src))
    add("major", "Security & Privacy", f, 1, "R11-secdef-without-revoke", "SECURITY DEFINER function without REVOKE … FROM PUBLIC/anon.", "REVOKE ALL … FROM PUBLIC, anon; GRANT only what is needed.");
}

// R12: generated / never-commit files.
for (const f of files) {
  if (f === "public/version.json") {
    try {
      if (/"build":\s*"unknown"/.test(readFileSync(path.join(root, f), "utf8")))
        add("major", "Maintainability & Code Quality", f, 1, "R12-version-unknown", "public/version.json has build:\"unknown\" (sandbox build artefact).", "git checkout public/version.json");
    } catch {}
  }
  if (/(^|\/)\.env(\.|$)/.test(f) && !/\.example$/.test(f))
    add("critical", "Security & Privacy", f, 1, "R12-env-file", ".env file staged for commit.", "Remove it from git; use Lovable Secrets.");
}

// ── Report ──────────────────────────────────────────────────────────────────
const ICON = { critical: "🔴 Critical", major: "🟠 Major", minor: "🟡 Minor", trivial: "🔵 Trivial" };
const ORDER = { critical: 0, major: 1, minor: 2, trivial: 3 };
findings.sort((a, b) => ORDER[a.severity] - ORDER[b.severity]);
const blocking = findings.filter((x) => x.severity === "critical" || x.severity === "major");

if (asJson) {
  process.stdout.write(JSON.stringify({ base, files: files.length, findings }, null, 2) + "\n");
} else {
  process.stdout.write(`\nILWIR diff review — ${files.length} file(s) vs ${base}\n`);
  if (!findings.length) process.stdout.write("  no findings\n");
  for (const x of findings) {
    process.stdout.write(`  ${ICON[x.severity]} [${x.category}] ${x.file}:${x.line} (${x.rule})\n     ${x.message}\n     fix: ${x.fix}\n`);
  }
  process.stdout.write(`\n  ${blocking.length} blocking, ${findings.length - blocking.length} non-blocking\n`);
}
process.exit(blocking.length ? 1 : 0);
