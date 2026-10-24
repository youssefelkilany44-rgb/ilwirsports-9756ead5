#!/usr/bin/env node
/**
 * 022 / C2-09 — read-only probe: is every durable object from the older untracked
 * migrations present on the live database?
 *
 * The live database tracks Lovable-applied migrations under their own version
 * numbers, so matching file names proves nothing. This script reads each file in
 * the window, extracts its durable objects, and writes SELECT-only SQL that asks
 * the database whether each object exists. It never connects to a database and
 * never writes DDL. The coordinator runs the SQL on the live DB, read-only.
 *
 * Usage:
 *   node scripts/migration-probe.mjs [listFile] [outDir]
 *   listFile  default D:/tmp-claude/untracked-recent.txt (basenames, one per line)
 *   outDir    default scripts/out  (writes migration-probe-N.sql chunks and
 *             migration-probe.sql as the index of chunks)
 *
 * Window: the first 122 list lines, filtered to 20260801..20261011 inclusive.
 *
 * Extracted kinds: table, column, function (signature when every argument type is
 * a built-in, otherwise name only), function_name, policy, index, trigger, cron_job,
 * enum_type, enum_value.
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";

// Run from the repository root (npm scripts and CI do). ILWIR_REPO_ROOT overrides it.
const REPO = resolve(process.env.ILWIR_REPO_ROOT ?? process.cwd());
const MIGRATIONS = join(REPO, "supabase", "migrations");
const DEFAULT_LIST = "D:/tmp-claude/untracked-recent.txt";
const WINDOW_LINES = 122;
const DATE_FROM = "20260801";
const DATE_TO = "20261011";
const MAX_CHUNK_BYTES = 55_000;

/** Built-in types whose names are safe for to_regprocedure (no unknown-type error). */
const SAFE_TYPES = new Set([
  "uuid", "text", "varchar", "character varying", "integer", "int", "int4", "bigint", "int8",
  "smallint", "boolean", "bool", "jsonb", "json", "numeric", "real", "double precision",
  "timestamptz", "timestamp with time zone", "timestamp", "timestamp without time zone",
  "date", "interval", "inet", "bytea", "text[]", "uuid[]", "integer[]", "jsonb[]", "record",
]);

/** Remove -- comments and /* *\/ blocks; keep newlines so the text stays readable. */
export function stripSqlComments(sql) {
  return sql
    .replace(/\/\*[\s\S]*?\*\//g, (block) => block.replace(/[^\n]/g, " "))
    .replace(/--[^\n]*/g, "");
}

/** `"Public"."x"` / `public.x` / `x` -> `{ schema, name }` (schema defaults to public). */
export function parseQualified(raw) {
  const parts = raw.replace(/"/g, "").split(".").map((p) => p.trim()).filter(Boolean);
  if (parts.length >= 2) return { schema: parts[parts.length - 2], name: parts[parts.length - 1] };
  return { schema: "public", name: parts[0] ?? "" };
}

/** Splits a parenthesised argument list at top-level commas. */
function splitTopLevel(text) {
  const out = [];
  let depth = 0;
  let cur = "";
  for (const ch of text) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  if (cur.trim()) out.push(cur);
  return out;
}

/**
 * The identity argument types of a function, or null when a type is not a safe
 * built-in. OUT arguments are not part of the signature and are skipped.
 */
export function functionIdentityTypes(argsText) {
  const types = [];
  for (const rawArg of splitTopLevel(argsText)) {
    let arg = rawArg.replace(/\s+/g, " ").trim();
    if (!arg) continue;
    arg = arg.replace(/\s+(DEFAULT|=)\s[\s\S]*$/i, "").trim();
    if (/^OUT\s/i.test(arg) && !/^INOUT\s/i.test(arg)) continue;
    arg = arg.replace(/^(IN|INOUT|VARIADIC)\s+/i, "").trim();
    const tokens = arg.split(" ");
    const multiWordStarts = /^(double|character|timestamp|time|bit|interval|national)$/i;
    let typeTokens = tokens;
    if (tokens.length >= 2 && !multiWordStarts.test(tokens[0])) typeTokens = tokens.slice(1);
    const type = typeTokens.join(" ").replace(/\(\s*[\d\s,]+\)/g, "").toLowerCase();
    if (!SAFE_TYPES.has(type)) return null;
    types.push(type);
  }
  return types;
}

/** Find the ')' that closes the '(' at index `open`. */
function matchingParen(text, open) {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === "(") depth++;
    if (text[i] === ")") {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

const IDENT = `("[^"]+"|[A-Za-z_][\\w$]*(?:\\.[A-Za-z_][\\w$]*)?)`;

/** Durable objects in one migration's text. Each is { kind, schema?, name, table?, args?, label? }. */
export function extractObjects(sqlRaw) {
  const sql = stripSqlComments(sqlRaw);
  const objects = [];
  const seen = new Set();
  const push = (obj) => {
    const key = JSON.stringify(obj);
    if (!seen.has(key)) {
      seen.add(key);
      objects.push(obj);
    }
  };

  for (const m of sql.matchAll(new RegExp(`\\bCREATE\\s+TABLE\\s+(?:IF\\s+NOT\\s+EXISTS\\s+)?${IDENT}`, "gi"))) {
    push({ kind: "table", ...parseQualified(m[1]) });
  }
  for (const m of sql.matchAll(
    new RegExp(`\\bALTER\\s+TABLE\\s+(?:ONLY\\s+)?(?:IF\\s+EXISTS\\s+)?${IDENT}\\s+ADD\\s+COLUMN\\s+(?:IF\\s+NOT\\s+EXISTS\\s+)?("[^"]+"|[A-Za-z_]\\w*)`, "gi"),
  )) {
    const table = parseQualified(m[1]);
    push({ kind: "column", schema: table.schema, table: table.name, name: m[2].replace(/"/g, "") });
  }
  for (const m of sql.matchAll(new RegExp(`\\bCREATE\\s+(?:OR\\s+REPLACE\\s+)?FUNCTION\\s+${IDENT}\\s*\\(`, "gi"))) {
    const open = (m.index ?? 0) + m[0].length - 1;
    const close = matchingParen(sql, open);
    const args = close > open ? sql.slice(open + 1, close) : "";
    const fn = parseQualified(m[1]);
    const types = functionIdentityTypes(args);
    if (types) push({ kind: "function", schema: fn.schema, name: fn.name, args: types });
    else push({ kind: "function_name", schema: fn.schema, name: fn.name });
  }
  for (const m of sql.matchAll(/\bCREATE\s+POLICY\s+("[^"]+"|[A-Za-z_][\w ]*?)\s+ON\s+(?:public\.)?("?[A-Za-z_]\w*"?)/gi)) {
    push({ kind: "policy", schema: "public", name: m[1].replace(/"/g, "").trim(), table: m[2].replace(/"/g, "") });
  }
  for (const m of sql.matchAll(/\bCREATE\s+(?:UNIQUE\s+)?INDEX\s+(?:CONCURRENTLY\s+)?(?:IF\s+NOT\s+EXISTS\s+)?("[^"]+"|[A-Za-z_]\w*)\s+ON\b/gi)) {
    push({ kind: "index", schema: "public", name: m[1].replace(/"/g, "") });
  }
  for (const m of sql.matchAll(/\bCREATE\s+(?:OR\s+REPLACE\s+)?(?:CONSTRAINT\s+)?TRIGGER\s+("[^"]+"|[A-Za-z_]\w*)/gi)) {
    push({ kind: "trigger", name: m[1].replace(/"/g, "") });
  }
  for (const m of sql.matchAll(/cron\.schedule\(\s*'([^']+)'/gi)) {
    push({ kind: "cron_job", name: m[1] });
  }
  for (const m of sql.matchAll(new RegExp(`\\bCREATE\\s+TYPE\\s+${IDENT}\\s+AS\\s+ENUM`, "gi"))) {
    push({ kind: "enum_type", ...parseQualified(m[1]) });
  }
  for (const m of sql.matchAll(new RegExp(`\\bALTER\\s+TYPE\\s+${IDENT}\\s+ADD\\s+VALUE\\s+(?:IF\\s+NOT\\s+EXISTS\\s+)?'([^']+)'`, "gi"))) {
    const type = parseQualified(m[1]);
    push({ kind: "enum_value", schema: type.schema, name: type.name, label: m[2] });
  }
  return objects;
}

const sqlStr = (s) => `'${String(s).replace(/'/g, "''")}'`;

/** One SELECT returning (file, object_kind, object_name, present). Read-only. */
export function probeSelect(file, obj) {
  const f = sqlStr(file);
  const label = (text) => sqlStr(text);
  switch (obj.kind) {
    case "table":
      return `SELECT ${f}, 'table', ${label(`${obj.schema}.${obj.name}`)}, (to_regclass(${label(`${obj.schema}.${obj.name}`)}) IS NOT NULL)`;
    case "column":
      return `SELECT ${f}, 'column', ${label(`${obj.schema}.${obj.table}.${obj.name}`)}, EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = ${sqlStr(obj.schema)} AND table_name = ${sqlStr(obj.table)} AND column_name = ${sqlStr(obj.name)})`;
    case "function":
      return `SELECT ${f}, 'function', ${label(`${obj.schema}.${obj.name}(${obj.args.join(",")})`)}, (to_regprocedure(${label(`${obj.schema}.${obj.name}(${obj.args.join(",")})`)}) IS NOT NULL)`;
    case "function_name":
      return `SELECT ${f}, 'function_name', ${label(`${obj.schema}.${obj.name}`)}, EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = ${sqlStr(obj.schema)} AND p.proname = ${sqlStr(obj.name)})`;
    case "policy":
      return `SELECT ${f}, 'policy', ${label(`${obj.table}.${obj.name}`)}, EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = ${sqlStr(obj.table)} AND policyname = ${sqlStr(obj.name)})`;
    case "index":
      return `SELECT ${f}, 'index', ${label(obj.name)}, EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = ${sqlStr(obj.name)})`;
    case "trigger":
      return `SELECT ${f}, 'trigger', ${label(obj.name)}, EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = ${sqlStr(obj.name)} AND NOT tgisinternal)`;
    case "cron_job":
      return `SELECT ${f}, 'cron_job', ${label(obj.name)}, EXISTS (SELECT 1 FROM cron.job WHERE jobname = ${sqlStr(obj.name)})`;
    case "enum_type":
      return `SELECT ${f}, 'enum_type', ${label(`${obj.schema}.${obj.name}`)}, (to_regtype(${label(`${obj.schema}.${obj.name}`)}) IS NOT NULL)`;
    case "enum_value":
      return `SELECT ${f}, 'enum_value', ${label(`${obj.name}:${obj.label}`)}, EXISTS (SELECT 1 FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = ${sqlStr(obj.schema)} AND t.typname = ${sqlStr(obj.name)} AND e.enumlabel = ${sqlStr(obj.label)})`;
    default:
      throw new Error(`unknown kind ${obj.kind}`);
  }
}

/** The migration files in the window, in list order. */
export function windowFiles(listText) {
  return listText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, WINDOW_LINES)
    .filter((name) => {
      const day = name.slice(0, 8);
      return /^\d{14}_/.test(name) && day >= DATE_FROM && day <= DATE_TO;
    });
}

function main() {
  const listFile = process.argv[2] ?? DEFAULT_LIST;
  const outDir = resolve(process.argv[3] ?? join(REPO, "scripts", "out"));
  if (!existsSync(listFile)) throw new Error(`list file not found: ${listFile}`);
  const files = windowFiles(readFileSync(listFile, "utf8"));
  const selects = [];
  let objectCount = 0;
  for (const name of files) {
    const path = join(MIGRATIONS, name);
    if (!existsSync(path)) {
      console.warn(`skip (not in supabase/migrations): ${name}`);
      continue;
    }
    for (const obj of extractObjects(readFileSync(path, "utf8"))) {
      objectCount++;
      selects.push(probeSelect(name, obj));
    }
  }
  mkdirSync(outDir, { recursive: true });
  // Byte-bounded chunks: one file when the whole probe fits, probe-N.sql otherwise.
  const chunks = [];
  let current = [];
  let currentBytes = 0;
  for (const select of selects) {
    const bytes = Buffer.byteLength(select, "utf8") + 12;
    if (current.length && currentBytes + bytes > MAX_CHUNK_BYTES) {
      chunks.push(current);
      current = [];
      currentBytes = 0;
    }
    current.push(select);
    currentBytes += bytes;
  }
  if (current.length) chunks.push(current);
  const bodyFor = (chunk, idx) =>
    `-- Read-only migration probe, part ${idx + 1} of ${chunks.length}. SELECT only: no DDL, no DML.\n` +
    chunk.join("\nUNION ALL\n") + ";\n";
  if (chunks.length <= 1) {
    writeFileSync(join(outDir, "migration-probe.sql"), chunks.length ? bodyFor(chunks[0], 0) : "-- no objects\n", "utf8");
  } else {
    chunks.forEach((chunk, idx) => writeFileSync(join(outDir, `probe-${idx + 1}.sql`), bodyFor(chunk, idx), "utf8"));
    const index = `-- migration-probe index: ${files.length} files, ${objectCount} objects, ${chunks.length} parts\n` +
      chunks.map((_c, idx) => `-- probe-${idx + 1}.sql`).join("\n") + "\n";
    writeFileSync(join(outDir, "migration-probe.sql"), index, "utf8");
  }
  console.log(JSON.stringify({ files: files.length, objects: objectCount, parts: chunks.length, outDir }));
}

if (process.argv[1] && /migration-probe.mjs$/.test(process.argv[1])) main();
