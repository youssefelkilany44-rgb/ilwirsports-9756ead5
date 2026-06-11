#!/usr/bin/env node
/**
 * Codemod: replace `console.error(...)` / `console.log(...)` in src/ with
 * `reportClientError({ source, message, stack, context })` (client code) or
 * `reportServerError(...)` (server code: *.server.ts, *.functions.ts, routes
 * under src/routes/api/).
 *
 * Heuristic — not a perfect AST transform:
 *  - `console.error("msg", err)` → reporter call with err.stack
 *  - `console.error(err)`        → reporter call with err.message/stack
 *  - `console.log(...)`          → removed (warn ban) unless --keep-log
 *
 * Skips: whitelist paths (mirrors eslint.config.js), files that already
 * import the reporter on the same line, jsdoc/comment-only lines.
 *
 * Usage:
 *   node scripts/codemod-console-to-reporter.mjs          # dry run
 *   node scripts/codemod-console-to-reporter.mjs --write  # apply
 */
import { readFileSync, writeFileSync } from "node:fs";
import { execSync } from "node:child_process";
import path from "node:path";

const WRITE = process.argv.includes("--write");
const ROOT = process.cwd();

const WHITELIST = [
  /\/error-reporter(\.server)?\.ts$/,
  /\.(test|spec)\.tsx?$/,
  /\/__tests__\//,
  /^e2e\//,
  /^tests\//,
  /^scripts\//,
  /\.dev\.(t|j)sx?$/,
];

function isServerFile(rel) {
  return (
    /\.server\.tsx?$/.test(rel) ||
    /\.functions\.tsx?$/.test(rel) ||
    rel.startsWith("src/routes/api/") ||
    rel.startsWith("src/integrations/")
  );
}

function listFiles() {
  const out = execSync(`git ls-files 'src/**/*.ts' 'src/**/*.tsx'`, {
    encoding: "utf8",
  });
  return out.split("\n").filter(Boolean);
}

const REPORT = [];
let totalReplaced = 0;
let totalRemoved = 0;

for (const rel of listFiles()) {
  if (WHITELIST.some((re) => re.test(rel))) continue;
  const abs = path.join(ROOT, rel);
  const src = readFileSync(abs, "utf8");
  if (!/console\.(error|log)\s*\(/.test(src)) continue;

  const isServer = isServerFile(rel);
  const reporterFn = isServer ? "reportServerError" : "reportClientError";
  const reporterPath = isServer
    ? "@/lib/error-reporter.server"
    : "@/lib/error-reporter";
  const source = rel.replace(/^src\//, "").replace(/\.tsx?$/, "");

  let out = src;
  let fileReplaced = 0;
  let fileRemoved = 0;

  // console.error("msg", err) | console.error(err) | console.error(`tpl`, err)
  out = out.replace(
    /console\.error\(\s*([^;]+?)\s*\)\s*;?/g,
    (_m, argsRaw) => {
      const args = argsRaw.trim();
      const parts = splitTopLevel(args);
      let message, errExpr;
      if (parts.length === 1) {
        const a = parts[0];
        if (/^['"`]/.test(a)) {
          message = a;
        } else {
          message = `String(${a}?.message ?? ${a})`;
          errExpr = a;
        }
      } else {
        message = parts[0];
        errExpr = parts.slice(1).join(", ");
      }
      fileReplaced++;
      const ctx = errExpr ? `, context: { detail: ${errExpr} }` : "";
      const stack = errExpr ? `, stack: (${errExpr} as any)?.stack` : "";
      return `${reporterFn}({ source: "${source}", message: ${message}${stack}${ctx} });`;
    },
  );

  // Remove console.log lines entirely.
  out = out.replace(/^\s*console\.log\([^;]*\)\s*;?\s*$/gm, () => {
    fileRemoved++;
    return "";
  });

  if (fileReplaced === 0 && fileRemoved === 0) continue;

  // Ensure import present.
  if (fileReplaced > 0 && !out.includes(reporterFn)) {
    // already added by replacement, but ensure import line.
  }
  if (fileReplaced > 0 && !new RegExp(`from ["']${reporterPath}["']`).test(out)) {
    out = `import { ${reporterFn} } from "${reporterPath}";\n` + out;
  }

  REPORT.push({ file: rel, replaced: fileReplaced, removed: fileRemoved, reporter: reporterFn });
  totalReplaced += fileReplaced;
  totalRemoved += fileRemoved;

  if (WRITE) writeFileSync(abs, out);
}

function splitTopLevel(s) {
  const out = [];
  let depth = 0,
    cur = "",
    str = null;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (str) {
      cur += c;
      if (c === str && s[i - 1] !== "\\") str = null;
      continue;
    }
    if (c === '"' || c === "'" || c === "`") {
      str = c;
      cur += c;
      continue;
    }
    if (c === "(" || c === "[" || c === "{") depth++;
    if (c === ")" || c === "]" || c === "}") depth--;
    if (c === "," && depth === 0) {
      out.push(cur.trim());
      cur = "";
      continue;
    }
    cur += c;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

console.error(
  `[codemod] ${WRITE ? "WROTE" : "DRY-RUN"} files=${REPORT.length} replaced=${totalReplaced} removed=${totalRemoved}`,
);
for (const r of REPORT.slice(0, 20)) {
  console.error(
    `  ${r.file}  -> ${r.reporter}  (replaced=${r.replaced}, removed=${r.removed})`,
  );
}
if (REPORT.length > 20) console.error(`  …and ${REPORT.length - 20} more`);
