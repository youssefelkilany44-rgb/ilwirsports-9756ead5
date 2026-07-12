#!/usr/bin/env node
/**
 * Validate the machine-readable trend.json produced by
 * scripts/seven-tabs-retry-trend.mjs. Fails fast (exit 2) with a clear,
 * line-by-line error listing the failing field, the actual value, and the
 * expected type — used by CI so silent schema drift cannot slip through.
 *
 * Usage:
 *   node scripts/validate-trend-json.mjs [path]
 */
import { readFileSync, existsSync } from "node:fs";

const path = process.argv[2] || ".trend/trend.json";

if (!existsSync(path)) {
  console.error(`FATAL: ${path} is missing — run \`npm run e2e:seven-tabs:trend\` first.`);
  process.exit(2);
}

let doc;
try {
  doc = JSON.parse(readFileSync(path, "utf8"));
} catch (e) {
  console.error(`FATAL: ${path} is not valid JSON: ${e.message}`);
  process.exit(2);
}

const errs = [];
const typeOf = (v) =>
  v === null
    ? "null"
    : Array.isArray(v)
      ? "array"
      : Number.isFinite(v) && typeof v === "number"
        ? "number"
        : typeof v;
const expect = (cond, fieldPath, expected, value) => {
  if (!cond)
    errs.push(
      `  ✗ ${fieldPath}: expected ${expected}, got ${typeOf(value)} (${JSON.stringify(value)})`,
    );
};
const isObj = (v) => v && typeof v === "object" && !Array.isArray(v);
const isStr = (v) => typeof v === "string";
const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const isBool = (v) => typeof v === "boolean";

expect(isObj(doc), "$", "object", doc);
if (isObj(doc)) {
  expect(isStr(doc.generatedAt), "$.generatedAt", "string (ISO timestamp)", doc.generatedAt);
  expect(doc.windowN === null || isNum(doc.windowN), "$.windowN", "number | null", doc.windowN);
  expect(isNum(doc.runsConsidered), "$.runsConsidered", "number", doc.runsConsidered);
  expect(isNum(doc.runsTotal), "$.runsTotal", "number", doc.runsTotal);
  expect(Array.isArray(doc.top), "$.top", "array", doc.top);
  if (Array.isArray(doc.top)) {
    doc.top.forEach((t, i) => {
      const p = `$.top[${i}]`;
      if (!isObj(t)) return expect(false, p, "object", t);
      expect(isStr(t.step), `${p}.step`, "string", t.step);
      for (const k of ["runs", "attempts", "timeouts", "avgTimeoutRate", "latestTimeoutRate"]) {
        expect(isNum(t[k]), `${p}.${k}`, "number", t[k]);
      }
      expect(isBool(t.regression), `${p}.regression`, "boolean", t.regression);
    });
  }
  expect(Array.isArray(doc.regressions), "$.regressions", "array", doc.regressions);
  if (Array.isArray(doc.regressions)) {
    doc.regressions.forEach((r, i) => {
      const p = `$.regressions[${i}]`;
      if (!isObj(r)) return expect(false, p, "object", r);
      expect(isStr(r.step), `${p}.step`, "string", r.step);
      for (const k of ["latest", "avg", "runs"]) expect(isNum(r[k]), `${p}.${k}`, "number", r[k]);
    });
  }
}

// Non-fatal warnings — only fail CI when --strict / SEVEN_TABS_VALIDATE_STRICT=1.
const warns = [];
if (isObj(doc)) {
  if (Array.isArray(doc.top) && doc.top.length === 0)
    warns.push(`$.top: empty array (no steps aggregated)`);
  if (doc.runsConsidered === 0) warns.push(`$.runsConsidered: 0 runs considered`);
  if (doc.runsConsidered > doc.runsTotal)
    warns.push(`$.runsConsidered (${doc.runsConsidered}) > $.runsTotal (${doc.runsTotal})`);
}

const strict = process.argv.includes("--strict") || process.env.SEVEN_TABS_VALIDATE_STRICT === "1";

if (errs.length || (strict && warns.length)) {
  if (errs.length) {
    console.error(
      `FATAL: ${path} failed schema validation (${errs.length} error${errs.length === 1 ? "" : "s"}):`,
    );
    for (const e of errs) console.error(e);
  }
  if (warns.length) {
    console.error(
      `${strict ? "FATAL" : "WARN"}: ${warns.length} warning${warns.length === 1 ? "" : "s"}${strict ? " (strict mode)" : ""}:`,
    );
    for (const w of warns) console.error(`  ! ${w}`);
  }
  console.error(
    `\nSee README › "Cross-run trend reports" for the full schema, or scripts/validate-trend-json.mjs.`,
  );
  process.exit(2);
}
if (warns.length) {
  console.warn(
    `WARN: ${warns.length} warning${warns.length === 1 ? "" : "s"} (pass --strict to fail on these):`,
  );
  for (const w of warns) console.warn(`  ! ${w}`);
}
console.log(
  `OK: ${path} is well-formed (${doc.top.length} steps, ${doc.regressions.length} regressions, considered ${doc.runsConsidered}/${doc.runsTotal} runs).`,
);
