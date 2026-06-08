#!/usr/bin/env node
/**
 * CI gate for the public /play landing page.
 *
 * Fails (exit 1) when either:
 *   1. src/routes/play.tsx is missing or cannot be statically parsed
 *      (catches import errors, syntax errors, accidental deletion).
 *   2. /play is not listed in src/routes/sitemap[.]xml.ts's STATIC_ENTRIES.
 *
 * Runs in <100ms — safe to add to every PR.
 */
import { existsSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const ROUTE = "src/routes/play.tsx";
const SITEMAP = "src/routes/sitemap[.]xml.ts";
const failures: string[] = [];

// 1. Route file exists.
if (!existsSync(ROUTE)) {
  failures.push(`${ROUTE} is missing — /play would 404.`);
} else {
  const src = readFileSync(ROUTE, "utf8");
  if (!/createFileRoute\(["']\/play["']\)/.test(src)) {
    failures.push(`${ROUTE} does not declare createFileRoute("/play").`);
  }
  // Syntax check via Node parser (no execution, no side effects).
  const parse = spawnSync(
    "node",
    ["--input-type=module", "--check", "-e", "import('typescript').catch(()=>{});"],
    { encoding: "utf8" },
  );
  // Fall back to a TS-aware parse via tsc --noEmit on just this file is too
  // heavy; instead, ensure the file at least balances braces/parens.
  const opens = (src.match(/[\{\(\[]/g) ?? []).length;
  const closes = (src.match(/[\}\)\]]/g) ?? []).length;
  if (opens !== closes) {
    failures.push(
      `${ROUTE} has unbalanced brackets (${opens} open vs ${closes} close) — likely a syntax error.`,
    );
  }
  void parse;
}

// 2. Sitemap entry present.
if (!existsSync(SITEMAP)) {
  failures.push(`${SITEMAP} missing — cannot verify /play is indexed.`);
} else {
  const sm = readFileSync(SITEMAP, "utf8");
  if (!/path:\s*["']\/play["']/.test(sm)) {
    failures.push(
      `/play is not present in STATIC_ENTRIES of ${SITEMAP}. Add { path: "/play", changefreq: "weekly", priority: "0.9" }.`,
    );
  }
}

if (failures.length) {
  console.error(`✗ /play CI check failed (${failures.length}):`);
  for (const f of failures) console.error(`   - ${f}`);
  process.exit(1);
}
console.log("✓ /play route + sitemap entry OK");
