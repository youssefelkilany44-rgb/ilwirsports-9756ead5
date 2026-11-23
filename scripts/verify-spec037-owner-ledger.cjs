#!/usr/bin/env node
/**
 * Spec 037 owner-annotation guard. Read-only; no database, network or deployment.
 * Usage: node scripts/verify-spec037-owner-ledger.cjs [original-19.md] [mcp-matrix.md] [new-09.md] [canonical-31.md] [tasks.md] [new-03.md]
 *
 * Intentionally validates structure and completeness, NOT implementation or
 * release acceptance. A passing guard never marks an annotation LIVE_ACCEPTED.
 */
const fs = require("node:fs");
const path = require("node:path");

const repo = path.resolve(__dirname, "..");
const ownerFile = path.resolve(process.argv[2] || path.join(repo, "specs/037-store-commerce-reliability/owner-annotations-19.md"));
const mcpFile = path.resolve(process.argv[3] || path.join(repo, "specs/037-store-commerce-reliability/mcp-capability-matrix.md"));
const problems = [];
function read(file) {
  try { return fs.readFileSync(file, "utf8"); }
  catch (err) { problems.push(`Unreadable ${file}: ${err.message}`); return ""; }
}
const owner = read(ownerFile);
const matrix = read(mcpFile);
const addedFile = path.resolve(process.argv[4] || path.join(repo, "specs/037-store-commerce-reliability/owner-annotations-09-customer.md"));
const canonicalFile = path.resolve(process.argv[5] || path.join(repo, "specs/037-store-commerce-reliability/owner-annotations-31.md"));
const taskFile = path.resolve(process.argv[6] || path.join(repo, "specs/037-store-commerce-reliability/tasks.md"));
const added = read(addedFile);
const canonical = read(canonicalFile);
const tasks = read(taskFile);
// Add three owner-selected media/promo requirements without changing A01-A28.
const latestFile = path.resolve(process.argv[7] || path.join(repo, "specs/037-store-commerce-reliability/owner-annotations-03-media-and-promo.md"));
const latest = read(latestFile);
const legacy28 = read(path.join(repo, "specs/037-store-commerce-reliability/owner-annotations-28.md"));
const sections = [...owner.matchAll(/^## 037-A(\d\d) — ([^\r\n]+)/gm)];
const ids = sections.map((m) => m[1]);
const expected = Array.from({ length: 19 }, (_, i) => String(i + 1).padStart(2, "0"));
if (ids.length !== 19 || ids.some((id, i) => id !== expected[i])) {
  problems.push(`Expected ordered unique A01–A19 exactly once; found [${ids.join(",")}]`);
}
const fields = [
  "Screenshot annotation / requirement", "URL, React UI",
  "Backend / tables / MCP", "Role", "Current observation",
  "Desired acceptance", "Priority / dependencies / security",
  "Implementation", "Tests / expected outcome",
  "Review / GitHub", "Lovable / production acceptance",
  "Status", "remaining blocker", "Checkpoints",
];
for (let i = 0; i < sections.length; i++) {
  const from = sections[i].index;
  const to = sections[i + 1]?.index ?? owner.indexOf("## Crosswalk", from);
  const text = owner.slice(from, to < 0 ? undefined : to);
  for (const field of fields) {
    if (!text.includes(field)) problems.push(`A${sections[i][1]} missing field: ${field}`);
  }
  if (!/\*\*Status:\*\* `(?:UNSTARTED|REPRODUCED|IMPLEMENTED_LOCAL|FOCUSED_TESTED|REVIEWED|MERGED|DEPLOY_REQUESTED|DEPLOY_VERIFIED|LIVE_ACCEPTED|BLOCKED|FAILED|DEFERRED)`/.test(text)) {
    problems.push(`A${sections[i][1]} has missing/invalid state`);
  }
  if (!text.includes("[ ] live accepted")) problems.push(`A${sections[i][1]} missing acceptance checkpoint`);
}
const families = [...matrix.matchAll(/^\| \*\*([^*]+)\*\* \|/gm)].map((m) => m[1]);
if (families.length !== 16 || new Set(families).size !== 16) {
  problems.push(`Expected 16 unique merchant MCP families; found ${families.length}`);
}
for (const phrase of ["remote", "OAuth", "preview", "confirm", "owner"]) {
  if (!matrix.toLowerCase().includes(phrase.toLowerCase())) problems.push(`MCP matrix missing ${phrase}`);
}

// New A20–A28 live in a separate additive register. Never weaken the original
// 19-item exactness check above to achieve 28.
const addedSections = [...added.matchAll(/^## 037-A(\d\d) — ([^\r\n]+)/gm)];
const addedIds = addedSections.map((m) => m[1]);
const expectedAdded = Array.from({ length: 9 }, (_, i) => String(i + 20));
if (addedIds.length !== 9 || addedIds.some((id, i) => id !== expectedAdded[i])) {
  problems.push(`Expected ordered unique A20–A28 exactly once; found [${addedIds.join(",")}]`);
}
for (let i = 0; i < addedSections.length; i++) {
  const from = addedSections[i].index;
  const end = addedSections[i + 1]?.index ?? added.indexOf("## Crosswalk", from);
  const body = added.slice(from, end < 0 ? undefined : end);
  for (const field of fields) {
    if (!body.includes(field)) problems.push(`A${addedIds[i]} missing field: ${field}`);
  }
  for (const stage of ["implementation", "focused tests", "independent review", "merged", "deployed identity", "authenticated live accepted", "final owner accepted"]) {
    if (!body.includes("[ ] " + stage)) problems.push(`A${addedIds[i]} missing unverified stage: ${stage}`);
  }
  if (!/\*\*Status:\*\* `(?:UNSTARTED|REPRODUCED|IMPLEMENTED_LOCAL|FOCUSED_TESTED|REVIEWED|MERGED|DEPLOY_REQUESTED|DEPLOY_VERIFIED|LIVE_ACCEPTED|BLOCKED|FAILED|DEFERRED)`/.test(body)) {
    problems.push(`A${addedIds[i]} has missing/invalid state`);
  }
}
// A29-A31 are additive. Protect the old 19 + 9 exactness independently.
const latestSections = [...latest.matchAll(/^## 037-A(\d\d) — ([^\r\n]+)/gm)];
const latestIds = latestSections.map((m) => m[1]);
if (latestIds.length !== 3 || latestIds.join(",") !== "29,30,31") {
  problems.push("Expected ordered unique A29-A31; found [" + latestIds.join(",") + "]");
}
for (let i = 0; i < latestSections.length; i++) {
  const from = latestSections[i].index;
  const end = latestSections[i + 1]?.index ?? latest.indexOf("## Crosswalk", from);
  const body = latest.slice(from, end < 0 ? undefined : end);
  for (const field of fields) {
    if (!body.includes(field)) problems.push("A" + latestIds[i] + " missing field: " + field);
  }
  for (const stage of ["implementation", "focused tests", "independent review", "merged", "deployed identity", "authenticated live accepted", "final owner accepted"]) {
    if (!body.includes("[ ] " + stage)) problems.push("A" + latestIds[i] + " missing stage " + stage);
  }
  if (!body.includes("**Status:**") || !body.includes("**remaining blocker:**")) {
    problems.push("A" + latestIds[i] + " missing state/blocker");
  }
}
const legacyRows = legacy28.split(/\r?\n/).filter((line) => /^\| A\d\d \|/.test(line));
// Exactly 31 stage rows and exactly seven independently provable checkboxes
// per ID. Even when source/tests pass, no human/production gate is inferred.
const canonicalRows = canonical.split(/\r?\n/).filter((line) => /^\| A\d\d \|/.test(line));
const canonicalIds = canonicalRows.map((row) => /^\| A(\d\d) \|/.exec(row)?.[1]);
const expected31 = Array.from({ length: 31 }, (_, i) => String(i + 1).padStart(2, "0"));
if (canonicalIds.length !== 31 || canonicalIds.some((id, i) => id !== expected31[i])) {
  problems.push(`Expected canonical 31 stage rows A01–A31 once; found [${canonicalIds.join(",")}]`);
}
if (legacyRows.length !== 28 || legacyRows.some((old, i) => {
  const previous = old.split("|");
  const next = canonicalRows[i]?.split("|") ?? [];
  return previous[1]?.trim() !== next[1]?.trim() ||
         previous[2]?.trim() !== next[2]?.trim();
})) {
  problems.push("Original A01-A28 labels/IDs changed or deleted in 31-row ledger");
}
for (const row of canonicalRows) {
  const id = /^\| A(\d\d) \|/.exec(row)?.[1] ?? "??";
  const flags = [...row.matchAll(/\[([ xX])\]/g)].map((m) => m[1]);
  if (flags.length !== 7) problems.push(`A${id} requires seven explicit stage checkboxes; found ${flags.length}`);
  // Checked source/focused stages must have a separately named evidence receipt
  // in the canonical ledger. The guard checks structure, not external truth.
  const labels = ["Source", "Focused", "Independent review", "Merged main", "Lovable/live SHA", "Auth live QA", "Owner accepted"];
  for (let i = 0; i < flags.length; i++) {
    if (flags[i].toLowerCase() === "x" && !canonical.includes(`A${id} ${labels[i]} proof:`)) {
      problems.push(`A${id} checked ${labels[i]} without canonical evidence marker`);
    }
  }
}
// The original eighteen Spec 037 workstreams remain present, not replaced by
// screenshot IDs or MCP capability rows.
const taskRows = [...tasks.matchAll(/^\| 037-(\d\d)\b/gm)].map((m) => m[1]);
const expectedTasks = Array.from({ length: 18 }, (_, i) => String(i + 1).padStart(2, "0"));
if (taskRows.length !== 18 || taskRows.some((id, i) => id !== expectedTasks[i])) {
  problems.push(`Expected intact original 037-01–037-18 workstreams; found [${taskRows.join(",")}]`);
}

if (problems.length) {
  console.error("SPEC 037 OWNER LEDGER: FAIL");
  for (const issue of problems) console.error(" - " + issue);
  process.exitCode = 1;
} else {
  console.log("SPEC 037 OWNER LEDGER: OK — 19 original + 9 new + 3 latest = 31 owner rows / 16 MCP families / 18 original workstreams; no live-acceptance claim.");
}
