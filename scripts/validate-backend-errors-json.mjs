#!/usr/bin/env node
/**
 * Validate test-results/seven-tabs/backend-errors.json against an inline JSON
 * schema. Fails fast (exit 2) if the structured retry summary is malformed or
 * missing — used by the seven-tabs CI workflow.
 *
 * Usage:
 *   node scripts/validate-backend-errors-json.mjs [path]
 */
import { readFileSync, existsSync } from "node:fs";

const path = process.argv[2] || "test-results/seven-tabs/backend-errors.json";

if (!existsSync(path)) {
  console.error(
    `FATAL: ${path} is missing — the smoke test did not produce a backend-errors.json artifact.`,
  );
  process.exit(2);
}

let doc;
try {
  doc = JSON.parse(readFileSync(path, "utf8"));
} catch (e) {
  console.error(`FATAL: ${path} is not valid JSON: ${e.message}`);
  process.exit(2);
}

const errors = [];
const isObj = (v) => v && typeof v === "object" && !Array.isArray(v);
const isStr = (v) => typeof v === "string";
const isNum = (v) => typeof v === "number" && Number.isFinite(v);

// Top-level shape
if (!isObj(doc)) errors.push("root must be an object");
if (!isObj(doc.summary)) errors.push("summary missing or not an object");
if (!isObj(doc.byTab)) errors.push("byTab missing or not an object");
if (!Array.isArray(doc.fatalErrors)) errors.push("fatalErrors missing or not an array");
if (!isObj(doc.retries))
  errors.push("retries missing or not an object (structured retry summary required)");

// summary
if (isObj(doc.summary)) {
  const s = doc.summary;
  if (!isObj(s.totals)) errors.push("summary.totals missing");
  else
    for (const k of ["backend", "analytics", "blocking", "fatal"]) {
      if (!isNum(s.totals[k])) errors.push(`summary.totals.${k} must be a number`);
    }
  for (const k of ["countsByStatus", "countsByTab", "analyticsCountsByTab", "tabRenderMs"]) {
    if (!isObj(s[k])) errors.push(`summary.${k} must be an object`);
  }
}

// retries
if (isObj(doc.retries)) {
  if (!isNum(doc.retries.attempts)) errors.push("retries.attempts must be a number");
  if (!Array.isArray(doc.retries.entries)) errors.push("retries.entries must be an array");
  else
    doc.retries.entries.forEach((e, i) => {
      if (!isObj(e)) return errors.push(`retries.entries[${i}] must be an object`);
      if (!isStr(e.step)) errors.push(`retries.entries[${i}].step must be a string`);
      if (!isNum(e.attempt)) errors.push(`retries.entries[${i}].attempt must be a number`);
      if (!isNum(e.rc)) errors.push(`retries.entries[${i}].rc must be a number`);
      if (!isStr(e.reason)) errors.push(`retries.entries[${i}].reason must be a string`);
      if (!isStr(e.action)) errors.push(`retries.entries[${i}].action must be a string`);
    });
}

if (errors.length) {
  console.error(`FATAL: backend-errors.json failed schema validation:\n- ${errors.join("\n- ")}`);
  process.exit(2);
}

console.log(
  `OK: backend-errors.json is well-formed (${doc.retries.entries.length} retry entries).`,
);
