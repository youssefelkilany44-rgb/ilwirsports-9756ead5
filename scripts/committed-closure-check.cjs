#!/usr/bin/env node
/**
 * Committed-closure check — does HEAD build without the working tree's uncommitted files?
 *
 * Incident 2026-10-19: spec 021 commits imported `@/lib/admin-list-page` (never committed) and
 * `kpiServerResult` (exported only by an uncommitted edit). tsc passed in the agent's worktree
 * because those files were on disk, so a broken main was pushed. Lovable builds HEAD, not the
 * working tree.
 *
 * FAILS (exit 1) when committed code (HEAD) imports:
 *   1. a module that exists only as an UNTRACKED file, or
 *   2. a named export that only an UNCOMMITTED edit adds to a tracked module.
 *
 *   node scripts/committed-closure-check.cjs
 */
const { execFileSync } = require("node:child_process");
const { readFileSync } = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const git = (...args) =>
  execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 << 20 });
const lines = (s) => s.split(/\r?\n/).filter(Boolean);
const CODE = /\.(c|m)?(t|j)sx?$/;
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** HEAD files (excluding `self`) whose text matches an extended regex. */
function headFilesMatching(pattern, self) {
  try {
    return lines(git("grep", "-l", "-E", pattern, "HEAD", "--", "src"))
      .map((l) => l.replace(/^HEAD:/, ""))
      .filter((f) => f !== self);
  } catch {
    return []; // git grep exits 1 when nothing matches
  }
}

/** Import-specifier regex for a file: the module path without extension, imported by name. */
function importPattern(file) {
  const base = path.basename(file).replace(CODE, "");
  return `from\\s+["'][^"']*/${esc(base)}(\\.[cm]?[tj]sx?)?["']|import\\(\\s*["'][^"']*/${esc(base)}(\\.[cm]?[tj]sx?)?["']`;
}

function exportedNames(src) {
  const names = new Set();
  for (const m of src.matchAll(/export\s+(?:async\s+)?(?:function\*?|const|let|class|type|interface|enum)\s+([A-Za-z_$][\w$]*)/g)) {
    names.add(m[1]);
  }
  for (const m of src.matchAll(/export\s*\{([^}]*)\}/g)) {
    for (const part of m[1].split(",")) {
      const name = part.split(/\s+as\s+/).pop().trim();
      if (name) names.add(name);
    }
  }
  return names;
}

const problems = [];

// 1. Untracked modules imported by committed code.
const untracked = lines(git("ls-files", "--others", "--exclude-standard", "--", "src")).filter((f) => CODE.test(f));
for (const file of untracked) {
  const users = headFilesMatching(importPattern(file), file);
  if (users.length) problems.push(`${file} is UNTRACKED but committed code imports it: ${users.slice(0, 4).join(", ")}`);
}

// 2. Exports that exist only in an uncommitted edit, imported by committed code.
const modified = lines(git("diff", "--name-only", "HEAD", "--", "src")).filter((f) => CODE.test(f));
for (const file of modified) {
  let headSrc = "";
  try {
    headSrc = git("show", `HEAD:${file}`);
  } catch {
    continue; // new in the index, not in HEAD: covered by the untracked/index state
  }
  let wtSrc = "";
  try {
    wtSrc = readFileSync(path.join(root, file), "utf8");
  } catch {
    continue; // deleted in the working tree
  }
  const before = exportedNames(headSrc);
  const added = [...exportedNames(wtSrc)].filter((n) => !before.has(n));
  if (!added.length) continue;
  const importers = headFilesMatching(importPattern(file), file);
  for (const name of added) {
    const users = importers.filter((u) => new RegExp(`\\b${esc(name)}\\b`).test(git("show", `HEAD:${u}`)));
    if (users.length) {
      problems.push(`${file}: export '${name}' exists only in an UNCOMMITTED edit, but committed code uses it: ${users.slice(0, 4).join(", ")}`);
    }
  }
}

if (problems.length) {
  for (const p of problems) process.stdout.write(`  FAIL ${p}\n`);
  process.stdout.write(`committed-closure: ${problems.length} problem(s) — HEAD will not build on a clean checkout. Commit the missing files.\n`);
  process.exit(1);
}
process.stdout.write(`committed-closure: ok (${untracked.length} untracked, ${modified.length} modified src files checked)\n`);
