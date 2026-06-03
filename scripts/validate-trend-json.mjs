#!/usr/bin/env node
/**
 * Validate the machine-readable trend.json produced by
 * scripts/seven-tabs-retry-trend.mjs. Fails fast (exit 2) if required fields
 * are missing or have wrong types — used by CI so silent schema drift
 * cannot slip through.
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
const isObj = (v) => v && typeof v === "object" && !Array.isArray(v);
const isArr = Array.isArray;
const isStr = (v) => typeof v === "string";
const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const isBool = (v) => typeof v === "boolean";

if (!isObj(doc)) errs.push("root must be an object");
if (!isStr(doc.generatedAt)) errs.push("generatedAt must be a string");
if (doc.windowN !== null && !isNum(doc.windowN)) errs.push("windowN must be number|null");
if (!isNum(doc.runsConsidered)) errs.push("runsConsidered must be a number");
if (!isNum(doc.runsTotal)) errs.push("runsTotal must be a number");
if (!isArr(doc.top)) errs.push("top must be an array");
else doc.top.forEach((t, i) => {
  if (!isObj(t)) return errs.push(`top[${i}] must be an object`);
  if (!isStr(t.step)) errs.push(`top[${i}].step must be a string`);
  for (const k of ["runs", "attempts", "timeouts", "avgTimeoutRate", "latestTimeoutRate"]) {
    if (!isNum(t[k])) errs.push(`top[${i}].${k} must be a number`);
  }
  if (!isBool(t.regression)) errs.push(`top[${i}].regression must be a boolean`);
});
if (!isArr(doc.regressions)) errs.push("regressions must be an array");
else doc.regressions.forEach((r, i) => {
  if (!isObj(r)) return errs.push(`regressions[${i}] must be an object`);
  if (!isStr(r.step)) errs.push(`regressions[${i}].step must be a string`);
  for (const k of ["latest", "avg", "runs"]) {
    if (!isNum(r[k])) errs.push(`regressions[${i}].${k} must be a number`);
  }
});

if (errs.length) {
  console.error(`FATAL: trend.json failed schema validation:\n- ${errs.join("\n- ")}`);
  process.exit(2);
}
console.log(`OK: trend.json is well-formed (${doc.top.length} steps, ${doc.regressions.length} regressions, considered ${doc.runsConsidered}/${doc.runsTotal} runs).`);
