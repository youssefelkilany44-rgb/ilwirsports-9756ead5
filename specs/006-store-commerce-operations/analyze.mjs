/**
 * Cross-artifact consistency check for spec 006.
 *
 * Run: node specs/006-store-commerce-operations/analyze.mjs
 *
 * The speckit analyze phase is worth more as a command than as prose, because
 * the failure it catches is drift: a task added to tasks.md that no plan wave
 * schedules, a task id cited in spec.md that no longer exists, an id used twice.
 * All three happened while authoring this spec — S-C11 was added after plan.md
 * and sat unscheduled until this script found it.
 *
 * Exits non-zero on any inconsistency so an agent can gate a handoff on it.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const DIR = dirname(fileURLToPath(import.meta.url));
const read = (f) => readFileSync(join(DIR, f), "utf8");

const tasks = read("tasks.md");
const plan = read("plan.md");
const spec = read("spec.md");

const problems = [];
const note = (label, value) => console.log(`${label.padEnd(34)} ${value}`);

// --- task ids -------------------------------------------------------------
const ids = [...tasks.matchAll(/- \[ \] (S-[A-Z]+\d+[a-z]?)/g)].map((m) => m[1]);
const unique = [...new Set(ids)];
note("open tasks", `${ids.length} (${unique.length} unique)`);

const duplicates = ids.filter((v, i) => ids.indexOf(v) !== i);
if (duplicates.length) problems.push(`duplicate task ids: ${duplicates.join(", ")}`);

// Control: if the id regex ever stops matching, every check below passes
// vacuously. Fail loudly instead.
if (unique.length < 10) problems.push(`only ${unique.length} task ids parsed — the ledger format changed`);

// --- every top-level task is scheduled in a plan wave ---------------------
const topLevel = unique.filter((id) => !/[a-f]$/.test(id));
const unscheduled = topLevel.filter((id) => !plan.includes(id));
note("top-level tasks", topLevel.length);
if (unscheduled.length) problems.push(`not scheduled in any plan wave: ${unscheduled.join(", ")}`);

// Wave rows must enumerate ids, never ranges — "S-C04..S-C08" defeats the
// scheduling check above by looking like coverage while matching nothing.
// Scoped to wave rows: ranges are fine as shorthand in prose and in the
// evidence-file index, where nothing is being scheduled.
const waveRows = plan.split("\n").filter((l) => /^\|\s*\*\*W\d/.test(l));
if (!waveRows.length) problems.push("no wave rows found in plan.md — the schedule table changed shape");
for (const row of waveRows) {
  if (/S-[A-Z]+\d+\s*\.\.\s*S-[A-Z]+\d+/.test(row)) {
    problems.push(`wave row uses range notation instead of enumerating ids: ${row.slice(0, 60)}...`);
  }
}

// --- every id the spec cites exists --------------------------------------
const cited = [...new Set([...spec.matchAll(/\b(S-[A-Z]+\d+)\b/g)].map((m) => m[1]))];
const dangling = cited.filter((id) => !unique.includes(id));
note("task ids cited by spec", cited.join(", "));
if (dangling.length) problems.push(`spec cites nonexistent tasks: ${dangling.join(", ")}`);

// --- status vocabulary ----------------------------------------------------
// Only count matrix rows: a status word inside a table row that has the many
// pipes of the matrix, not the two-column vocabulary table in section 3.
const matrixRows = spec.split("\n").filter((l) => (l.match(/\|/g) || []).length >= 12);
const provenRows = matrixRows.filter((l) => /`proven`/.test(l));
note("matrix rows", matrixRows.length);
note("rows marked proven", provenRows.length);

const allowed = ["proven", "partial", "broken", "owner-gated", "unverified"];
for (const row of matrixRows) {
  const status = row.split("|").pop().trim() || row.split("|").slice(-2)[0].trim();
  const word = (status.match(/`([a-z-]+)/) || [])[1];
  if (word && !allowed.includes(word)) problems.push(`row uses status word "${word}" outside the vocabulary`);
}

// --- the corrected reservation model must not regress ---------------------
for (const [file, text] of [["spec.md", spec], ["tasks.md", tasks], ["plan.md", plan]]) {
  for (const line of text.split("\n")) {
    if (line.includes("stock_reservations") && !/There is no/.test(line)) {
      problems.push(`${file} names stock_reservations outside the correction note — that table does not exist`);
    }
  }
}

console.log("");
if (problems.length) {
  console.log(`FAIL — ${problems.length} inconsistency(ies):`);
  for (const p of problems) console.log(`  - ${p}`);
  process.exit(1);
}
console.log("OK — spec, plan and tasks are consistent.");
