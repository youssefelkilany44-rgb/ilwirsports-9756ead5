#!/usr/bin/env node
/**
 * Diff the current RLS usage inventory against the committed baseline.
 * Fails (exit 1) if:
 *   - any NEW table appears in the FRONTEND_USED bucket, or
 *   - any table's bucket classification has changed.
 *
 * Run `node scripts/rls-usage-inventory.mjs` first so /tmp/rls-usage-inventory.json exists.
 * Update baseline intentionally with:
 *   cp /tmp/rls-usage-inventory.json scripts/rls-usage-inventory.baseline.json
 *   cp /tmp/rls-usage-inventory.md   scripts/rls-usage-inventory.baseline.md
 */
import { readFileSync, existsSync } from "node:fs";

const CURRENT = "/tmp/rls-usage-inventory.json";
const BASELINE = "scripts/rls-usage-inventory.baseline.json";

if (!existsSync(CURRENT)) {
  console.error(`Missing ${CURRENT}. Run: node scripts/rls-usage-inventory.mjs`);
  process.exit(2);
}
if (!existsSync(BASELINE)) {
  console.error(`Missing baseline ${BASELINE}. Commit one first.`);
  process.exit(2);
}

const cur = JSON.parse(readFileSync(CURRENT, "utf8"));
const base = JSON.parse(readFileSync(BASELINE, "utf8"));

const baseMap = Object.fromEntries(base.rows.map((r) => [r.table, r.class]));
const curMap = Object.fromEntries(cur.rows.map((r) => [r.table, r.class]));

const newFrontend = [];
const reclassified = [];
const removed = [];

for (const [t, cls] of Object.entries(curMap)) {
  const prev = baseMap[t];
  if (!prev) {
    if (cls === "FRONTEND_USED") newFrontend.push(t);
  } else if (prev !== cls) {
    reclassified.push({ table: t, from: prev, to: cls });
  }
}
for (const t of Object.keys(baseMap)) {
  if (!(t in curMap)) removed.push(t);
}

const fail = newFrontend.length > 0 || reclassified.length > 0;

console.log("# RLS inventory drift report\n");
console.log(`New FRONTEND_USED tables: ${newFrontend.length}`);
newFrontend.forEach((t) => console.log(`  + ${t}`));
console.log(`\nReclassified tables: ${reclassified.length}`);
reclassified.forEach((r) => console.log(`  ~ ${r.table}: ${r.from} -> ${r.to}`));
console.log(`\nRemoved tables: ${removed.length}`);
removed.forEach((t) => console.log(`  - ${t}`));

if (fail) {
  console.error(
    "\nFAIL: zero-policy inventory drifted. Review, add targeted RLS policies if needed, then update baseline.",
  );
  process.exit(1);
}
console.log("\nOK: no drift in zero-policy RLS inventory.");
