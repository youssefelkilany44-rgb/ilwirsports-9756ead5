#!/usr/bin/env node
/**
 * Spec 037 owner-annotation guard. Read-only; no database, network or deployment.
 * Usage: node scripts/verify-spec037-owner-ledger.cjs [owner-register.md] [mcp-matrix.md]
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
if (problems.length) {
  console.error("SPEC 037 OWNER LEDGER: FAIL");
  for (const issue of problems) console.error(" - " + issue);
  process.exitCode = 1;
} else {
  console.log("SPEC 037 OWNER LEDGER: OK — 19 owner rows / 16 MCP families; no live-acceptance claim.");
}
