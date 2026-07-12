#!/usr/bin/env node
/**
 * Audits phantom column references across the codebase.
 *
 * Parses src/integrations/supabase/types.ts to build a Row-column map per
 * public table, then scans src/**\/*.{ts,tsx} for Supabase query calls and
 * reports any column that doesn't exist on the referenced table's Row type.
 *
 * Coverage (best-effort static analysis):
 *   - .from("<table>") ... .select("col_a, col_b, nested:other(col_x)")
 *   - .eq/.neq/.gt/.gte/.lt/.lte/.like/.ilike/.is/.in/.contains/.contained_by
 *     /.match/.filter/.order/.not("<col>", ...)
 *
 * NOT covered (dynamic): variable-driven column names, .insert({...}) /
 * .update({...}) object literal keys (types already catch those at tsc).
 *
 * Also checks that every table appearing in code has at least one Data API
 * SELECT grant declared in a migration under supabase/migrations/**.sql
 * (best-effort textual scan — the DB-side truth is `npm run audit:db-access`).
 *
 * Usage:  npm run audit:schema-refs
 * Exit code 1 if any phantom refs found (pass --no-fail to only print).
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = process.cwd();
const failOnFindings = !process.argv.includes("--no-fail");

// ---------- 1. Parse types.ts → tableName → Set<column> ----------
function parseTypes() {
  const src = readFileSync(join(ROOT, "src/integrations/supabase/types.ts"), "utf8");
  const lines = src.split("\n");
  const tables = new Map();

  // Locate "public: { Tables: {" block start
  let inPublic = false;
  let inTables = false;
  let depth = 0;
  let currentTable = null;
  let inRow = false;
  let rowDepth = 0;

  for (const line of lines) {
    if (!inPublic && /^\s*public:\s*\{/.test(line)) inPublic = true;
    if (!inPublic) continue;
    if (!inTables && /^\s*Tables:\s*\{/.test(line)) {
      inTables = true;
      depth = 0;
      continue;
    }
    if (!inTables) continue;

    // Table name declaration:  "  tablename: {"
    const tMatch = line.match(/^ {6}([a-z_][a-z0-9_]*):\s*\{\s*$/);
    if (tMatch && !inRow) {
      currentTable = tMatch[1];
      tables.set(currentTable, new Set());
      continue;
    }

    if (currentTable && /^ {8}Row:\s*\{\s*$/.test(line)) {
      inRow = true;
      rowDepth = 1;
      continue;
    }
    if (inRow) {
      if (/\{\s*$/.test(line)) rowDepth++;
      const closes = (line.match(/\}/g) || []).length;
      const opens = (line.match(/\{/g) || []).length;
      rowDepth += opens - closes;
      const cMatch = line.match(/^ {10}([a-z_][a-z0-9_]*)\??:\s*/);
      if (cMatch) tables.get(currentTable).add(cMatch[1]);
      if (rowDepth <= 0) inRow = false;
    }
  }
  return tables;
}

// ---------- 2. Walk src for .ts/.tsx ----------
function walk(dir, acc = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    const s = statSync(p);
    if (s.isDirectory()) {
      if (name === "node_modules" || name === "integrations") continue;
      walk(p, acc);
    } else if (/\.(ts|tsx)$/.test(name) && !name.endsWith(".d.ts")) {
      acc.push(p);
    }
  }
  return acc;
}

// ---------- 3. Scan a file for from("tbl") chains ----------
const FROM_RE = /\.from\(\s*["'`]([a-z_][a-z0-9_]*)["'`]\s*\)/g;
const FILTER_RE =
  /\.(eq|neq|gt|gte|lt|lte|like|ilike|is|in|contains|containedBy|match|filter|order|not)\(\s*["'`]([a-z_][a-z0-9_]*)["'`]/g;
const SELECT_RE = /\.select\(\s*["'`]([^"'`]*?)["'`]/g;

function parseSelectCols(s) {
  // strip nested (...) groups (foreign-table selects); those cols belong to another table
  const cols = [];
  let depth = 0;
  let buf = "";
  for (const ch of s) {
    if (ch === "(") {
      depth++;
      continue;
    }
    if (ch === ")") {
      depth--;
      continue;
    }
    if (depth > 0) continue;
    if (ch === ",") {
      if (buf.trim()) cols.push(buf.trim());
      buf = "";
    } else buf += ch;
  }
  if (buf.trim()) cols.push(buf.trim());
  return cols
    .map((c) => {
      // "alias:col" → col ; "col::text" → col ; "col!inner" → col
      const bare = c.split(":").pop().split("!")[0].split("::")[0].trim();
      return bare;
    })
    .filter((c) => c && c !== "*" && /^[a-z_][a-z0-9_]*$/.test(c));
}

function scanFile(path, tables) {
  const src = readFileSync(path, "utf8");
  const findings = [];
  const referencedTables = new Set();

  // Split into chained-statement chunks by lines starting with `.from(`
  // Simpler: iterate FROM matches, then within a window until the next .from or ;/newline block, capture chain calls.
  const matches = [...src.matchAll(FROM_RE)];
  for (let i = 0; i < matches.length; i++) {
    const start = matches[i].index;
    const end = i + 1 < matches.length ? matches[i + 1].index : Math.min(start + 4000, src.length);
    const chunk = src.slice(start, end);
    const table = matches[i][1];
    referencedTables.add(table);
    const cols = tables.get(table);
    if (!cols) continue; // unknown table (view, RPC target, dynamic) — skip

    const check = (col, kind) => {
      if (cols.has(col)) return;
      // Skip if `col` is itself a known public table — that's a FK-relationship
      // expansion in a select (e.g. `sessions(*)`), not a column on `table`.
      if (kind === "select" && tables.has(col)) return;
      const lineNo = src.slice(0, start).split("\n").length;
      findings.push({ file: relative(ROOT, path), line: lineNo, table, column: col, kind });
    };

    for (const sm of chunk.matchAll(SELECT_RE)) {
      for (const c of parseSelectCols(sm[1])) check(c, "select");
    }
    for (const fm of chunk.matchAll(FILTER_RE)) {
      check(fm[2], fm[1]);
    }
  }
  return { findings, referencedTables };
}

// ---------- 4. Check migrations for GRANT SELECT on each referenced table ----------
function scanMigrationsForGrants() {
  const dir = join(ROOT, "supabase/migrations");
  const granted = { authenticated: new Set(), anon: new Set() };
  try {
    for (const f of readdirSync(dir)) {
      if (!f.endsWith(".sql")) continue;
      const sql = readFileSync(join(dir, f), "utf8");
      const re =
        /GRANT\s+[^;]*?SELECT[^;]*?ON\s+(?:TABLE\s+)?public\.([a-z_][a-z0-9_]*)[^;]*?TO\s+([^;]+);/gi;
      for (const m of sql.matchAll(re)) {
        const tbl = m[1].toLowerCase();
        const roles = m[2].toLowerCase();
        if (roles.includes("authenticated")) granted.authenticated.add(tbl);
        if (roles.includes("anon")) granted.anon.add(tbl);
      }
    }
  } catch {}
  return granted;
}

// ---------- Run ----------
const tables = parseTypes();
console.log(`Parsed ${tables.size} public tables from types.ts`);

const files = walk(join(ROOT, "src"));
const allFindings = [];
const allReferenced = new Set();
for (const f of files) {
  const { findings, referencedTables } = scanFile(f, tables);
  allFindings.push(...findings);
  for (const t of referencedTables) allReferenced.add(t);
}

// Phantom columns
console.log(`\n=== PHANTOM COLUMN REFERENCES (${allFindings.length}) ===`);
if (allFindings.length === 0) {
  console.log("  (none)");
} else {
  const byFile = new Map();
  for (const f of allFindings) {
    if (!byFile.has(f.file)) byFile.set(f.file, []);
    byFile.get(f.file).push(f);
  }
  for (const [file, list] of [...byFile].sort()) {
    console.log(`\n  ${file}`);
    for (const f of list) console.log(`    L${f.line}  ${f.table}.${f.column}   (via .${f.kind})`);
  }
}

// Grant coverage
const grants = scanMigrationsForGrants();
const missingAuth = [...allReferenced]
  .filter((t) => tables.has(t) && !grants.authenticated.has(t))
  .sort();
console.log(
  `\n=== TABLES REFERENCED IN CODE WITHOUT 'GRANT ... TO authenticated' IN MIGRATIONS (${missingAuth.length}) ===`,
);
console.log("  (informational only — run 'npm run audit:db-access' for DB-side truth)");
for (const t of missingAuth) console.log(`    ${t}`);

console.log(
  `\nSummary: ${allFindings.length} phantom col ref(s), ${allReferenced.size} tables referenced, ${missingAuth.length} without migration-declared authenticated grant.`,
);

if (failOnFindings && allFindings.length > 0) process.exit(1);
