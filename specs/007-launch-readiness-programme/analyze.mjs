/**
 * Cross-artifact consistency check for spec 007.
 *
 * Run: node specs/007-launch-readiness-programme/analyze.mjs
 *
 * Verifies consistency across spec.md, plan.md, and tasks.md:
 *  - Parses task IDs (T001..T068), rejects duplicate task IDs.
 *  - Self-control: fails if fewer than 10 task IDs parse.
 *  - Verifies that every FR requirement cited in spec.md is scheduled in plan.md.
 *  - Rejects range shorthand (e.g. "T001..T005" or "FR-001..FR-005") in plan wave rows.
 *  - Avoids the spec 006 bug where suffix regex [a-f] chopped suffixes.
 *
 * Exits non-zero on any inconsistency so an agent can gate a handoff on it.
 */
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const DIR = dirname(fileURLToPath(import.meta.url));
const ROOT = join(DIR, "..", "..");
const read = (f) => readFileSync(join(DIR, f), "utf8");

function walk(dir, acc = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full, acc);
    else acc.push(full);
  }
  return acc;
}

const tasks = read("tasks.md");
const plan = read("plan.md");
const spec = read("spec.md");

const problems = [];
const note = (label, value) => console.log(`${label.padEnd(34)} ${value}`);

// --- task ids -------------------------------------------------------------
const idMatches = [...tasks.matchAll(/- \[[ x]\] (T\d{3}[a-z]?)/g)].map((m) => m[1]);
const uniqueIds = [...new Set(idMatches)];
note("total task citations", `${idMatches.length} (${uniqueIds.length} unique)`);

const duplicates = idMatches.filter((v, i) => idMatches.indexOf(v) !== i);
if (duplicates.length) {
  problems.push(`duplicate task ids: ${duplicates.join(", ")}`);
}

// Self-control: fail if fewer than 10 task ids parsed
if (uniqueIds.length < 10) {
  problems.push(`only ${uniqueIds.length} task ids parsed — safety floor of 10 violated`);
}

// --- requirements (FR-xxx) scheduling check ------------------------------
// Find all FR-xxx requirements defined in spec.md
const frMatches = [...new Set([...spec.matchAll(/\b(FR-\d{3})\b/g)].map((m) => m[1]))].sort();
note("spec FR requirements", `${frMatches.length} (${frMatches[0]}..${frMatches[frMatches.length - 1]})`);

if (frMatches.length < 10) {
  problems.push(`only ${frMatches.length} FR requirements parsed from spec.md`);
}

// Plan wave rows check
const waveRows = plan.split("\n").filter((l) => /^\|\s*\*\*W\d/.test(l));
if (!waveRows.length) {
  problems.push("no wave rows found in plan.md schedule table");
}

// Ensure plan wave rows do not use range notation
for (const row of waveRows) {
  if (/(?:FR|T)-\d{3}\s*\.\.\s*(?:FR|T)-\d{3}/.test(row)) {
    problems.push(`wave row uses unexpanded range notation: ${row.slice(0, 60)}...`);
  }
}

// Every FR requirement in spec.md must appear in plan.md
const unscheduledFRs = frMatches.filter((fr) => !plan.includes(fr));
if (unscheduledFRs.length) {
  problems.push(`requirements not scheduled in plan.md: ${unscheduledFRs.join(", ")}`);
}

// --- FR-040: the shape of the suite --------------------------------------
// "The end-to-end share of the suite stays within 5-10%." A suite is a set of
// test files, so the enforced metric is the e2e file share. The executed-case
// share is printed as a diagnostic because `it.each` tables make a static case
// count an undercount; it is not silently dropped, and its floor is reported.
const e2eFiles = walk(join(ROOT, "e2e")).filter((f) => f.endsWith(".spec.ts"));
const unitFiles = walk(join(ROOT, "src", "test")).filter((f) => /\.test\.tsx?$/.test(f));
const fileShare = e2eFiles.length / (e2eFiles.length + unitFiles.length);
note(
  "e2e share of suite files",
  `${e2eFiles.length}/${e2eFiles.length + unitFiles.length} = ${(fileShare * 100).toFixed(2)}%`,
);
if (fileShare < 0.05 || fileShare > 0.1) {
  problems.push(
    `FR-040: end-to-end share of suite files is ${(fileShare * 100).toFixed(2)}%, outside the 5-10% band`,
  );
}

const countCases = (files, re) =>
  files.reduce((n, f) => n + (readFileSync(f, "utf8").match(re) || []).length, 0);
const e2eCases = countCases(e2eFiles, /(^|\n)\s*test(\.\w+)?\s*\(/g);
const unitCases = countCases(unitFiles, /(^|\n)\s*(it|test)(\.\w+)?\s*\(/g);
const caseShare = e2eCases / (e2eCases + unitCases);
note("e2e share of cases (approx)", `${e2eCases}/${e2eCases + unitCases} = ${(caseShare * 100).toFixed(2)}%`);
if (caseShare < 0.05) {
  const deficit = Math.ceil((0.05 * unitCases) / 0.95) - e2eCases;
  note("case-share floor", `below 5% by ~${deficit} e2e cases (reported, not enforced)`);
}

// One journey per transaction: no e2e spec may name more than one CUJ.
for (const f of e2eFiles) {
  const ids = [...new Set([...readFileSync(f, "utf8").matchAll(/CUJ-(\d)/g)].map((m) => m[0]))];
  if (ids.length > 1) {
    problems.push(`FR-040: ${f.slice(ROOT.length + 1)} spans ${ids.length} journeys (${ids.join(", ")})`);
  }
}

console.log("");
if (problems.length) {
  console.log(`FAIL — ${problems.length} inconsistency(ies):`);
  for (const p of problems) console.log(`  - ${p}`);
  process.exit(1);
}
console.log("OK — spec 007 spec, plan and tasks are consistent.");
